package domain

import (
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	PeriodStatusUpcoming = "upcoming"
	PeriodStatusActive   = "active"
	PeriodStatusClosed   = "closed"

	BasisPlannedIncome = "planned_income"
	BasisActualFunds   = "actual_funds"

	AllocationFixed   = "fixed"
	AllocationSavings = "savings"
	AllocationOther   = "other"

	SpendingStatusSafe     = "safe"
	SpendingStatusWarning  = "warning"
	SpendingStatusExceeded = "exceeded"

	DefaultWarningThresholdPercent = 80
)

var (
	ErrPaydayNotConfigured   = errors.New("payday settings must be configured in financial profile before generating a budget period")
	ErrInvalidPaydayDay      = errors.New("payday_day must be between 1 and 31")
	ErrInvalidPeriodBounds   = errors.New("period_end must be after period_start")
	ErrInvalidRemainingDays  = errors.New("remaining_days must be greater than zero")
	ErrPeriodNotFound        = errors.New("budget period not found")
	ErrPeriodClosed          = errors.New("cannot modify budget plan of a closed period")
	ErrPlanNotFound          = errors.New("budget plan not found for this period")
	ErrInvalidAmount         = errors.New("amount must be zero or greater")
	ErrInvalidBasis          = errors.New("calculation_basis must be 'planned_income' or 'actual_funds'")
	ErrInvalidAllocationType = errors.New("allocation_type must be 'fixed', 'savings', or 'other'")
	ErrInvalidAllocationName = errors.New("allocation name must be between 1 and 120 characters")
)

type BudgetPeriod struct {
	ID          uuid.UUID `json:"id"`
	UserID      uuid.UUID `json:"user_id"`
	PeriodStart string    `json:"start_date"`   // Inclusive YYYY-MM-DD
	PeriodEnd   string    `json:"end_date"`     // Inclusive display final day (exclusive - 1 day)
	NextPayday  string    `json:"next_payday"`  // Exclusive end date YYYY-MM-DD
	Status      string    `json:"status"`
	CreatedAt   time.Time `json:"created_at"`
}

type BudgetAllocation struct {
	ID             uuid.UUID `json:"id"`
	BudgetPlanID   uuid.UUID `json:"budget_plan_id"`
	AllocationType string    `json:"allocation_type"`
	Name           string    `json:"name"`
	Amount         int64     `json:"amount"`
	IsActive       bool      `json:"is_active"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type BudgetPlan struct {
	ID                     uuid.UUID          `json:"id"`
	BudgetPeriodID         uuid.UUID          `json:"budget_period_id"`
	PlannedIncome          int64              `json:"planned_income"`
	FixedAllocationsTotal  int64              `json:"fixed_allocations_total"`
	SavingsAllocation      int64              `json:"savings_allocation"`
	OtherAllocationsTotal  int64              `json:"other_allocations_total"`
	VariableBudget         int64              `json:"variable_budget"`
	AllocationsExceedIncome bool              `json:"allocations_exceed_income"`
	CalculationBasis       string             `json:"calculation_basis"`
	ConfirmedAt            *time.Time         `json:"confirmed_at,omitempty"`
	Allocations            []BudgetAllocation `json:"allocations"`
	CreatedAt              time.Time          `json:"created_at"`
	UpdatedAt              time.Time          `json:"updated_at"`
}

type CalculationMetrics struct {
	RemainingDays           int    `json:"remaining_days"`
	ActualIncome            int64  `json:"actual_income"`
	TotalExpenses           int64  `json:"total_expenses"`
	ActualVariableSpend     int64  `json:"actual_variable_spend"`
	RemainingVariableBudget int64  `json:"remaining_variable_budget"`
	DailySafeLimit          int64  `json:"daily_safe_limit"`
	IsOverBudget            bool   `json:"is_over_budget"`
	TodayExpenseTotal       int64  `json:"today_expense_total"`
	TodaySpendingStatus     string `json:"today_spending_status"`
	WarningThresholdPercent int    `json:"warning_threshold_percent"`
}

type PeriodDetail struct {
	Period   BudgetPeriod       `json:"period"`
	Plan     *BudgetPlan        `json:"plan"`
	Metrics  CalculationMetrics `json:"metrics"`
	Currency string             `json:"currency"`
	Timezone string             `json:"timezone"`
}

// PeriodRef is a lightweight reference to a budget period (dates + locale only).
// It deliberately excludes the plan and transaction aggregates, so callers that only need the
// date range (e.g. reports) do not pay for those queries.
type PeriodRef struct {
	PeriodStart string // Inclusive YYYY-MM-DD
	PeriodEnd   string // Inclusive display final day
	NextPayday  string // Exclusive end date YYYY-MM-DD
	Timezone    string
	Currency    string
}

type AllocationDraft struct {
	AllocationType string
	Name           string
	Amount         int64
	IsActive       bool
}

func ValidateBasis(raw string) (string, error) {
	b := strings.ToLower(strings.TrimSpace(raw))
	if b == "" {
		return BasisPlannedIncome, nil
	}
	if b != BasisPlannedIncome && b != BasisActualFunds {
		return "", ErrInvalidBasis
	}
	return b, nil
}

func ValidateAllocationDraft(d AllocationDraft) (AllocationDraft, error) {
	t := strings.ToLower(strings.TrimSpace(d.AllocationType))
	if t != AllocationFixed && t != AllocationSavings && t != AllocationOther {
		return AllocationDraft{}, ErrInvalidAllocationType
	}
	name := strings.TrimSpace(d.Name)
	if len(name) < 1 || len(name) > 120 {
		return AllocationDraft{}, ErrInvalidAllocationName
	}
	if d.Amount < 0 {
		return AllocationDraft{}, ErrInvalidAmount
	}
	return AllocationDraft{
		AllocationType: t,
		Name:           name,
		Amount:         d.Amount,
		IsActive:       d.IsActive,
	}, nil
}
