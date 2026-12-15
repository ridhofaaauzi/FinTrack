package application

import (
	"context"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/budget/domain"
	"fintrack/backend/internal/modules/budget/infrastructure"
	"fintrack/backend/internal/platform/clock"
)

type Repository interface {
	GetProfilePaydayConfig(ctx context.Context, userID uuid.UUID) (infrastructure.ProfilePaydayConfig, error)
	EnsureActivePeriod(ctx context.Context, userID uuid.UUID, start, end time.Time, tz string) (infrastructure.PeriodRecord, error)
	ListPeriods(ctx context.Context, userID uuid.UUID) ([]infrastructure.PeriodRecord, error)
	FindPeriodByID(ctx context.Context, userID, periodID uuid.UUID) (infrastructure.PeriodRecord, error)
	GetPlanWithAllocations(ctx context.Context, periodID uuid.UUID) (*domain.BudgetPlan, error)
	UpsertPlanWithAllocations(ctx context.Context, p infrastructure.UpsertPlanParams) (*domain.BudgetPlan, error)
	AggregatePeriodTransactions(ctx context.Context, userID, periodID uuid.UUID, todayStartUTC, todayEndUTC time.Time) (infrastructure.PeriodTotals, error)
	ListCategoryBudgets(ctx context.Context, userID, periodID uuid.UUID) ([]domain.CategoryBudgetItem, error)
	ReplaceCategoryBudgets(ctx context.Context, userID, periodID uuid.UUID, drafts []domain.CategoryBudgetDraft) error
}

type Service struct {
	repo  Repository
	clock clock.Clock
}

func NewService(repo Repository, clk clock.Clock) *Service {
	return &Service{
		repo:  repo,
		clock: clk,
	}
}

func (s *Service) GetCurrentPeriod(ctx context.Context, userID uuid.UUID) (domain.PeriodDetail, error) {
	cfg, err := s.repo.GetProfilePaydayConfig(ctx, userID)
	if err != nil {
		return domain.PeriodDetail{}, err
	}

	todayStartUTC, todayEndUTC, todayLocal := domain.LocalDayUTCBounds(s.clock.Now(), cfg.Timezone)

	bounds, err := domain.ResolvePeriodBounds(todayLocal, cfg.PaydayDay, cfg.NextPaydayOverride)
	if err != nil {
		return domain.PeriodDetail{}, err
	}

	periodRec, err := s.repo.EnsureActivePeriod(ctx, userID, bounds.Start, bounds.End, cfg.Timezone)
	if err != nil {
		return domain.PeriodDetail{}, err
	}

	return s.buildPeriodDetail(ctx, userID, periodRec, cfg, todayStartUTC, todayEndUTC, todayLocal)
}

// ResolvePeriodRef returns only the date range and locale of a period (the current one when periodID is nil).
// It runs profile lookup + period lookup and skips plan, allocation, and transaction aggregation queries.
func (s *Service) ResolvePeriodRef(ctx context.Context, userID uuid.UUID, periodID *uuid.UUID) (domain.PeriodRef, error) {
	cfg, err := s.repo.GetProfilePaydayConfig(ctx, userID)
	if err != nil {
		return domain.PeriodRef{}, err
	}

	var rec infrastructure.PeriodRecord
	if periodID != nil {
		rec, err = s.repo.FindPeriodByID(ctx, userID, *periodID)
	} else {
		_, _, todayLocal := domain.LocalDayUTCBounds(s.clock.Now(), cfg.Timezone)
		bounds, berr := domain.ResolvePeriodBounds(todayLocal, cfg.PaydayDay, cfg.NextPaydayOverride)
		if berr != nil {
			return domain.PeriodRef{}, berr
		}
		rec, err = s.repo.EnsureActivePeriod(ctx, userID, bounds.Start, bounds.End, cfg.Timezone)
	}
	if err != nil {
		return domain.PeriodRef{}, err
	}

	p := rec.ToDomain()
	return domain.PeriodRef{
		PeriodStart: p.PeriodStart,
		PeriodEnd:   p.PeriodEnd,
		NextPayday:  p.NextPayday,
		Timezone:    cfg.Timezone,
		Currency:    cfg.CurrencyCode,
	}, nil
}

// GetLocale returns the user's timezone and currency with a single profile lookup.
func (s *Service) GetLocale(ctx context.Context, userID uuid.UUID) (timezone, currency string, err error) {
	cfg, err := s.repo.GetProfilePaydayConfig(ctx, userID)
	if err != nil {
		return "", "", err
	}
	return cfg.Timezone, cfg.CurrencyCode, nil
}

func (s *Service) ListPeriods(ctx context.Context, userID uuid.UUID) ([]domain.BudgetPeriod, error) {
	records, err := s.repo.ListPeriods(ctx, userID)
	if err != nil {
		return nil, err
	}
	res := make([]domain.BudgetPeriod, 0, len(records))
	for _, r := range records {
		res = append(res, r.ToDomain())
	}
	return res, nil
}

func (s *Service) GetPeriodPlan(ctx context.Context, userID, periodID uuid.UUID) (domain.PeriodDetail, error) {
	cfg, err := s.repo.GetProfilePaydayConfig(ctx, userID)
	if err != nil {
		return domain.PeriodDetail{}, err
	}

	periodRec, err := s.repo.FindPeriodByID(ctx, userID, periodID)
	if err != nil {
		return domain.PeriodDetail{}, err
	}

	todayStartUTC, todayEndUTC, todayLocal := domain.LocalDayUTCBounds(s.clock.Now(), cfg.Timezone)
	return s.buildPeriodDetail(ctx, userID, periodRec, cfg, todayStartUTC, todayEndUTC, todayLocal)
}

type UpsertPlanInput struct {
	PlannedIncome    int64
	CalculationBasis string
	Confirm          bool
	Allocations      []domain.AllocationDraft
}

func (s *Service) UpsertPeriodPlan(ctx context.Context, userID, periodID uuid.UUID, in UpsertPlanInput) (domain.PeriodDetail, error) {
	if in.PlannedIncome < 0 {
		return domain.PeriodDetail{}, domain.ErrInvalidAmount
	}
	basis, err := domain.ValidateBasis(in.CalculationBasis)
	if err != nil {
		return domain.PeriodDetail{}, err
	}

	validatedAllocs := make([]domain.AllocationDraft, 0, len(in.Allocations))
	for _, a := range in.Allocations {
		va, err := domain.ValidateAllocationDraft(a)
		if err != nil {
			return domain.PeriodDetail{}, err
		}
		validatedAllocs = append(validatedAllocs, va)
	}

	totals := domain.ComputePlanTotals(in.PlannedIncome, validatedAllocs)

	_, err = s.repo.UpsertPlanWithAllocations(ctx, infrastructure.UpsertPlanParams{
		UserID:                userID,
		PeriodID:              periodID,
		PlannedIncome:         in.PlannedIncome,
		FixedAllocationsTotal: totals.FixedTotal,
		SavingsAllocation:     totals.SavingsTotal,
		OtherAllocationsTotal: totals.OtherTotal,
		VariableBudget:        totals.VariableBudget,
		CalculationBasis:      basis,
		Confirm:               in.Confirm,
		Allocations:           validatedAllocs,
	})
	if err != nil {
		return domain.PeriodDetail{}, err
	}

	return s.GetPeriodPlan(ctx, userID, periodID)
}

func (s *Service) buildPeriodDetail(
	ctx context.Context,
	userID uuid.UUID,
	periodRec infrastructure.PeriodRecord,
	cfg infrastructure.ProfilePaydayConfig,
	todayStartUTC, todayEndUTC, todayLocal time.Time,
) (domain.PeriodDetail, error) {
	plan, err := s.repo.GetPlanWithAllocations(ctx, periodRec.ID)
	if err != nil {
		return domain.PeriodDetail{}, err
	}

	txTotals, err := s.repo.AggregatePeriodTransactions(ctx, userID, periodRec.ID, todayStartUTC, todayEndUTC)
	if err != nil {
		return domain.PeriodDetail{}, err
	}

	var variableBudget int64
	if plan != nil {
		variableBudget = plan.VariableBudget
	}

	remainingDays, err := domain.RemainingDays(todayLocal, periodRec.PeriodEnd)
	if err != nil {
		// For closed/historical periods, remaining_days is 0 and daily_safe_limit is 0.
		return domain.PeriodDetail{
			Period: periodRec.ToDomain(),
			Plan:   plan,
			Metrics: domain.CalculationMetrics{
				RemainingDays:           0,
				ActualIncome:            txTotals.ActualIncome,
				TotalExpenses:           txTotals.TotalExpenses,
				ActualVariableSpend:     txTotals.ActualVariableSpend,
				RemainingVariableBudget: variableBudget - txTotals.ActualVariableSpend,
				DailySafeLimit:          0,
				IsOverBudget:            (variableBudget - txTotals.ActualVariableSpend) < 0,
				TodayExpenseTotal:       txTotals.TodayExpenseTotal,
				TodaySpendingStatus:     domain.SpendingStatusSafe,
				WarningThresholdPercent: domain.DefaultWarningThresholdPercent,
			},
			Currency: cfg.CurrencyCode,
			Timezone: cfg.Timezone,
		}, nil
	}

	metrics, err := domain.CalculateBudgetMetrics(domain.CalculationInput{
		VariableBudget:          variableBudget,
		ActualIncome:            txTotals.ActualIncome,
		TotalExpenses:           txTotals.TotalExpenses,
		ActualVariableSpend:     txTotals.ActualVariableSpend,
		TodayExpenseTotal:       txTotals.TodayExpenseTotal,
		RemainingDays:           remainingDays,
		WarningThresholdPercent: domain.DefaultWarningThresholdPercent,
	})
	if err != nil {
		return domain.PeriodDetail{}, err
	}

	return domain.PeriodDetail{
		Period:   periodRec.ToDomain(),
		Plan:     plan,
		Metrics:  metrics,
		Currency: cfg.CurrencyCode,
		Timezone: cfg.Timezone,
	}, nil
}

func (s *Service) GetCategoryBudgets(ctx context.Context, userID, periodID uuid.UUID) (domain.CategoryBudgetsSummary, error) {
	cfg, err := s.repo.GetProfilePaydayConfig(ctx, userID)
	if err != nil {
		return domain.CategoryBudgetsSummary{}, err
	}

	if _, err := s.repo.FindPeriodByID(ctx, userID, periodID); err != nil {
		return domain.CategoryBudgetsSummary{}, err
	}

	plan, err := s.repo.GetPlanWithAllocations(ctx, periodID)
	if err != nil {
		return domain.CategoryBudgetsSummary{}, err
	}

	items, err := s.repo.ListCategoryBudgets(ctx, userID, periodID)
	if err != nil {
		return domain.CategoryBudgetsSummary{}, err
	}

	var variableBudget int64
	if plan != nil {
		variableBudget = plan.VariableBudget
	}

	var totalLimit int64
	for _, it := range items {
		totalLimit += it.LimitAmount
	}

	return domain.CategoryBudgetsSummary{
		BudgetPeriodID:        periodID,
		VariableBudget:        variableBudget,
		TotalCategoryLimit:    totalLimit,
		ExceedsVariableBudget: totalLimit > 0 && totalLimit > variableBudget,
		Items:                 items,
		Currency:              cfg.CurrencyCode,
	}, nil
}

func (s *Service) ReplaceCategoryBudgets(ctx context.Context, userID, periodID uuid.UUID, drafts []domain.CategoryBudgetDraft) (domain.CategoryBudgetsSummary, error) {
	validated, err := domain.ValidateCategoryBudgetDrafts(drafts)
	if err != nil {
		return domain.CategoryBudgetsSummary{}, err
	}

	if err := s.repo.ReplaceCategoryBudgets(ctx, userID, periodID, validated); err != nil {
		return domain.CategoryBudgetsSummary{}, err
	}

	return s.GetCategoryBudgets(ctx, userID, periodID)
}
