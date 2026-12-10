package domain

// PlanTotals holds reconciled totals derived from planned income and allocations.
type PlanTotals struct {
	FixedTotal              int64
	SavingsTotal            int64
	OtherTotal              int64
	VariableBudget          int64
	AllocationsExceedIncome bool
}

// ComputePlanTotals reconciles allocation totals and calculates variable_budget
// using exact integer IDR arithmetic.
func ComputePlanTotals(plannedIncome int64, allocations []AllocationDraft) PlanTotals {
	var fixedTotal, savingsTotal, otherTotal int64
	for _, a := range allocations {
		if !a.IsActive {
			continue
		}
		switch a.AllocationType {
		case AllocationFixed:
			fixedTotal += a.Amount
		case AllocationSavings:
			savingsTotal += a.Amount
		case AllocationOther:
			otherTotal += a.Amount
		}
	}

	protected := fixedTotal + savingsTotal + otherTotal
	exceeds := protected > plannedIncome
	variable := plannedIncome - protected
	if variable < 0 {
		variable = 0
	}

	return PlanTotals{
		FixedTotal:              fixedTotal,
		SavingsTotal:            savingsTotal,
		OtherTotal:              otherTotal,
		VariableBudget:          variable,
		AllocationsExceedIncome: exceeds,
	}
}

type CalculationInput struct {
	VariableBudget          int64
	ActualIncome            int64
	TotalExpenses           int64
	ActualVariableSpend     int64
	TodayExpenseTotal       int64
	RemainingDays           int
	WarningThresholdPercent int
}

// CalculateBudgetMetrics executes the authoritative server-side budget formulas:
//   remaining_variable_budget = variable_budget - actual_variable_spend
//   daily_safe_limit          = max(0, remaining_variable_budget) / remaining_days (integer division, floor)
func CalculateBudgetMetrics(in CalculationInput) (CalculationMetrics, error) {
	if in.RemainingDays <= 0 {
		return CalculationMetrics{}, ErrInvalidRemainingDays
	}

	threshold := in.WarningThresholdPercent
	if threshold <= 0 || threshold > 100 {
		threshold = DefaultWarningThresholdPercent
	}

	remaining := in.VariableBudget - in.ActualVariableSpend
	isOverBudget := remaining < 0

	var dailySafeLimit int64
	if remaining > 0 {
		dailySafeLimit = remaining / int64(in.RemainingDays)
	}

	status := DetermineSpendingStatus(in.TodayExpenseTotal, dailySafeLimit, isOverBudget, threshold)

	return CalculationMetrics{
		RemainingDays:           in.RemainingDays,
		ActualIncome:            in.ActualIncome,
		TotalExpenses:           in.TotalExpenses,
		ActualVariableSpend:     in.ActualVariableSpend,
		RemainingVariableBudget: remaining,
		DailySafeLimit:          dailySafeLimit,
		IsOverBudget:            isOverBudget,
		TodayExpenseTotal:       in.TodayExpenseTotal,
		TodaySpendingStatus:     status,
		WarningThresholdPercent: threshold,
	}, nil
}

// DetermineSpendingStatus determines safe/warning/exceeded using exact integer arithmetic.
func DetermineSpendingStatus(todayExpense, dailySafeLimit int64, isOverBudget bool, warningThresholdPercent int) string {
	if isOverBudget || todayExpense > dailySafeLimit {
		return SpendingStatusExceeded
	}
	if dailySafeLimit > 0 && todayExpense*100 >= dailySafeLimit*int64(warningThresholdPercent) {
		return SpendingStatusWarning
	}
	return SpendingStatusSafe
}
