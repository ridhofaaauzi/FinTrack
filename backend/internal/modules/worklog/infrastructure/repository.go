package infrastructure

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"fintrack/backend/internal/modules/worklog/domain"
)

type Repository struct {
	db *pgxpool.Pool
}

func NewRepository(db *pgxpool.Pool) *Repository {
	return &Repository{db: db}
}

type ProfileWageConfig struct {
	PayScheme          string
	DailyRate          int64
	OvertimeHourlyRate int64
	TargetWorkDays     int16
	WorkDaysSchedule   string
	CurrencyCode       string
	Timezone           string
}

func (r *Repository) GetProfileWageConfig(ctx context.Context, userID uuid.UUID) (ProfileWageConfig, error) {
	var cfg ProfileWageConfig
	err := r.db.QueryRow(ctx, `
		SELECT pay_scheme, daily_rate, overtime_hourly_rate, target_work_days,
		       work_days_schedule, trim(currency_code), timezone
		FROM financial_profiles
		WHERE user_id = $1
	`, userID).Scan(
		&cfg.PayScheme,
		&cfg.DailyRate,
		&cfg.OvertimeHourlyRate,
		&cfg.TargetWorkDays,
		&cfg.WorkDaysSchedule,
		&cfg.CurrencyCode,
		&cfg.Timezone,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ProfileWageConfig{}, domain.ErrProfileNotFound
		}
		return ProfileWageConfig{}, fmt.Errorf("get profile wage config: %w", err)
	}
	return cfg, nil
}

type PeriodRow struct {
	ID        uuid.UUID
	StartDate time.Time
	EndDate   time.Time
}

func (r *Repository) FindPeriodByID(ctx context.Context, userID, periodID uuid.UUID) (PeriodRow, error) {
	var p PeriodRow
	err := r.db.QueryRow(ctx, `
		SELECT id, period_start, period_end
		FROM budget_periods
		WHERE id = $1 AND user_id = $2
	`, periodID, userID).Scan(&p.ID, &p.StartDate, &p.EndDate)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return PeriodRow{}, domain.ErrPeriodNotFound
		}
		return PeriodRow{}, fmt.Errorf("find budget period: %w", err)
	}
	return p, nil
}

func (r *Repository) ListLogsByDateRange(ctx context.Context, userID uuid.UUID, startInclusive, endExclusive time.Time) ([]domain.WorkLog, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id, user_id, work_date, attendance_status, daily_rate_snapshot,
		       base_pay_amount, overtime_minutes, overtime_amount, note, created_at, updated_at
		FROM work_logs
		WHERE user_id = $1
		  AND work_date >= $2
		  AND work_date < $3
		ORDER BY work_date DESC
	`, userID, startInclusive, endExclusive)
	if err != nil {
		return nil, fmt.Errorf("list work logs: %w", err)
	}
	defer rows.Close()

	logs := make([]domain.WorkLog, 0)
	for rows.Next() {
		var l domain.WorkLog
		var wd time.Time
		if err := rows.Scan(
			&l.ID,
			&l.UserID,
			&wd,
			&l.AttendanceStatus,
			&l.DailyRateSnapshot,
			&l.BasePayAmount,
			&l.OvertimeMinutes,
			&l.OvertimeAmount,
			&l.Note,
			&l.CreatedAt,
			&l.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan work log: %w", err)
		}
		l.WorkDate = wd.Format("2006-01-02")
		l.DailyTotalAmount = l.BasePayAmount + l.OvertimeAmount
		logs = append(logs, l)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate work logs: %w", err)
	}
	return logs, nil
}

type UpsertLogParams struct {
	UserID            uuid.UUID
	WorkDate          time.Time
	AttendanceStatus  string
	DailyRateSnapshot int64
	BasePayAmount     int64
	OvertimeMinutes   int
	OvertimeAmount    int64
	Note              *string
}

func (r *Repository) UpsertLog(ctx context.Context, p UpsertLogParams) (domain.WorkLog, error) {
	var l domain.WorkLog
	var wd time.Time
	err := r.db.QueryRow(ctx, `
		INSERT INTO work_logs (
			user_id, work_date, attendance_status, daily_rate_snapshot,
			base_pay_amount, overtime_minutes, overtime_amount, note
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		ON CONFLICT (user_id, work_date) DO UPDATE
		SET attendance_status   = EXCLUDED.attendance_status,
		    daily_rate_snapshot = EXCLUDED.daily_rate_snapshot,
		    base_pay_amount     = EXCLUDED.base_pay_amount,
		    overtime_minutes    = EXCLUDED.overtime_minutes,
		    overtime_amount     = EXCLUDED.overtime_amount,
		    note                = EXCLUDED.note,
		    updated_at          = now()
		RETURNING id, user_id, work_date, attendance_status, daily_rate_snapshot,
		          base_pay_amount, overtime_minutes, overtime_amount, note, created_at, updated_at
	`,
		p.UserID,
		p.WorkDate,
		p.AttendanceStatus,
		p.DailyRateSnapshot,
		p.BasePayAmount,
		p.OvertimeMinutes,
		p.OvertimeAmount,
		p.Note,
	).Scan(
		&l.ID,
		&l.UserID,
		&wd,
		&l.AttendanceStatus,
		&l.DailyRateSnapshot,
		&l.BasePayAmount,
		&l.OvertimeMinutes,
		&l.OvertimeAmount,
		&l.Note,
		&l.CreatedAt,
		&l.UpdatedAt,
	)
	if err != nil {
		return domain.WorkLog{}, fmt.Errorf("upsert work log: %w", err)
	}
	l.WorkDate = wd.Format("2006-01-02")
	l.DailyTotalAmount = l.BasePayAmount + l.OvertimeAmount
	return l, nil
}

type BatchUpsertParams struct {
	UserID            uuid.UUID
	WorkDates         []time.Time
	AttendanceStatus  string
	DailyRateSnapshot int64
	BasePayAmount     int64
	SkipExisting      bool
}

func (r *Repository) BatchUpsertLogs(ctx context.Context, p BatchUpsertParams) (int, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("begin batch work logs tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	query := `
		INSERT INTO work_logs (
			user_id, work_date, attendance_status, daily_rate_snapshot,
			base_pay_amount, overtime_minutes, overtime_amount
		)
		VALUES ($1, $2, $3, $4, $5, 0, 0)
		ON CONFLICT (user_id, work_date) DO NOTHING
	`
	if !p.SkipExisting {
		query = `
			INSERT INTO work_logs (
				user_id, work_date, attendance_status, daily_rate_snapshot,
				base_pay_amount, overtime_minutes, overtime_amount
			)
			VALUES ($1, $2, $3, $4, $5, 0, 0)
			ON CONFLICT (user_id, work_date) DO UPDATE
			SET attendance_status   = EXCLUDED.attendance_status,
			    daily_rate_snapshot = EXCLUDED.daily_rate_snapshot,
			    base_pay_amount     = EXCLUDED.base_pay_amount,
			    updated_at          = now()
		`
	}

	affected := 0
	for _, wd := range p.WorkDates {
		tag, err := tx.Exec(ctx, query,
			p.UserID,
			wd,
			p.AttendanceStatus,
			p.DailyRateSnapshot,
			p.BasePayAmount,
		)
		if err != nil {
			return 0, fmt.Errorf("batch upsert work log %s: %w", wd.Format("2006-01-02"), err)
		}
		affected += int(tag.RowsAffected())
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, fmt.Errorf("commit batch work logs tx: %w", err)
	}
	return affected, nil
}

func (r *Repository) DeleteLog(ctx context.Context, userID uuid.UUID, workDate time.Time) error {
	tag, err := r.db.Exec(ctx, `
		DELETE FROM work_logs
		WHERE user_id = $1 AND work_date = $2
	`, userID, workDate)
	if err != nil {
		return fmt.Errorf("delete work log: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrWorkLogNotFound
	}
	return nil
}

func (r *Repository) FindSettlementByPeriod(ctx context.Context, userID, periodID uuid.UUID) (*domain.Settlement, error) {
	var s domain.Settlement
	err := r.db.QueryRow(ctx, `
		SELECT id, user_id, budget_period_id, transaction_id, worked_days_tenths,
		       total_base_pay, total_overtime_pay, settled_amount, settled_at
		FROM work_period_settlements
		WHERE user_id = $1 AND budget_period_id = $2
	`, userID, periodID).Scan(
		&s.ID,
		&s.UserID,
		&s.BudgetPeriodID,
		&s.TransactionID,
		&s.WorkedDaysTenths,
		&s.TotalBasePay,
		&s.TotalOvertimePay,
		&s.SettledAmount,
		&s.SettledAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("find settlement: %w", err)
	}
	s.WorkedDays = float64(s.WorkedDaysTenths) / 10.0
	return &s, nil
}

type SettlePeriodParams struct {
	UserID           uuid.UUID
	BudgetPeriodID   uuid.UUID
	CategoryID       *uuid.UUID
	WorkedDaysTenths int
	TotalBasePay     int64
	TotalOvertimePay int64
	SettledAmount    int64
	Description      string
	OccurredAt       time.Time
}

func (r *Repository) SettlePeriodTx(ctx context.Context, p SettlePeriodParams) (domain.Settlement, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return domain.Settlement{}, fmt.Errorf("begin settle tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Resolve income category (validate explicit ID or pick user's first active income category).
	var resolvedCatID *uuid.UUID
	if p.CategoryID != nil {
		var catID uuid.UUID
		err := tx.QueryRow(ctx, `
			SELECT id FROM categories
			WHERE id = $1 AND user_id = $2 AND category_type = 'income' AND is_archived = false
		`, *p.CategoryID, p.UserID).Scan(&catID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return domain.Settlement{}, domain.ErrInvalidIncomeCategory
			}
			return domain.Settlement{}, fmt.Errorf("verify income category: %w", err)
		}
		resolvedCatID = &catID
	} else {
		var catID uuid.UUID
		err := tx.QueryRow(ctx, `
			SELECT id FROM categories
			WHERE user_id = $1 AND category_type = 'income' AND is_archived = false
			ORDER BY created_at ASC
			LIMIT 1
		`, p.UserID).Scan(&catID)
		if err == nil {
			resolvedCatID = &catID
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return domain.Settlement{}, fmt.Errorf("find default income category: %w", err)
		}
	}

	var txID uuid.UUID
	err = tx.QueryRow(ctx, `
		INSERT INTO transactions (
			user_id, budget_period_id, category_id, transaction_type,
			amount, description, occurred_at, payment_method,
			counts_toward_variable_budget, status
		)
		VALUES ($1, $2, $3, 'income', $4, $5, $6, 'transfer', false, 'posted')
		RETURNING id
	`,
		p.UserID,
		p.BudgetPeriodID,
		resolvedCatID,
		p.SettledAmount,
		p.Description,
		p.OccurredAt,
	).Scan(&txID)
	if err != nil {
		return domain.Settlement{}, fmt.Errorf("insert settlement transaction: %w", err)
	}

	var s domain.Settlement
	err = tx.QueryRow(ctx, `
		INSERT INTO work_period_settlements (
			user_id, budget_period_id, transaction_id, worked_days_tenths,
			total_base_pay, total_overtime_pay, settled_amount
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, user_id, budget_period_id, transaction_id, worked_days_tenths,
		          total_base_pay, total_overtime_pay, settled_amount, settled_at
	`,
		p.UserID,
		p.BudgetPeriodID,
		txID,
		p.WorkedDaysTenths,
		p.TotalBasePay,
		p.TotalOvertimePay,
		p.SettledAmount,
	).Scan(
		&s.ID,
		&s.UserID,
		&s.BudgetPeriodID,
		&s.TransactionID,
		&s.WorkedDaysTenths,
		&s.TotalBasePay,
		&s.TotalOvertimePay,
		&s.SettledAmount,
		&s.SettledAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return domain.Settlement{}, domain.ErrPeriodAlreadySettled
		}
		return domain.Settlement{}, fmt.Errorf("insert period settlement: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.Settlement{}, fmt.Errorf("commit settlement tx: %w", err)
	}

	s.WorkedDays = float64(s.WorkedDaysTenths) / 10.0
	return s, nil
}
