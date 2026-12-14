package application

import (
	"context"
	"time"

	"github.com/google/uuid"
	"golang.org/x/sync/errgroup"

	budgetDomain "fintrack/backend/internal/modules/budget/domain"
	"fintrack/backend/internal/modules/report/domain"
	"fintrack/backend/internal/modules/report/infrastructure"
	"fintrack/backend/internal/platform/clock"
)

type Repository interface {
	GetCashPosition(ctx context.Context, userID uuid.UUID) (domain.CashPosition, error)
	GetRecentTransactions(ctx context.Context, userID uuid.UUID, limit int) ([]domain.RecentTransaction, error)
	GetRangeAggregates(ctx context.Context, userID uuid.UUID, startUTC, endUTC time.Time) (infrastructure.RangeAggregates, error)
	GetBreakdownByCategory(ctx context.Context, userID uuid.UUID, txType string, startUTC, endUTC time.Time) ([]domain.CategoryBreakdownItem, error)
	GetTrends(ctx context.Context, userID uuid.UUID, tz, granularity string, startUTC, endUTC time.Time) ([]domain.TrendPoint, error)
}

// BudgetProvider decouples the report module from the budget module's internal implementation.
type BudgetProvider interface {
	// GetCurrentPeriod returns the full current period (plan, allocations, live metrics). Used by the dashboard.
	GetCurrentPeriod(ctx context.Context, userID uuid.UUID) (budgetDomain.PeriodDetail, error)
	// ResolvePeriodRef returns only dates + locale of a period (current when periodID is nil). Used by reports.
	ResolvePeriodRef(ctx context.Context, userID uuid.UUID, periodID *uuid.UUID) (budgetDomain.PeriodRef, error)
	// GetLocale returns the user's timezone and currency with one profile lookup.
	GetLocale(ctx context.Context, userID uuid.UUID) (timezone, currency string, err error)
}

type Service struct {
	repo   Repository
	budget BudgetProvider
	clock  clock.Clock
}

func NewService(repo Repository, budget BudgetProvider, clk clock.Clock) *Service {
	return &Service{
		repo:   repo,
		budget: budget,
		clock:  clk,
	}
}

func (s *Service) GetDashboard(ctx context.Context, userID uuid.UUID) (domain.DashboardResponse, error) {
	detail, err := s.budget.GetCurrentPeriod(ctx, userID)
	if err != nil {
		return domain.DashboardResponse{}, err
	}

	startUTC, endUTC, err := localDatesToUTCRange(detail.Period.PeriodStart, detail.Period.NextPayday, detail.Timezone)
	if err != nil {
		return domain.DashboardResponse{}, err
	}

	// Execute independent dashboard read queries concurrently to reduce total DB latency.
	var (
		cashPos           domain.CashPosition
		categoryBreakdown []domain.CategoryBreakdownItem
		recentTx          []domain.RecentTransaction
	)
	g, gctx := errgroup.WithContext(ctx)
	g.Go(func() error {
		var err error
		cashPos, err = s.repo.GetCashPosition(gctx, userID)
		return err
	})
	g.Go(func() error {
		var err error
		categoryBreakdown, err = s.repo.GetBreakdownByCategory(gctx, userID, "expense", startUTC, endUTC)
		return err
	})
	g.Go(func() error {
		var err error
		recentTx, err = s.repo.GetRecentTransactions(gctx, userID, 5)
		return err
	})
	if err := g.Wait(); err != nil {
		return domain.DashboardResponse{}, err
	}

	income := domain.IncomeOverview{Actual: detail.Metrics.ActualIncome}
	allocs := domain.AllocationsOverview{}
	budget := domain.BudgetOverview{
		ActualVariableSpend: detail.Metrics.ActualVariableSpend,
		RemainingVariable:   detail.Metrics.RemainingVariableBudget,
		DailySafeLimit:      detail.Metrics.DailySafeLimit,
		IsOverBudget:        detail.Metrics.IsOverBudget,
		CalculationBasis:    budgetDomain.BasisPlannedIncome,
	}

	if detail.Plan != nil {
		income.Planned = detail.Plan.PlannedIncome
		allocs.Fixed = detail.Plan.FixedAllocationsTotal
		allocs.Savings = detail.Plan.SavingsAllocation
		allocs.Other = detail.Plan.OtherAllocationsTotal
		allocs.ExceedsIncome = detail.Plan.AllocationsExceedIncome
		budget.Variable = detail.Plan.VariableBudget
		budget.CalculationBasis = detail.Plan.CalculationBasis
	}

	return domain.DashboardResponse{
		Period: domain.DashboardPeriod{
			ID:            detail.Period.ID,
			StartDate:     detail.Period.PeriodStart,
			EndDate:       detail.Period.PeriodEnd,
			NextPayday:    detail.Period.NextPayday,
			RemainingDays: detail.Metrics.RemainingDays,
			Status:        detail.Period.Status,
		},
		CashPosition: cashPos,
		Income:       income,
		Allocations:  allocs,
		Budget:       budget,
		Today: domain.TodayOverview{
			ExpenseTotal:            detail.Metrics.TodayExpenseTotal,
			Status:                  detail.Metrics.TodaySpendingStatus,
			WarningThresholdPercent: detail.Metrics.WarningThresholdPercent,
		},
		CategoryBreakdown:  categoryBreakdown,
		RecentTransactions: recentTx,
		Currency:           detail.Currency,
		Metadata: domain.DashboardMetadata{
			Currency:     detail.Currency,
			Timezone:     detail.Timezone,
			CalculatedAt: s.clock.Now().UTC(),
		},
	}, nil
}

type ReportRangeInput struct {
	Mode     string
	PeriodID *uuid.UUID
	Month    string // YYYY-MM
	From     string // YYYY-MM-DD
	To       string // YYYY-MM-DD
}

type resolvedRange struct {
	Mode      string
	StartDate string // Inclusive YYYY-MM-DD
	EndDate   string // Inclusive YYYY-MM-DD
	StartUTC  time.Time
	EndUTC    time.Time
	Currency  string
	Timezone  string
}

func (s *Service) GetSummaryReport(ctx context.Context, userID uuid.UUID, in ReportRangeInput) (domain.SummaryReport, error) {
	rng, err := s.resolveRange(ctx, userID, in)
	if err != nil {
		return domain.SummaryReport{}, err
	}
	return s.buildSummary(ctx, userID, rng)
}

func (s *Service) GetExpensesByCategoryReport(ctx context.Context, userID uuid.UUID, in ReportRangeInput) (domain.CategoryReport, error) {
	rng, err := s.resolveRange(ctx, userID, in)
	if err != nil {
		return domain.CategoryReport{}, err
	}
	return s.buildCategoryReport(ctx, userID, rng)
}

func (s *Service) GetTrendsReport(ctx context.Context, userID uuid.UUID, granularityRaw string, in ReportRangeInput) (domain.TrendsReport, error) {
	granularity, err := domain.ValidateGranularity(granularityRaw)
	if err != nil {
		return domain.TrendsReport{}, err
	}

	rng, err := s.resolveRange(ctx, userID, in)
	if err != nil {
		return domain.TrendsReport{}, err
	}
	return s.buildTrends(ctx, userID, granularity, rng)
}

// GetOverviewReport returns summary, expenses-by-category, and trends for one range.
// The period/range is resolved once and the three report views are computed concurrently.
func (s *Service) GetOverviewReport(ctx context.Context, userID uuid.UUID, granularityRaw string, in ReportRangeInput) (domain.ReportsOverview, error) {
	granularity, err := domain.ValidateGranularity(granularityRaw)
	if err != nil {
		return domain.ReportsOverview{}, err
	}

	rng, err := s.resolveRange(ctx, userID, in)
	if err != nil {
		return domain.ReportsOverview{}, err
	}

	var out domain.ReportsOverview
	g, gctx := errgroup.WithContext(ctx)
	g.Go(func() error {
		var err error
		out.Summary, err = s.buildSummary(gctx, userID, rng)
		return err
	})
	g.Go(func() error {
		var err error
		out.ExpensesByCategory, err = s.buildCategoryReport(gctx, userID, rng)
		return err
	})
	g.Go(func() error {
		var err error
		out.Trends, err = s.buildTrends(gctx, userID, granularity, rng)
		return err
	})
	if err := g.Wait(); err != nil {
		return domain.ReportsOverview{}, err
	}
	return out, nil
}

func (s *Service) buildSummary(ctx context.Context, userID uuid.UUID, rng resolvedRange) (domain.SummaryReport, error) {
	agg, err := s.repo.GetRangeAggregates(ctx, userID, rng.StartUTC, rng.EndUTC)
	if err != nil {
		return domain.SummaryReport{}, err
	}

	incomeBySource, err := s.repo.GetBreakdownByCategory(ctx, userID, "income", rng.StartUTC, rng.EndUTC)
	if err != nil {
		return domain.SummaryReport{}, err
	}

	return domain.SummaryReport{
		ReportMode:       rng.Mode,
		StartDate:        rng.StartDate,
		EndDate:          rng.EndDate,
		TotalIncome:      agg.TotalIncome,
		TotalExpenses:    agg.TotalExpenses,
		VariableExpenses: agg.VariableExpenses,
		NetCashFlow:      agg.TotalIncome - agg.TotalExpenses,
		TransactionCount: agg.TransactionCount,
		IncomeBySource:   incomeBySource,
		Currency:         rng.Currency,
		Timezone:         rng.Timezone,
	}, nil
}

func (s *Service) buildCategoryReport(ctx context.Context, userID uuid.UUID, rng resolvedRange) (domain.CategoryReport, error) {
	items, err := s.repo.GetBreakdownByCategory(ctx, userID, "expense", rng.StartUTC, rng.EndUTC)
	if err != nil {
		return domain.CategoryReport{}, err
	}

	var total int64
	for _, it := range items {
		total += it.TotalAmount
	}

	return domain.CategoryReport{
		ReportMode: rng.Mode,
		StartDate:  rng.StartDate,
		EndDate:    rng.EndDate,
		Total:      total,
		Categories: items,
		Currency:   rng.Currency,
		Timezone:   rng.Timezone,
	}, nil
}

func (s *Service) buildTrends(ctx context.Context, userID uuid.UUID, granularity string, rng resolvedRange) (domain.TrendsReport, error) {
	points, err := s.repo.GetTrends(ctx, userID, rng.Timezone, granularity, rng.StartUTC, rng.EndUTC)
	if err != nil {
		return domain.TrendsReport{}, err
	}

	return domain.TrendsReport{
		Granularity: granularity,
		StartDate:   rng.StartDate,
		EndDate:     rng.EndDate,
		Points:      points,
		Currency:    rng.Currency,
		Timezone:    rng.Timezone,
	}, nil
}

// localeOrDefault reads the user's timezone/currency, falling back to Asia/Jakarta + IDR when unavailable.
func (s *Service) localeOrDefault(ctx context.Context, userID uuid.UUID) (tz, currency string) {
	tz, currency = "Asia/Jakarta", "IDR"
	if t, c, err := s.budget.GetLocale(ctx, userID); err == nil {
		tz, currency = t, c
	}
	return tz, currency
}

func (s *Service) resolveRange(ctx context.Context, userID uuid.UUID, in ReportRangeInput) (resolvedRange, error) {
	mode, err := domain.ValidateReportMode(in.Mode)
	if err != nil {
		return resolvedRange{}, err
	}

	switch mode {
	case domain.ReportModePaydayPeriod:
		ref, err := s.budget.ResolvePeriodRef(ctx, userID, in.PeriodID)
		if err != nil {
			return resolvedRange{}, err
		}
		startUTC, endUTC, err := localDatesToUTCRange(ref.PeriodStart, ref.NextPayday, ref.Timezone)
		if err != nil {
			return resolvedRange{}, err
		}
		return resolvedRange{
			Mode:      domain.ReportModePaydayPeriod,
			StartDate: ref.PeriodStart,
			EndDate:   ref.PeriodEnd,
			StartUTC:  startUTC,
			EndUTC:    endUTC,
			Currency:  ref.Currency,
			Timezone:  ref.Timezone,
		}, nil

	case domain.ReportModeCalendarMonth:
		tz, currency := s.localeOrDefault(ctx, userID)
		loc, err := time.LoadLocation(tz)
		if err != nil {
			loc = time.UTC
		}

		var year int
		var month time.Month
		if in.Month != "" {
			parsed, err := time.Parse("2006-01", in.Month)
			if err != nil {
				return resolvedRange{}, domain.ErrInvalidMonth
			}
			year, month = parsed.Year(), parsed.Month()
		} else {
			localNow := s.clock.Now().In(loc)
			year, month = localNow.Year(), localNow.Month()
		}

		startLocal := time.Date(year, month, 1, 0, 0, 0, 0, loc)
		endLocalExcl := startLocal.AddDate(0, 1, 0)
		endLocalIncl := endLocalExcl.AddDate(0, 0, -1)

		return resolvedRange{
			Mode:      domain.ReportModeCalendarMonth,
			StartDate: startLocal.Format("2006-01-02"),
			EndDate:   endLocalIncl.Format("2006-01-02"),
			StartUTC:  startLocal.UTC(),
			EndUTC:    endLocalExcl.UTC(),
			Currency:  currency,
			Timezone:  tz,
		}, nil

	default: // custom
		if in.From == "" || in.To == "" {
			return resolvedRange{}, domain.ErrInvalidDateRange
		}
		tz, currency := s.localeOrDefault(ctx, userID)
		loc, err := time.LoadLocation(tz)
		if err != nil {
			loc = time.UTC
		}
		fromDate, err := time.Parse("2006-01-02", in.From)
		if err != nil {
			return resolvedRange{}, domain.ErrInvalidDateRange
		}
		toDate, err := time.Parse("2006-01-02", in.To)
		if err != nil || toDate.Before(fromDate) {
			return resolvedRange{}, domain.ErrInvalidDateRange
		}

		startLocal := time.Date(fromDate.Year(), fromDate.Month(), fromDate.Day(), 0, 0, 0, 0, loc)
		endLocalExcl := time.Date(toDate.Year(), toDate.Month(), toDate.Day(), 0, 0, 0, 0, loc).AddDate(0, 0, 1)

		return resolvedRange{
			Mode:      domain.ReportModeCustom,
			StartDate: fromDate.Format("2006-01-02"),
			EndDate:   toDate.Format("2006-01-02"),
			StartUTC:  startLocal.UTC(),
			EndUTC:    endLocalExcl.UTC(),
			Currency:  currency,
			Timezone:  tz,
		}, nil
	}
}

func localDatesToUTCRange(startDate, exclusiveEndDate, tz string) (time.Time, time.Time, error) {
	loc, err := time.LoadLocation(tz)
	if err != nil {
		loc = time.UTC
	}
	s, err := time.Parse("2006-01-02", startDate)
	if err != nil {
		return time.Time{}, time.Time{}, err
	}
	e, err := time.Parse("2006-01-02", exclusiveEndDate)
	if err != nil {
		return time.Time{}, time.Time{}, err
	}
	startLocal := time.Date(s.Year(), s.Month(), s.Day(), 0, 0, 0, 0, loc)
	endLocal := time.Date(e.Year(), e.Month(), e.Day(), 0, 0, 0, 0, loc)
	return startLocal.UTC(), endLocal.UTC(), nil
}
