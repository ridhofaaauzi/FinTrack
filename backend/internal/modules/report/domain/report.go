package domain

import (
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	ReportModePaydayPeriod  = "payday_period"
	ReportModeCalendarMonth = "calendar_month"
	ReportModeCustom        = "custom"

	GranularityDaily   = "daily"
	GranularityWeekly  = "weekly"
	GranularityMonthly = "monthly"
)

var (
	ErrInvalidReportMode  = errors.New("mode must be 'payday_period', 'calendar_month', or 'custom'")
	ErrInvalidGranularity = errors.New("granularity must be 'daily', 'weekly', or 'monthly'")
	ErrInvalidMonth       = errors.New("month must be in YYYY-MM format")
	ErrInvalidDateRange   = errors.New("invalid date range: 'from' and 'to' (YYYY-MM-DD) are required and 'to' must be on or after 'from'")
)

type DashboardPeriod struct {
	ID            uuid.UUID `json:"id"`
	StartDate     string    `json:"start_date"`
	EndDate       string    `json:"end_date"`
	NextPayday    string    `json:"next_payday"`
	RemainingDays int       `json:"remaining_days"`
	Status        string    `json:"status"`
}

type CashPosition struct {
	OpeningBalance     int64 `json:"opening_balance"`
	CumulativeIncome   int64 `json:"cumulative_income"`
	CumulativeExpenses int64 `json:"cumulative_expenses"`
	AvailableCash      int64 `json:"available_cash"`
}

type IncomeOverview struct {
	Planned int64 `json:"planned"`
	Actual  int64 `json:"actual"`
}

type AllocationsOverview struct {
	Fixed         int64 `json:"fixed"`
	Savings       int64 `json:"savings"`
	Other         int64 `json:"other"`
	ExceedsIncome bool  `json:"exceeds_income"`
}

type BudgetOverview struct {
	Variable            int64  `json:"variable"`
	ActualVariableSpend int64  `json:"actual_variable_spend"`
	RemainingVariable   int64  `json:"remaining_variable"`
	DailySafeLimit      int64  `json:"daily_safe_limit"`
	IsOverBudget        bool   `json:"is_over_budget"`
	CalculationBasis    string `json:"calculation_basis"`
}

type TodayOverview struct {
	ExpenseTotal            int64  `json:"expense_total"`
	Status                  string `json:"status"`
	WarningThresholdPercent int    `json:"warning_threshold_percent"`
}

type CategoryBreakdownItem struct {
	CategoryID       *uuid.UUID `json:"category_id,omitempty"`
	CategoryName     string     `json:"category_name"`
	TotalAmount      int64      `json:"total_amount"`
	TransactionCount int64      `json:"transaction_count"`
}

type RecentTransaction struct {
	ID              uuid.UUID  `json:"id"`
	CategoryID      *uuid.UUID `json:"category_id,omitempty"`
	CategoryName    *string    `json:"category_name,omitempty"`
	TransactionType string     `json:"transaction_type"`
	Amount          int64      `json:"amount"`
	AdminFee        int64      `json:"admin_fee"`
	Description     *string    `json:"description,omitempty"`
	PaymentMethod   *string    `json:"payment_method,omitempty"`
	OccurredAt      time.Time  `json:"occurred_at"`
}

type DashboardMetadata struct {
	Currency     string    `json:"currency"`
	Timezone     string    `json:"timezone"`
	CalculatedAt time.Time `json:"calculated_at"`
}

type DashboardResponse struct {
	Period             DashboardPeriod         `json:"period"`
	CashPosition       CashPosition            `json:"cash_position"`
	Income             IncomeOverview          `json:"income"`
	Allocations        AllocationsOverview     `json:"allocations"`
	Budget             BudgetOverview          `json:"budget"`
	Today              TodayOverview           `json:"today"`
	CategoryBreakdown  []CategoryBreakdownItem `json:"category_breakdown"`
	RecentTransactions []RecentTransaction     `json:"recent_transactions"`
	Currency           string                  `json:"currency"`
	Metadata           DashboardMetadata       `json:"metadata"`
}

type SummaryReport struct {
	ReportMode       string                  `json:"report_mode"`
	StartDate        string                  `json:"start_date"`
	EndDate          string                  `json:"end_date"`
	TotalIncome      int64                   `json:"total_income"`
	TotalExpenses    int64                   `json:"total_expenses"`
	VariableExpenses int64                   `json:"variable_expenses"`
	NetCashFlow      int64                   `json:"net_cash_flow"`
	TransactionCount int64                   `json:"transaction_count"`
	IncomeBySource   []CategoryBreakdownItem `json:"income_by_source"`
	Currency         string                  `json:"currency"`
	Timezone         string                  `json:"timezone"`
}

type CategoryReport struct {
	ReportMode string                  `json:"report_mode"`
	StartDate  string                  `json:"start_date"`
	EndDate    string                  `json:"end_date"`
	Total      int64                   `json:"total"`
	Categories []CategoryBreakdownItem `json:"categories"`
	Currency   string                  `json:"currency"`
	Timezone   string                  `json:"timezone"`
}

type TrendPoint struct {
	BucketDate    string `json:"date"`
	TotalIncome   int64  `json:"total_income"`
	TotalExpenses int64  `json:"total_expenses"`
	NetCashFlow   int64  `json:"net_cash_flow"`
}

type TrendsReport struct {
	Granularity string       `json:"granularity"`
	StartDate   string       `json:"start_date"`
	EndDate     string       `json:"end_date"`
	Points      []TrendPoint `json:"points"`
	Currency    string       `json:"currency"`
	Timezone    string       `json:"timezone"`
}

// ReportsOverview bundles the three report views so the reports page needs one request.
type ReportsOverview struct {
	Summary            SummaryReport  `json:"summary"`
	ExpensesByCategory CategoryReport `json:"expenses_by_category"`
	Trends             TrendsReport   `json:"trends"`
}

func ValidateReportMode(raw string) (string, error) {
	m := strings.ToLower(strings.TrimSpace(raw))
	if m == "" {
		return ReportModePaydayPeriod, nil
	}
	switch m {
	case ReportModePaydayPeriod, ReportModeCalendarMonth, ReportModeCustom:
		return m, nil
	default:
		return "", ErrInvalidReportMode
	}
}

func ValidateGranularity(raw string) (string, error) {
	g := strings.ToLower(strings.TrimSpace(raw))
	if g == "" {
		return GranularityDaily, nil
	}
	switch g {
	case GranularityDaily, GranularityWeekly, GranularityMonthly:
		return g, nil
	default:
		return "", ErrInvalidGranularity
	}
}
