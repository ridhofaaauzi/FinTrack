package domain

import (
	"errors"
	"testing"
	"time"
)

func TestComputePlanTotals(t *testing.T) {
	// PRD 4.7.6 illustrative example
	totals := ComputePlanTotals(6_500_000, []AllocationDraft{
		{AllocationType: AllocationFixed, Name: "Kos & Listrik", Amount: 1_050_000, IsActive: true},
		{AllocationType: AllocationSavings, Name: "Dana Darurat", Amount: 1_500_000, IsActive: true},
		{AllocationType: AllocationOther, Name: "Orang Tua", Amount: 250_000, IsActive: true},
		{AllocationType: AllocationOther, Name: "Inactive item", Amount: 999_999, IsActive: false},
	})

	if totals.FixedTotal != 1_050_000 {
		t.Fatalf("expected fixed 1050000, got %d", totals.FixedTotal)
	}
	if totals.SavingsTotal != 1_500_000 {
		t.Fatalf("expected savings 1500000, got %d", totals.SavingsTotal)
	}
	if totals.OtherTotal != 250_000 {
		t.Fatalf("expected other 250000, got %d", totals.OtherTotal)
	}
	if totals.VariableBudget != 3_700_000 {
		t.Fatalf("expected variable_budget 3700000, got %d", totals.VariableBudget)
	}
	if totals.AllocationsExceedIncome {
		t.Fatal("expected allocations_exceed_income to be false")
	}

	// Protected allocations exceed planned income -> variable_budget clamped to 0 + warning flag
	over := ComputePlanTotals(2_000_000, []AllocationDraft{
		{AllocationType: AllocationFixed, Name: "Rent", Amount: 1_500_000, IsActive: true},
		{AllocationType: AllocationSavings, Name: "Savings", Amount: 1_000_000, IsActive: true},
	})
	if over.VariableBudget != 0 || !over.AllocationsExceedIncome {
		t.Fatalf("expected variable=0 & exceeds=true, got variable=%d exceeds=%v", over.VariableBudget, over.AllocationsExceedIncome)
	}
}

func TestCalculateBudgetMetrics_CriticalCases(t *testing.T) {
	// Case 1 (SDD 15.4): Variable budget 3,700,000; 30 days remain; 0 spending -> 123,333 (floor)
	m1, err := CalculateBudgetMetrics(CalculationInput{
		VariableBudget:      3_700_000,
		ActualVariableSpend: 0,
		RemainingDays:       30,
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if m1.DailySafeLimit != 123_333 {
		t.Fatalf("expected daily_safe_limit 123333, got %d", m1.DailySafeLimit)
	}

	// Case 2 (SDD 15.4): Remaining 2,400,000; 20 days remain -> 120,000
	m2, err := CalculateBudgetMetrics(CalculationInput{
		VariableBudget:      3_700_000,
		ActualVariableSpend: 1_300_000,
		TodayExpenseTotal:   96_000, // 80% of 120,000 -> warning
		RemainingDays:       20,
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if m2.RemainingVariableBudget != 2_400_000 || m2.DailySafeLimit != 120_000 {
		t.Fatalf("expected remaining=2400000 limit=120000, got remaining=%d limit=%d", m2.RemainingVariableBudget, m2.DailySafeLimit)
	}
	if m2.TodaySpendingStatus != SpendingStatusWarning {
		t.Fatalf("expected warning at 80%%, got %s", m2.TodaySpendingStatus)
	}

	// Case 3 (SDD 15.4): Remaining budget negative -> daily_safe_limit = 0, is_over_budget = true, status = exceeded
	m3, err := CalculateBudgetMetrics(CalculationInput{
		VariableBudget:      1_000_000,
		ActualVariableSpend: 1_250_000,
		TodayExpenseTotal:   50_000,
		RemainingDays:       10,
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if m3.DailySafeLimit != 0 || !m3.IsOverBudget || m3.RemainingVariableBudget != -250_000 || m3.TodaySpendingStatus != SpendingStatusExceeded {
		t.Fatalf("unexpected over-budget metrics: %+v", m3)
	}

	// Case 4: RemainingDays <= 0 returns domain error instead of dividing by zero
	if _, err := CalculateBudgetMetrics(CalculationInput{VariableBudget: 1_000_000, RemainingDays: 0}); !errors.Is(err, ErrInvalidRemainingDays) {
		t.Fatalf("expected ErrInvalidRemainingDays, got %v", err)
	}
}

func TestResolvePeriodBounds_EdgeCases(t *testing.T) {
	day25 := int16(25)
	day31 := int16(31)

	// Today IS payday (Nov 25) -> new period starts today [2026-11-25, 2026-12-25)
	b1, err := ResolvePeriodBounds(time.Date(2026, 11, 25, 0, 0, 0, 0, time.UTC), &day25, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if b1.Start.Format("2006-01-02") != "2026-11-25" || b1.End.Format("2006-01-02") != "2026-12-25" {
		t.Fatalf("expected 2026-11-25..2026-12-25, got %s..%s", b1.Start.Format("2006-01-02"), b1.End.Format("2006-01-02"))
	}

	// Day before payday (Nov 24) -> period is [2026-10-25, 2026-11-25), remaining_days = 1
	b2, err := ResolvePeriodBounds(time.Date(2026, 11, 24, 0, 0, 0, 0, time.UTC), &day25, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if b2.Start.Format("2006-01-02") != "2026-10-25" || b2.End.Format("2006-01-02") != "2026-11-25" {
		t.Fatalf("expected 2026-10-25..2026-11-25, got %s..%s", b2.Start.Format("2006-01-02"), b2.End.Format("2006-01-02"))
	}
	rem, err := RemainingDays(time.Date(2026, 11, 24, 0, 0, 0, 0, time.UTC), b2.End)
	if err != nil || rem != 1 {
		t.Fatalf("expected remaining_days=1, got %d err=%v", rem, err)
	}

	// Payday day 31 (end-of-month) on Dec 31 -> stays in December [2026-12-01, 2027-01-01)
	bDec31, err := ResolvePeriodBounds(time.Date(2026, 12, 31, 0, 0, 0, 0, time.UTC), &day31, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if bDec31.Start.Format("2006-01-02") != "2026-12-01" || bDec31.End.Format("2006-01-02") != "2027-01-01" {
		t.Fatalf("expected 2026-12-01..2027-01-01, got %s..%s", bDec31.Start.Format("2006-01-02"), bDec31.End.Format("2006-01-02"))
	}

	// Payday day 31 in non-leap February 2026 -> full calendar month [2026-02-01, 2026-03-01)
	b3, err := ResolvePeriodBounds(time.Date(2026, 2, 10, 0, 0, 0, 0, time.UTC), &day31, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if b3.Start.Format("2006-01-02") != "2026-02-01" || b3.End.Format("2006-01-02") != "2026-03-01" {
		t.Fatalf("expected 2026-02-01..2026-03-01, got %s..%s", b3.Start.Format("2006-01-02"), b3.End.Format("2006-01-02"))
	}

	// Payday day 31 in leap February 2024 -> full calendar month [2024-02-01, 2024-03-01)
	b4, err := ResolvePeriodBounds(time.Date(2024, 2, 10, 0, 0, 0, 0, time.UTC), &day31, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if b4.Start.Format("2006-01-02") != "2024-02-01" || b4.End.Format("2006-01-02") != "2024-03-01" {
		t.Fatalf("expected 2024-02-01..2024-03-01, got %s..%s", b4.Start.Format("2006-01-02"), b4.End.Format("2006-01-02"))
	}
}
