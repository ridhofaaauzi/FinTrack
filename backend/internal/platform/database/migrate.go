package database

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"sort"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// migrationAdvisoryLockID prevents concurrent API instances (e.g. rolling deploys)
// from running schema migrations at the same time.
const migrationAdvisoryLockID int64 = 739104281

type migrationFile struct {
	Version int64
	Name    string
	SQL     string
}

// RunMigrations applies any pending *.up.sql files from migrationsFS (under "migrations/")
// using the standard schema_migrations(version, dirty) tracking table.
func RunMigrations(ctx context.Context, pool *pgxpool.Pool, migrationsFS fs.FS, log *slog.Logger) error {
	migrations, err := loadMigrations(migrationsFS)
	if err != nil {
		return fmt.Errorf("load embedded migrations: %w", err)
	}
	if len(migrations) == 0 {
		return nil
	}

	conn, err := pool.Acquire(ctx)
	if err != nil {
		return fmt.Errorf("acquire connection for migrations: %w", err)
	}
	defer conn.Release()

	// Serialize concurrent startups across multiple replicas.
	if _, err := conn.Exec(ctx, `SELECT pg_advisory_lock($1)`, migrationAdvisoryLockID); err != nil {
		return fmt.Errorf("acquire migration advisory lock: %w", err)
	}
	defer func() {
		_, _ = conn.Exec(context.Background(), `SELECT pg_advisory_unlock($1)`, migrationAdvisoryLockID)
	}()

	if _, err := conn.Exec(ctx, `
		CREATE TABLE IF NOT EXISTS schema_migrations (
			version BIGINT PRIMARY KEY,
			dirty   BOOLEAN NOT NULL
		)
	`); err != nil {
		return fmt.Errorf("ensure schema_migrations table: %w", err)
	}

	var currentVersion int64
	var dirty bool
	err = conn.QueryRow(ctx, `SELECT version, dirty FROM schema_migrations ORDER BY version DESC LIMIT 1`).Scan(&currentVersion, &dirty)
	if errors.Is(err, pgx.ErrNoRows) {
		// If the database already has tables from manual SQL execution (without schema_migrations),
		// detect the highest already-applied baseline so we only run truly pending migrations.
		detected, detectErr := detectExistingBaseline(ctx, conn)
		if detectErr != nil {
			return fmt.Errorf("detect existing schema baseline: %w", detectErr)
		}
		currentVersion = detected
		if detected > 0 {
			if _, err := conn.Exec(ctx, `INSERT INTO schema_migrations (version, dirty) VALUES ($1, false)`, detected); err != nil {
				return fmt.Errorf("seed schema_migrations baseline %d: %w", detected, err)
			}
			if log != nil {
				log.Info("detected existing database schema baseline", slog.Int64("version", detected))
			}
		}
	} else if err != nil {
		return fmt.Errorf("read schema_migrations: %w", err)
	} else if dirty {
		return fmt.Errorf("database schema_migrations is dirty at version %d; resolve manually before restarting", currentVersion)
	}

	appliedCount := 0
	for _, m := range migrations {
		if m.Version <= currentVersion {
			continue
		}

		tx, err := conn.Begin(ctx)
		if err != nil {
			return fmt.Errorf("begin migration %d (%s): %w", m.Version, m.Name, err)
		}

		if _, err := tx.Exec(ctx, m.SQL); err != nil {
			_ = tx.Rollback(ctx)
			return fmt.Errorf("execute migration %d (%s): %w", m.Version, m.Name, err)
		}

		if _, err := tx.Exec(ctx, `DELETE FROM schema_migrations`); err != nil {
			_ = tx.Rollback(ctx)
			return fmt.Errorf("clear schema_migrations for %d: %w", m.Version, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO schema_migrations (version, dirty) VALUES ($1, false)`, m.Version); err != nil {
			_ = tx.Rollback(ctx)
			return fmt.Errorf("record schema_migrations version %d: %w", m.Version, err)
		}

		if err := tx.Commit(ctx); err != nil {
			return fmt.Errorf("commit migration %d (%s): %w", m.Version, m.Name, err)
		}

		appliedCount++
		if log != nil {
			log.Info("applied database migration", slog.Int64("version", m.Version), slog.String("file", m.Name))
		}
	}

	if log != nil {
		if appliedCount == 0 {
			log.Info("database schema is up to date", slog.Int64("version", currentVersion))
		} else {
			log.Info("database auto-migration completed", slog.Int("applied", appliedCount), slog.Int64("version", migrations[len(migrations)-1].Version))
		}
	}

	return nil
}

// loadMigrations reads, parses, validates, and sorts all migrations/*.up.sql files.
func loadMigrations(migrationsFS fs.FS) ([]migrationFile, error) {
	entries, err := fs.ReadDir(migrationsFS, "migrations")
	if err != nil {
		return nil, err
	}

	var result []migrationFile
	seen := make(map[int64]string)

	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".up.sql") {
			continue
		}
		version, err := parseMigrationVersion(entry.Name())
		if err != nil {
			return nil, err
		}
		if prev, exists := seen[version]; exists {
			return nil, fmt.Errorf("duplicate migration version %d: %s and %s", version, prev, entry.Name())
		}
		seen[version] = entry.Name()

		raw, err := fs.ReadFile(migrationsFS, "migrations/"+entry.Name())
		if err != nil {
			return nil, fmt.Errorf("read %s: %w", entry.Name(), err)
		}

		result = append(result, migrationFile{
			Version: version,
			Name:    entry.Name(),
			SQL:     string(raw),
		})
	}

	sort.Slice(result, func(i, j int) bool {
		return result[i].Version < result[j].Version
	})

	return result, nil
}

func parseMigrationVersion(filename string) (int64, error) {
	prefix, _, ok := strings.Cut(filename, "_")
	if !ok || prefix == "" {
		return 0, fmt.Errorf("invalid migration filename %q: expected <version>_<name>.up.sql", filename)
	}
	v, err := strconv.ParseInt(prefix, 10, 64)
	if err != nil || v <= 0 {
		return 0, fmt.Errorf("invalid migration version in %q", filename)
	}
	return v, nil
}

// detectExistingBaseline inspects pg_catalog to detect the highest migration already present
// in databases initialized manually without a schema_migrations row.
func detectExistingBaseline(ctx context.Context, conn *pgxpool.Conn) (int64, error) {
	checks := []struct {
		version int64
		query   string
	}{
		{16, `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'transactions' AND column_name = 'adjustment_direction')`},
		{15, `SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_work_logs_attendance_status' AND pg_get_constraintdef(oid) LIKE '%holiday%')`},
		{14, `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'financial_profiles' AND column_name = 'work_days_schedule')`},
		{13, `SELECT to_regclass('public.wallets') IS NOT NULL`},
		{12, `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'transactions' AND column_name = 'admin_fee')`},
		{11, `SELECT to_regclass('public.work_logs') IS NOT NULL`},
		{10, `SELECT to_regclass('public.audit_logs') IS NOT NULL`},
		{9, `SELECT to_regclass('public.notifications') IS NOT NULL`},
		{8, `SELECT to_regclass('public.recurring_transactions') IS NOT NULL`},
		{7, `SELECT to_regclass('public.category_budgets') IS NOT NULL`},
		{6, `SELECT to_regclass('public.savings_goals') IS NOT NULL`},
		{3, `SELECT to_regclass('public.refresh_tokens') IS NOT NULL`},
		{1, `SELECT to_regclass('public.users') IS NOT NULL`},
	}

	for _, c := range checks {
		var exists bool
		if err := conn.QueryRow(ctx, c.query).Scan(&exists); err != nil {
			return 0, err
		}
		if exists {
			return c.version, nil
		}
	}
	return 0, nil
}
