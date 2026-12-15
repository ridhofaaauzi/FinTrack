package domain_test

import (
	"errors"
	"testing"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/budget/domain"
)

func TestValidateCategoryBudgetDrafts(t *testing.T) {
	catA := uuid.New()
	catB := uuid.New()

	// Valid with default threshold (0 -> 80)
	got, err := domain.ValidateCategoryBudgetDrafts([]domain.CategoryBudgetDraft{
		{CategoryID: catA, LimitAmount: 1_500_000, WarningThresholdPercent: 0},
		{CategoryID: catB, LimitAmount: 500_000, WarningThresholdPercent: 75},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(got) != 2 || got[0].WarningThresholdPercent != 80 || got[1].WarningThresholdPercent != 75 {
		t.Fatalf("unexpected validated drafts: %+v", got)
	}

	// Duplicate category
	_, err = domain.ValidateCategoryBudgetDrafts([]domain.CategoryBudgetDraft{
		{CategoryID: catA, LimitAmount: 100_000},
		{CategoryID: catA, LimitAmount: 200_000},
	})
	if !errors.Is(err, domain.ErrDuplicateCategoryBudget) {
		t.Errorf("expected ErrDuplicateCategoryBudget, got %v", err)
	}

	// Non-positive limit
	_, err = domain.ValidateCategoryBudgetDrafts([]domain.CategoryBudgetDraft{
		{CategoryID: catA, LimitAmount: 0},
	})
	if !errors.Is(err, domain.ErrInvalidCategoryBudgetLimit) {
		t.Errorf("expected ErrInvalidCategoryBudgetLimit, got %v", err)
	}

	// Threshold out of range
	_, err = domain.ValidateCategoryBudgetDrafts([]domain.CategoryBudgetDraft{
		{CategoryID: catA, LimitAmount: 100_000, WarningThresholdPercent: 101},
	})
	if !errors.Is(err, domain.ErrInvalidWarningThreshold) {
		t.Errorf("expected ErrInvalidWarningThreshold, got %v", err)
	}
}

func TestComputeCategoryBudgetStatus(t *testing.T) {
	cases := []struct {
		name      string
		actual    int64
		limit     int64
		threshold int
		wantRem   int64
		wantPct   int
		wantStat  string
	}{
		{"zero spend", 0, 1_000_000, 80, 1_000_000, 0, domain.SpendingStatusSafe},
		{"below threshold", 790_000, 1_000_000, 80, 210_000, 79, domain.SpendingStatusSafe},
		{"at threshold", 800_000, 1_000_000, 80, 200_000, 80, domain.SpendingStatusWarning},
		{"at 100%", 1_000_000, 1_000_000, 80, 0, 100, domain.SpendingStatusWarning},
		{"exceeded", 1_250_000, 1_000_000, 80, -250_000, 125, domain.SpendingStatusExceeded},
	}

	for _, tc := range cases {
		rem, pct, stat := domain.ComputeCategoryBudgetStatus(tc.actual, tc.limit, tc.threshold)
		if rem != tc.wantRem || pct != tc.wantPct || stat != tc.wantStat {
			t.Errorf("%s: got (%d, %d, %q), want (%d, %d, %q)", tc.name, rem, pct, stat, tc.wantRem, tc.wantPct, tc.wantStat)
		}
	}
}
