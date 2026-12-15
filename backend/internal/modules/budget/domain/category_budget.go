package domain

import (
	"errors"
	"time"

	"github.com/google/uuid"
)

var (
	ErrInvalidCategoryBudgetLimit = errors.New("limit_amount must be greater than zero")
	ErrInvalidWarningThreshold    = errors.New("warning_threshold_percent must be between 1 and 100")
	ErrDuplicateCategoryBudget    = errors.New("duplicate category_id in category budgets request")
	ErrInvalidExpenseCategory     = errors.New("category not found or not an active expense category")
)

type CategoryBudgetItem struct {
	ID                      uuid.UUID `json:"id"`
	BudgetPeriodID          uuid.UUID `json:"budget_period_id"`
	CategoryID              uuid.UUID `json:"category_id"`
	CategoryName            string    `json:"category_name"`
	LimitAmount             int64     `json:"limit_amount"`
	WarningThresholdPercent int       `json:"warning_threshold_percent"`
	ActualSpend             int64     `json:"actual_spend"`
	RemainingAmount         int64     `json:"remaining_amount"`
	UtilizationPercent      int       `json:"utilization_percent"`
	Status                  string    `json:"status"`
	CreatedAt               time.Time `json:"created_at"`
	UpdatedAt               time.Time `json:"updated_at"`
}

type CategoryBudgetsSummary struct {
	BudgetPeriodID        uuid.UUID            `json:"budget_period_id"`
	VariableBudget        int64                `json:"variable_budget"`
	TotalCategoryLimit    int64                `json:"total_category_limit"`
	ExceedsVariableBudget bool                 `json:"exceeds_variable_budget"`
	Items                 []CategoryBudgetItem `json:"items"`
	Currency              string               `json:"currency"`
}

type CategoryBudgetDraft struct {
	CategoryID              uuid.UUID
	LimitAmount             int64
	WarningThresholdPercent int
}

func ValidateCategoryBudgetDrafts(drafts []CategoryBudgetDraft) ([]CategoryBudgetDraft, error) {
	seen := make(map[uuid.UUID]struct{}, len(drafts))
	validated := make([]CategoryBudgetDraft, 0, len(drafts))

	for _, d := range drafts {
		if d.CategoryID == uuid.Nil {
			return nil, ErrInvalidExpenseCategory
		}
		if _, dup := seen[d.CategoryID]; dup {
			return nil, ErrDuplicateCategoryBudget
		}
		seen[d.CategoryID] = struct{}{}

		if d.LimitAmount <= 0 {
			return nil, ErrInvalidCategoryBudgetLimit
		}

		threshold := d.WarningThresholdPercent
		if threshold == 0 {
			threshold = DefaultWarningThresholdPercent
		}
		if threshold < 1 || threshold > 100 {
			return nil, ErrInvalidWarningThreshold
		}

		validated = append(validated, CategoryBudgetDraft{
			CategoryID:              d.CategoryID,
			LimitAmount:             d.LimitAmount,
			WarningThresholdPercent: threshold,
		})
	}

	return validated, nil
}

// ComputeCategoryBudgetStatus calculates remaining IDR, integer utilization %, and safe/warning/exceeded status.
func ComputeCategoryBudgetStatus(actualSpend, limitAmount int64, warningThresholdPercent int) (remaining int64, utilization int, status string) {
	remaining = limitAmount - actualSpend
	if limitAmount <= 0 {
		return remaining, 0, SpendingStatusSafe
	}
	if actualSpend > 0 {
		utilization = int((actualSpend * 100) / limitAmount)
	}
	if actualSpend > limitAmount {
		return remaining, utilization, SpendingStatusExceeded
	}
	if actualSpend*100 >= limitAmount*int64(warningThresholdPercent) {
		return remaining, utilization, SpendingStatusWarning
	}
	return remaining, utilization, SpendingStatusSafe
}
