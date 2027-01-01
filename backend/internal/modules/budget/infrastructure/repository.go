package infrastructure

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"fintrack/backend/internal/modules/budget/domain"
)

type Repository struct {
	db *pgxpool.Pool
}

func NewRepository(db *pgxpool.Pool) *Repository {
	return &Repository{db: db}
}

type ProfilePaydayConfig struct {
	CurrencyCode       string
	Timezone           string
	PaydayDay          *int16
	NextPaydayOverride *time.Time
}

type PeriodRecord struct {
	ID          uuid.UUID
	UserID      uuid.UUID
	PeriodStart time.Time
	PeriodEnd   time.Time
	Status      string
	CreatedAt   time.Time
}

func (p PeriodRecord) ToDomain() domain.BudgetPeriod {
	displayEnd := p.PeriodEnd.AddDate(0, 0, -1)
	return domain.BudgetPeriod{
		ID:          p.ID,
		UserID:      p.UserID,
		PeriodStart: p.PeriodStart.Format("2006-01-02"),
		PeriodEnd:   displayEnd.Format("2006-01-02"),
		NextPayday:  p.PeriodEnd.Format("2006-01-02"),
		Status:      p.Status,
		CreatedAt:   p.CreatedAt,
	}
}

func (r *Repository) GetProfilePaydayConfig(ctx context.Context, userID uuid.UUID) (ProfilePaydayConfig, error) {
	var cfg ProfilePaydayConfig
	err := r.db.QueryRow(ctx, `
		SELECT trim(currency_code), timezone, payday_day, next_payday_override
		FROM financial_profiles
		WHERE user_id = $1
	`, userID).Scan(&cfg.CurrencyCode, &cfg.Timezone, &cfg.PaydayDay, &cfg.NextPaydayOverride)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ProfilePaydayConfig{}, domain.ErrPaydayNotConfigured
		}
		return ProfilePaydayConfig{}, fmt.Errorf("load payday config: %w", err)
	}
	return cfg, nil
}

// EnsureActivePeriod creates or retrieves the active budget_period for [start, end),
// closes older active periods, and backfills unassigned transactions in this period.
func (r *Repository) EnsureActivePeriod(ctx context.Context, userID uuid.UUID, start, end time.Time, tz string) (PeriodRecord, error) {
	startStr := start.Format("2006-01-02")
	endStr := end.Format("2006-01-02")

	// Fast read path: avoid opening a write transaction when the active period already exists.
	var existing PeriodRecord
	err := r.db.QueryRow(ctx, `
		SELECT id, user_id, period_start, period_end, status, created_at
		FROM budget_periods
		WHERE user_id = $1 AND period_start = $2::date AND period_end = $3::date AND status = 'active'
	`, userID, startStr, endStr).Scan(
		&existing.ID, &existing.UserID, &existing.PeriodStart, &existing.PeriodEnd, &existing.Status, &existing.CreatedAt,
	)
	if err == nil {
		return existing, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return PeriodRecord{}, fmt.Errorf("lookup active period: %w", err)
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return PeriodRecord{}, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Close any older active periods that ended on or before this period's start.
	if _, err := tx.Exec(ctx, `
		UPDATE budget_periods
		SET status = 'closed'
		WHERE user_id = $1 AND status = 'active' AND period_end <= $2::date
	`, userID, startStr); err != nil {
		return PeriodRecord{}, fmt.Errorf("close previous periods: %w", err)
	}

	var rec PeriodRecord
	err = tx.QueryRow(ctx, `
		INSERT INTO budget_periods (user_id, period_start, period_end, status)
		VALUES ($1, $2::date, $3::date, 'active')
		ON CONFLICT (user_id, period_start) DO UPDATE
		SET status = CASE WHEN budget_periods.status = 'closed' THEN 'closed' ELSE 'active' END
		RETURNING id, user_id, period_start, period_end, status, created_at
	`, userID, startStr, endStr).Scan(
		&rec.ID, &rec.UserID, &rec.PeriodStart, &rec.PeriodEnd, &rec.Status, &rec.CreatedAt,
	)
	if err != nil {
		return PeriodRecord{}, fmt.Errorf("upsert active period: %w", err)
	}

	// Backfill any unassigned transactions that fall within [start, end) in user's local timezone.
	loc, err := time.LoadLocation(tz)
	if err != nil {
		loc = time.UTC
	}
	startUTC := time.Date(rec.PeriodStart.Year(), rec.PeriodStart.Month(), rec.PeriodStart.Day(), 0, 0, 0, 0, loc).UTC()
	endUTC := time.Date(rec.PeriodEnd.Year(), rec.PeriodEnd.Month(), rec.PeriodEnd.Day(), 0, 0, 0, 0, loc).UTC()

	if _, err := tx.Exec(ctx, `
		UPDATE transactions
		SET budget_period_id = $1, updated_at = now()
		WHERE user_id = $2
		  AND budget_period_id IS NULL
		  AND deleted_at IS NULL
		  AND occurred_at >= $3
		  AND occurred_at < $4
	`, rec.ID, userID, startUTC, endUTC); err != nil {
		return PeriodRecord{}, fmt.Errorf("backfill transaction period: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return PeriodRecord{}, fmt.Errorf("commit ensure period: %w", err)
	}
	return rec, nil
}

func (r *Repository) ListPeriods(ctx context.Context, userID uuid.UUID) ([]PeriodRecord, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id, user_id, period_start, period_end, status, created_at
		FROM budget_periods
		WHERE user_id = $1
		ORDER BY period_start DESC
	`, userID)
	if err != nil {
		return nil, fmt.Errorf("list budget periods: %w", err)
	}
	defer rows.Close()

	periods := make([]PeriodRecord, 0)
	for rows.Next() {
		var p PeriodRecord
		if err := rows.Scan(&p.ID, &p.UserID, &p.PeriodStart, &p.PeriodEnd, &p.Status, &p.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan budget period: %w", err)
		}
		periods = append(periods, p)
	}
	return periods, rows.Err()
}

func (r *Repository) FindPeriodByID(ctx context.Context, userID, periodID uuid.UUID) (PeriodRecord, error) {
	var p PeriodRecord
	err := r.db.QueryRow(ctx, `
		SELECT id, user_id, period_start, period_end, status, created_at
		FROM budget_periods
		WHERE id = $1 AND user_id = $2
	`, periodID, userID).Scan(&p.ID, &p.UserID, &p.PeriodStart, &p.PeriodEnd, &p.Status, &p.CreatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return PeriodRecord{}, domain.ErrPeriodNotFound
		}
		return PeriodRecord{}, fmt.Errorf("find budget period: %w", err)
	}
	return p, nil
}

func (r *Repository) GetPlanWithAllocations(ctx context.Context, periodID uuid.UUID) (*domain.BudgetPlan, error) {
	var plan domain.BudgetPlan
	err := r.db.QueryRow(ctx, `
		SELECT id, budget_period_id, planned_income, fixed_allocations_total,
		       savings_allocation, other_allocations_total, variable_budget,
		       calculation_basis, confirmed_at, created_at, updated_at
		FROM budget_plans
		WHERE budget_period_id = $1
	`, periodID).Scan(
		&plan.ID,
		&plan.BudgetPeriodID,
		&plan.PlannedIncome,
		&plan.FixedAllocationsTotal,
		&plan.SavingsAllocation,
		&plan.OtherAllocationsTotal,
		&plan.VariableBudget,
		&plan.CalculationBasis,
		&plan.ConfirmedAt,
		&plan.CreatedAt,
		&plan.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("get budget plan: %w", err)
	}

	plan.AllocationsExceedIncome = (plan.FixedAllocationsTotal + plan.SavingsAllocation + plan.OtherAllocationsTotal) > plan.PlannedIncome

	rows, err := r.db.Query(ctx, `
		SELECT id, budget_plan_id, allocation_type, name, amount, is_active, created_at, updated_at
		FROM budget_allocations
		WHERE budget_plan_id = $1
		ORDER BY allocation_type ASC, lower(name) ASC
	`, plan.ID)
	if err != nil {
		return nil, fmt.Errorf("list budget allocations: %w", err)
	}
	defer rows.Close()

	plan.Allocations = make([]domain.BudgetAllocation, 0)
	for rows.Next() {
		var a domain.BudgetAllocation
		if err := rows.Scan(
			&a.ID, &a.BudgetPlanID, &a.AllocationType, &a.Name,
			&a.Amount, &a.IsActive, &a.CreatedAt, &a.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan budget allocation: %w", err)
		}
		plan.Allocations = append(plan.Allocations, a)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate budget allocations: %w", err)
	}

	return &plan, nil
}

type UpsertPlanParams struct {
	UserID                uuid.UUID
	PeriodID              uuid.UUID
	PlannedIncome         int64
	FixedAllocationsTotal int64
	SavingsAllocation     int64
	OtherAllocationsTotal int64
	VariableBudget        int64
	CalculationBasis      string
	Confirm               bool
	Allocations           []domain.AllocationDraft
}

// UpsertPlanWithAllocations atomically updates the plan snapshot and its allocation rows (ERD 8.5).
func (r *Repository) UpsertPlanWithAllocations(ctx context.Context, p UpsertPlanParams) (*domain.BudgetPlan, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var status string
	err = tx.QueryRow(ctx, `
		SELECT status FROM budget_periods WHERE id = $1 AND user_id = $2 FOR UPDATE
	`, p.PeriodID, p.UserID).Scan(&status)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, domain.ErrPeriodNotFound
		}
		return nil, fmt.Errorf("lock budget period: %w", err)
	}
	if status == domain.PeriodStatusClosed {
		return nil, domain.ErrPeriodClosed
	}

	var confirmedAt *time.Time
	if p.Confirm {
		now := time.Now().UTC()
		confirmedAt = &now
	}

	var planID uuid.UUID
	err = tx.QueryRow(ctx, `
		INSERT INTO budget_plans (
			budget_period_id, planned_income, fixed_allocations_total,
			savings_allocation, other_allocations_total, variable_budget,
			calculation_basis, confirmed_at
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		ON CONFLICT (budget_period_id) DO UPDATE
		SET planned_income = EXCLUDED.planned_income,
		    fixed_allocations_total = EXCLUDED.fixed_allocations_total,
		    savings_allocation = EXCLUDED.savings_allocation,
		    other_allocations_total = EXCLUDED.other_allocations_total,
		    variable_budget = EXCLUDED.variable_budget,
		    calculation_basis = EXCLUDED.calculation_basis,
		    confirmed_at = COALESCE(EXCLUDED.confirmed_at, budget_plans.confirmed_at),
		    updated_at = now()
		RETURNING id
	`,
		p.PeriodID, p.PlannedIncome, p.FixedAllocationsTotal,
		p.SavingsAllocation, p.OtherAllocationsTotal, p.VariableBudget,
		p.CalculationBasis, confirmedAt,
	).Scan(&planID)
	if err != nil {
		return nil, fmt.Errorf("upsert budget plan: %w", err)
	}

	if _, err := tx.Exec(ctx, `DELETE FROM budget_allocations WHERE budget_plan_id = $1`, planID); err != nil {
		return nil, fmt.Errorf("clear old allocations: %w", err)
	}

	if len(p.Allocations) > 0 {
		batch := &pgx.Batch{}
		for _, a := range p.Allocations {
			batch.Queue(`
				INSERT INTO budget_allocations (budget_plan_id, allocation_type, name, amount, is_active)
				VALUES ($1, $2, $3, $4, $5)
			`, planID, a.AllocationType, a.Name, a.Amount, a.IsActive)
		}
		br := tx.SendBatch(ctx, batch)
		for range p.Allocations {
			if _, err := br.Exec(); err != nil {
				_ = br.Close()
				return nil, fmt.Errorf("batch insert allocation: %w", err)
			}
		}
		if err := br.Close(); err != nil {
			return nil, fmt.Errorf("close allocation batch: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit plan snapshot: %w", err)
	}

	return r.GetPlanWithAllocations(ctx, p.PeriodID)
}

type PeriodTotals struct {
	ActualIncome        int64
	TotalExpenses       int64
	ActualVariableSpend int64
	TodayExpenseTotal   int64
}

func (r *Repository) AggregatePeriodTransactions(ctx context.Context, userID, periodID uuid.UUID, todayStartUTC, todayEndUTC time.Time) (PeriodTotals, error) {
	var totals PeriodTotals
	err := r.db.QueryRow(ctx, `
		SELECT
			COALESCE(SUM(CASE WHEN transaction_type = 'income' THEN amount ELSE 0 END), 0),
			COALESCE(SUM(CASE
				WHEN transaction_type = 'expense' THEN amount + admin_fee
				WHEN transaction_type = 'transfer' THEN admin_fee
				ELSE 0
			END), 0),
			COALESCE(SUM(CASE WHEN transaction_type = 'expense' AND counts_toward_variable_budget = true THEN amount + admin_fee ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN transaction_type = 'expense' AND counts_toward_variable_budget = true AND occurred_at >= $3 AND occurred_at < $4 THEN amount + admin_fee ELSE 0 END), 0)
		FROM transactions
		WHERE user_id = $1
		  AND budget_period_id = $2
		  AND status = 'posted'
		  AND deleted_at IS NULL
	`, userID, periodID, todayStartUTC, todayEndUTC).Scan(
		&totals.ActualIncome,
		&totals.TotalExpenses,
		&totals.ActualVariableSpend,
		&totals.TodayExpenseTotal,
	)
	if err != nil {
		return PeriodTotals{}, fmt.Errorf("aggregate period transactions: %w", err)
	}
	return totals, nil
}
