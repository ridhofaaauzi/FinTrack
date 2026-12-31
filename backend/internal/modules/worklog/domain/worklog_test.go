package domain

import (
	"testing"
	"time"
)

func TestComputeBasePay(t *testing.T) {
	tests := []struct {
		name      string
		status    string
		rate      int64
		want      int64
		expectErr bool
	}{
		{"full day", StatusFull, 220_000, 220_000, false},
		{"half day", StatusHalf, 220_000, 110_000, false},
		{"absent", StatusAbsent, 220_000, 0, false},
		{"invalid status", "sick", 220_000, 0, true},
		{"negative rate", StatusFull, -1, 0, true},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := ComputeBasePay(tc.status, tc.rate)
			if tc.expectErr {
				if err == nil {
					t.Fatalf("expected error, got nil")
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got != tc.want {
				t.Fatalf("ComputeBasePay(%s, %d) = %d, want %d", tc.status, tc.rate, got, tc.want)
			}
		})
	}
}

func TestComputeOvertimePay(t *testing.T) {
	// 90 minutes at 30,000/hr = 45,000
	got, err := ComputeOvertimePay(90, 30_000, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got != 45_000 {
		t.Fatalf("got %d, want 45000", got)
	}

	// Manual override takes precedence
	manual := int64(75_000)
	got, err = ComputeOvertimePay(60, 30_000, &manual)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got != 75_000 {
		t.Fatalf("got %d, want 75000", got)
	}

	// Invalid minutes rejected
	if _, err := ComputeOvertimePay(1000, 30_000, nil); err == nil {
		t.Fatalf("expected error for minutes > 960")
	}
}

func TestComputeSummary(t *testing.T) {
	logs := []WorkLog{
		{AttendanceStatus: StatusFull, BasePayAmount: 220_000, OvertimeMinutes: 120, OvertimeAmount: 70_000},
		{AttendanceStatus: StatusFull, BasePayAmount: 220_000, OvertimeMinutes: 0, OvertimeAmount: 0},
		{AttendanceStatus: StatusHalf, BasePayAmount: 110_000, OvertimeMinutes: 60, OvertimeAmount: 35_000},
		{AttendanceStatus: StatusAbsent, BasePayAmount: 0, OvertimeMinutes: 0, OvertimeAmount: 0},
	}

	summary := ComputeSummary(logs, 220_000, 22)
	if summary.WorkedDaysTenths != 25 || summary.WorkedDays != 2.5 {
		t.Fatalf("WorkedDays = %v (%d tenths), want 2.5 (25)", summary.WorkedDays, summary.WorkedDaysTenths)
	}
	if summary.AccruedBasePay != 550_000 {
		t.Fatalf("AccruedBasePay = %d, want 550000", summary.AccruedBasePay)
	}
	if summary.AccruedOvertimePay != 105_000 {
		t.Fatalf("AccruedOvertimePay = %d, want 105000", summary.AccruedOvertimePay)
	}
	if summary.AccruedTotalPay != 655_000 {
		t.Fatalf("AccruedTotalPay = %d, want 655000", summary.AccruedTotalPay)
	}
	// Remaining 19.5 days * 220,000 = 4,290,000 -> projected = 4,945,000
	wantProjected := int64(655_000 + 4_290_000)
	if summary.ProjectedTotalPay != wantProjected {
		t.Fatalf("ProjectedTotalPay = %d, want %d", summary.ProjectedTotalPay, wantProjected)
	}
}

func TestResolveTargetWorkDays(t *testing.T) {
	// Jan 2027: 31 days -> 21 Mon-Fri, 26 Mon-Sat
	janStart := time.Date(2027, time.January, 1, 0, 0, 0, 0, time.UTC)
	janEnd := time.Date(2027, time.February, 1, 0, 0, 0, 0, time.UTC)
	if got := ResolveTargetWorkDays(janStart, janEnd, "mon_fri", 22); got != 21 {
		t.Errorf("Jan 2027 mon_fri = %d, want 21", got)
	}
	if got := ResolveTargetWorkDays(janStart, janEnd, "mon_sat", 22); got != 26 {
		t.Errorf("Jan 2027 mon_sat = %d, want 26", got)
	}

	// Feb 2027: 28 days -> 20 Mon-Fri, 24 Mon-Sat
	febStart := time.Date(2027, time.February, 1, 0, 0, 0, 0, time.UTC)
	febEnd := time.Date(2027, time.March, 1, 0, 0, 0, 0, time.UTC)
	if got := ResolveTargetWorkDays(febStart, febEnd, "mon_fri", 22); got != 20 {
		t.Errorf("Feb 2027 mon_fri = %d, want 20", got)
	}
	if got := ResolveTargetWorkDays(febStart, febEnd, "mon_sat", 22); got != 24 {
		t.Errorf("Feb 2027 mon_sat = %d, want 24", got)
	}

	// Manual mode returns stored manualTarget
	if got := ResolveTargetWorkDays(febStart, febEnd, "manual", 18); got != 18 {
		t.Errorf("manual = %d, want 18", got)
	}

	// Holiday on a scheduled workday (Fri 2027-01-01) reduces Jan 2027 Mon-Fri target from 21 -> 20
	// Holiday on Sunday (2027-01-03) does NOT double-subtract on Mon-Fri
	logs := []WorkLog{
		{WorkDate: "2027-01-01", AttendanceStatus: StatusHoliday},
		{WorkDate: "2027-01-03", AttendanceStatus: StatusHoliday},
	}
	if got := ResolveEffectiveTargetWorkDays(janStart, janEnd, "mon_fri", 22, logs); got != 20 {
		t.Errorf("Jan 2027 mon_fri with Fri+Sun holiday = %d, want 20", got)
	}

	if base, err := ComputeBasePay(StatusHoliday, 220_000); err != nil || base != 0 {
		t.Errorf("ComputeBasePay(holiday) = %d, err=%v; want 0, nil", base, err)
	}
}
