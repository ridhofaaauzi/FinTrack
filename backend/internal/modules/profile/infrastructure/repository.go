package infrastructure

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"fintrack/backend/internal/modules/profile/domain"
)

type Repository struct {
	db *pgxpool.Pool
}

func NewRepository(db *pgxpool.Pool) *Repository {
	return &Repository{db: db}
}

func (r *Repository) FindByUserID(ctx context.Context, userID uuid.UUID) (domain.FinancialProfile, error) {
	var p domain.FinancialProfile
	var nextOverride *time.Time
	var setupCompleted *time.Time

	err := r.db.QueryRow(ctx, `
		SELECT id, user_id, trim(currency_code), timezone, payday_day, next_payday_override,
		       opening_balance, pay_scheme, daily_rate, overtime_hourly_rate, target_work_days,
		       work_days_schedule, setup_completed_at, created_at, updated_at
		FROM financial_profiles
		WHERE user_id = $1
	`, userID).Scan(
		&p.ID,
		&p.UserID,
		&p.CurrencyCode,
		&p.Timezone,
		&p.PaydayDay,
		&nextOverride,
		&p.OpeningBalance,
		&p.PayScheme,
		&p.DailyRate,
		&p.OvertimeHourlyRate,
		&p.TargetWorkDays,
		&p.WorkDaysSchedule,
		&setupCompleted,
		&p.CreatedAt,
		&p.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.FinancialProfile{}, domain.ErrProfileNotFound
		}
		return domain.FinancialProfile{}, fmt.Errorf("find financial profile: %w", err)
	}

	p.NextPaydayOverride = formatDatePtr(nextOverride)
	p.SetupCompletedAt = formatDatePtr(setupCompleted)
	return p, nil
}

type UpdateParams struct {
	UserID             uuid.UUID
	CurrencyCode       string
	Timezone           string
	PaydayDay          *int16
	NextPaydayOverride *time.Time
	OpeningBalance     int64
	PayScheme          string
	DailyRate          int64
	OvertimeHourlyRate int64
	TargetWorkDays     int16
	WorkDaysSchedule   string
	SetupCompletedAt   *time.Time
}

func (r *Repository) UpdateByUserID(ctx context.Context, params UpdateParams) (domain.FinancialProfile, error) {
	var p domain.FinancialProfile
	var nextOverride *time.Time
	var setupCompleted *time.Time

	err := r.db.QueryRow(ctx, `
		UPDATE financial_profiles
		SET currency_code = $2,
		    timezone = $3,
		    payday_day = $4,
		    next_payday_override = $5,
		    opening_balance = $6,
		    pay_scheme = $7,
		    daily_rate = $8,
		    overtime_hourly_rate = $9,
		    target_work_days = $10,
		    work_days_schedule = $11,
		    setup_completed_at = COALESCE(setup_completed_at, $12),
		    updated_at = now()
		WHERE user_id = $1
		RETURNING id, user_id, trim(currency_code), timezone, payday_day, next_payday_override,
		          opening_balance, pay_scheme, daily_rate, overtime_hourly_rate, target_work_days,
		          work_days_schedule, setup_completed_at, created_at, updated_at
	`,
		params.UserID,
		params.CurrencyCode,
		params.Timezone,
		params.PaydayDay,
		params.NextPaydayOverride,
		params.OpeningBalance,
		params.PayScheme,
		params.DailyRate,
		params.OvertimeHourlyRate,
		params.TargetWorkDays,
		params.WorkDaysSchedule,
		params.SetupCompletedAt,
	).Scan(
		&p.ID,
		&p.UserID,
		&p.CurrencyCode,
		&p.Timezone,
		&p.PaydayDay,
		&nextOverride,
		&p.OpeningBalance,
		&p.PayScheme,
		&p.DailyRate,
		&p.OvertimeHourlyRate,
		&p.TargetWorkDays,
		&p.WorkDaysSchedule,
		&setupCompleted,
		&p.CreatedAt,
		&p.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.FinancialProfile{}, domain.ErrProfileNotFound
		}
		return domain.FinancialProfile{}, fmt.Errorf("update financial profile: %w", err)
	}

	p.NextPaydayOverride = formatDatePtr(nextOverride)
	p.SetupCompletedAt = formatDatePtr(setupCompleted)
	return p, nil
}

func formatDatePtr(t *time.Time) *string {
	if t == nil {
		return nil
	}
	s := t.Format("2006-01-02")
	return &s
}
