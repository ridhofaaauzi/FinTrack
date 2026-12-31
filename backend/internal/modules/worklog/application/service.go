package application

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	budgetDomain "fintrack/backend/internal/modules/budget/domain"
	"fintrack/backend/internal/modules/worklog/domain"
	"fintrack/backend/internal/modules/worklog/infrastructure"
	"fintrack/backend/internal/platform/clock"
)

type Repository interface {
	GetProfileWageConfig(ctx context.Context, userID uuid.UUID) (infrastructure.ProfileWageConfig, error)
	FindPeriodByID(ctx context.Context, userID, periodID uuid.UUID) (infrastructure.PeriodRow, error)
	ListLogsByDateRange(ctx context.Context, userID uuid.UUID, startInclusive, endExclusive time.Time) ([]domain.WorkLog, error)
	UpsertLog(ctx context.Context, p infrastructure.UpsertLogParams) (domain.WorkLog, error)
	BatchUpsertLogs(ctx context.Context, p infrastructure.BatchUpsertParams) (int, error)
	DeleteLog(ctx context.Context, userID uuid.UUID, workDate time.Time) error
	FindSettlementByPeriod(ctx context.Context, userID, periodID uuid.UUID) (*domain.Settlement, error)
	SettlePeriodTx(ctx context.Context, p infrastructure.SettlePeriodParams) (domain.Settlement, error)
}

type BudgetPeriodResolver interface {
	GetCurrentPeriod(ctx context.Context, userID uuid.UUID) (budgetDomain.PeriodDetail, error)
}

type Service struct {
	repo         Repository
	budgetPeriod BudgetPeriodResolver
	clock        clock.Clock
}

func NewService(repo Repository, budgetPeriod BudgetPeriodResolver, clk clock.Clock) *Service {
	return &Service{
		repo:         repo,
		budgetPeriod: budgetPeriod,
		clock:        clk,
	}
}

func (s *Service) resolvePeriodID(ctx context.Context, userID uuid.UUID, periodID *uuid.UUID) (uuid.UUID, error) {
	if periodID != nil {
		row, err := s.repo.FindPeriodByID(ctx, userID, *periodID)
		if err != nil {
			return uuid.Nil, err
		}
		return row.ID, nil
	}

	cur, err := s.budgetPeriod.GetCurrentPeriod(ctx, userID)
	if err != nil {
		return uuid.Nil, err
	}
	return cur.Period.ID, nil
}

// resolveWorkLogRange resolves [startInclusive, endExclusive) for work logs.
// Priority:
//  1. Explicit start_date & end_date (inclusive calendar dates, max 366 days)
//  2. Explicit month (YYYY-MM -> full calendar month 1st to last day)
//  3. Current calendar month in user's timezone (1st to 28/29/30/31)
func resolveWorkLogRange(nowUTC time.Time, tz, monthParam, startParam, endParam string) (time.Time, time.Time, error) {
	sTrim := strings.TrimSpace(startParam)
	eTrim := strings.TrimSpace(endParam)
	if sTrim != "" || eTrim != "" {
		if sTrim == "" || eTrim == "" {
			return time.Time{}, time.Time{}, domain.ErrInvalidWorkDate
		}
		start, _, err := domain.ParseWorkDate(sTrim)
		if err != nil {
			return time.Time{}, time.Time{}, err
		}
		end, _, err := domain.ParseWorkDate(eTrim)
		if err != nil {
			return time.Time{}, time.Time{}, err
		}
		if end.Before(start) || end.Sub(start) > 366*24*time.Hour {
			return time.Time{}, time.Time{}, domain.ErrInvalidWorkDate
		}
		return start, end.AddDate(0, 0, 1), nil
	}

	trimmed := strings.TrimSpace(monthParam)
	if trimmed != "" {
		parsed, err := time.Parse("2006-01", trimmed)
		if err != nil {
			return time.Time{}, time.Time{}, domain.ErrInvalidWorkDate
		}
		start := time.Date(parsed.Year(), parsed.Month(), 1, 0, 0, 0, 0, time.UTC)
		return start, start.AddDate(0, 1, 0), nil
	}

	loc, err := time.LoadLocation(tz)
	if err != nil || tz == "" {
		loc = time.UTC
	}
	localNow := nowUTC.In(loc)
	start := time.Date(localNow.Year(), localNow.Month(), 1, 0, 0, 0, 0, time.UTC)
	return start, start.AddDate(0, 1, 0), nil
}

type SummaryFilter struct {
	PeriodID  *uuid.UUID
	Month     string
	StartDate string
	EndDate   string
}

func (s *Service) GetSummary(ctx context.Context, userID uuid.UUID, filter SummaryFilter) (domain.PeriodWorkSummary, error) {
	cfg, err := s.repo.GetProfileWageConfig(ctx, userID)
	if err != nil {
		return domain.PeriodWorkSummary{}, err
	}

	pID, err := s.resolvePeriodID(ctx, userID, filter.PeriodID)
	if err != nil {
		return domain.PeriodWorkSummary{}, err
	}

	startDate, endExclusive, err := resolveWorkLogRange(s.clock.Now(), cfg.Timezone, filter.Month, filter.StartDate, filter.EndDate)
	if err != nil {
		return domain.PeriodWorkSummary{}, err
	}

	logs, err := s.repo.ListLogsByDateRange(ctx, userID, startDate, endExclusive)
	if err != nil {
		return domain.PeriodWorkSummary{}, err
	}

	settlement, err := s.repo.FindSettlementByPeriod(ctx, userID, pID)
	if err != nil {
		return domain.PeriodWorkSummary{}, err
	}

	effectiveTarget := domain.ResolveEffectiveTargetWorkDays(startDate, endExclusive, cfg.WorkDaysSchedule, cfg.TargetWorkDays, logs)
	totals := domain.ComputeSummary(logs, cfg.DailyRate, effectiveTarget)
	displayEnd := endExclusive.AddDate(0, 0, -1)
	if displayEnd.Before(startDate) {
		displayEnd = startDate
	}

	return domain.PeriodWorkSummary{
		PeriodID:           pID,
		PeriodStart:        startDate.Format("2006-01-02"),
		PeriodEnd:          displayEnd.Format("2006-01-02"),
		PayScheme:          cfg.PayScheme,
		DailyRate:          cfg.DailyRate,
		OvertimeHourlyRate: cfg.OvertimeHourlyRate,
		TargetWorkDays:     effectiveTarget,
		WorkDaysSchedule:   cfg.WorkDaysSchedule,
		Currency:           cfg.CurrencyCode,
		Totals:             totals,
		Settlement:         settlement,
		Logs:               logs,
	}, nil
}

type UpsertLogInput struct {
	WorkDate         string
	AttendanceStatus string
	DailyRate        *int64
	OvertimeMinutes  int
	OvertimeAmount   *int64
	Note             *string
}

func (s *Service) UpsertLog(ctx context.Context, userID uuid.UUID, input UpsertLogInput) (domain.WorkLog, error) {
	parsedDate, _, err := domain.ParseWorkDate(input.WorkDate)
	if err != nil {
		return domain.WorkLog{}, err
	}

	status, err := domain.NormalizeAttendanceStatus(input.AttendanceStatus)
	if err != nil {
		return domain.WorkLog{}, err
	}

	cfg, err := s.repo.GetProfileWageConfig(ctx, userID)
	if err != nil {
		return domain.WorkLog{}, err
	}

	rateSnapshot := cfg.DailyRate
	if input.DailyRate != nil {
		rateSnapshot = *input.DailyRate
	}

	basePay, err := domain.ComputeBasePay(status, rateSnapshot)
	if err != nil {
		return domain.WorkLog{}, err
	}

	overtimePay, err := domain.ComputeOvertimePay(input.OvertimeMinutes, cfg.OvertimeHourlyRate, input.OvertimeAmount)
	if err != nil {
		return domain.WorkLog{}, err
	}

	var cleanNote *string
	if input.Note != nil {
		trimmed := strings.TrimSpace(*input.Note)
		if trimmed != "" {
			cleanNote = &trimmed
		}
	}

	return s.repo.UpsertLog(ctx, infrastructure.UpsertLogParams{
		UserID:            userID,
		WorkDate:          parsedDate,
		AttendanceStatus:  status,
		DailyRateSnapshot: rateSnapshot,
		BasePayAmount:     basePay,
		OvertimeMinutes:   input.OvertimeMinutes,
		OvertimeAmount:    overtimePay,
		Note:              cleanNote,
	})
}

type BatchUpsertInput struct {
	Dates            []string
	AttendanceStatus string
	SkipExisting     bool
}

func (s *Service) BatchUpsertLogs(ctx context.Context, userID uuid.UUID, input BatchUpsertInput) (int, error) {
	if len(input.Dates) == 0 || len(input.Dates) > 31 {
		return 0, domain.ErrInvalidBatchDates
	}

	status, err := domain.NormalizeAttendanceStatus(input.AttendanceStatus)
	if err != nil {
		return 0, err
	}

	seen := make(map[string]struct{}, len(input.Dates))
	parsedDates := make([]time.Time, 0, len(input.Dates))
	for _, raw := range input.Dates {
		t, normalized, err := domain.ParseWorkDate(raw)
		if err != nil {
			return 0, err
		}
		if _, dup := seen[normalized]; dup {
			continue
		}
		seen[normalized] = struct{}{}
		parsedDates = append(parsedDates, t)
	}

	cfg, err := s.repo.GetProfileWageConfig(ctx, userID)
	if err != nil {
		return 0, err
	}

	basePay, err := domain.ComputeBasePay(status, cfg.DailyRate)
	if err != nil {
		return 0, err
	}

	return s.repo.BatchUpsertLogs(ctx, infrastructure.BatchUpsertParams{
		UserID:            userID,
		WorkDates:         parsedDates,
		AttendanceStatus:  status,
		DailyRateSnapshot: cfg.DailyRate,
		BasePayAmount:     basePay,
		SkipExisting:      input.SkipExisting,
	})
}

func (s *Service) DeleteLog(ctx context.Context, userID uuid.UUID, rawDate string) error {
	parsedDate, _, err := domain.ParseWorkDate(rawDate)
	if err != nil {
		return err
	}
	return s.repo.DeleteLog(ctx, userID, parsedDate)
}

type SettlePeriodInput struct {
	PeriodID      *uuid.UUID
	Month         string
	StartDate     string
	EndDate       string
	CategoryID    *uuid.UUID
	SettledAmount *int64
	Description   string
}

func (s *Service) SettlePeriod(ctx context.Context, userID uuid.UUID, input SettlePeriodInput) (domain.Settlement, error) {
	summary, err := s.GetSummary(ctx, userID, SummaryFilter{
		PeriodID:  input.PeriodID,
		Month:     input.Month,
		StartDate: input.StartDate,
		EndDate:   input.EndDate,
	})
	if err != nil {
		return domain.Settlement{}, err
	}
	if summary.Settlement != nil {
		return domain.Settlement{}, domain.ErrPeriodAlreadySettled
	}

	amount := summary.Totals.AccruedTotalPay
	if input.SettledAmount != nil {
		amount = *input.SettledAmount
	}
	if amount <= 0 {
		return domain.Settlement{}, domain.ErrInvalidSettleAmount
	}

	desc := strings.TrimSpace(input.Description)
	if desc == "" {
		if summary.Totals.TotalOvertimeMins > 0 {
			desc = fmt.Sprintf("Gaji %.1f hari kerja + lembur %d menit (%s s/d %s)",
				summary.Totals.WorkedDays, summary.Totals.TotalOvertimeMins, summary.PeriodStart, summary.PeriodEnd)
		} else {
			desc = fmt.Sprintf("Gaji %.1f hari kerja (%s s/d %s)",
				summary.Totals.WorkedDays, summary.PeriodStart, summary.PeriodEnd)
		}
	}

	return s.repo.SettlePeriodTx(ctx, infrastructure.SettlePeriodParams{
		UserID:           userID,
		BudgetPeriodID:   summary.PeriodID,
		CategoryID:       input.CategoryID,
		WorkedDaysTenths: summary.Totals.WorkedDaysTenths,
		TotalBasePay:     summary.Totals.AccruedBasePay,
		TotalOvertimePay: summary.Totals.AccruedOvertimePay,
		SettledAmount:    amount,
		Description:      desc,
		OccurredAt:       s.clock.Now(),
	})
}
