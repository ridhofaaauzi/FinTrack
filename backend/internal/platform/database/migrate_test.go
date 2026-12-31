package database

import (
	"testing"

	"fintrack/backend/db"
)

func TestLoadEmbeddedMigrations(t *testing.T) {
	migrations, err := loadMigrations(db.MigrationsFS)
	if err != nil {
		t.Fatalf("loadMigrations(db.MigrationsFS) failed: %v", err)
	}
	if len(migrations) < 13 {
		t.Fatalf("expected at least 13 embedded migrations, got %d", len(migrations))
	}

	for i, m := range migrations {
		if m.SQL == "" {
			t.Errorf("migration %d (%s) has empty SQL", m.Version, m.Name)
		}
		if i > 0 && m.Version <= migrations[i-1].Version {
			t.Errorf("migrations not strictly sorted: %d after %d", m.Version, migrations[i-1].Version)
		}
	}

	if migrations[0].Version != 1 {
		t.Errorf("expected first migration version 1, got %d", migrations[0].Version)
	}
	if migrations[len(migrations)-1].Version < 13 {
		t.Errorf("expected latest migration version >= 13, got %d", migrations[len(migrations)-1].Version)
	}
}

func TestParseMigrationVersion(t *testing.T) {
	cases := []struct {
		name    string
		want    int64
		wantErr bool
	}{
		{"000001_init_schema.up.sql", 1, false},
		{"000013_create_wallets_and_transfers.up.sql", 13, false},
		{"invalid.up.sql", 0, true},
		{"000000_zero.up.sql", 0, true},
		{"abc_bad.up.sql", 0, true},
	}

	for _, tc := range cases {
		got, err := parseMigrationVersion(tc.name)
		if (err != nil) != tc.wantErr {
			t.Errorf("parseMigrationVersion(%q) err=%v, wantErr=%v", tc.name, err, tc.wantErr)
		}
		if !tc.wantErr && got != tc.want {
			t.Errorf("parseMigrationVersion(%q) = %d, want %d", tc.name, got, tc.want)
		}
	}
}
