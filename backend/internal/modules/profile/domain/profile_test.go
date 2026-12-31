package domain

import (
	"errors"
	"testing"
	"time"
)

func TestValidateCurrency(t *testing.T) {
	if code, err := ValidateCurrency("idr"); err != nil || code != "IDR" {
		t.Fatalf("expected IDR, got %q err=%v", code, err)
	}
	if _, err := ValidateCurrency("USD"); !errors.Is(err, ErrInvalidCurrency) {
		t.Fatalf("expected ErrInvalidCurrency, got %v", err)
	}
}

func TestValidateTimezone(t *testing.T) {
	if tz, err := ValidateTimezone("Asia/Jakarta"); err != nil || tz != "Asia/Jakarta" {
		t.Fatalf("expected Asia/Jakarta, got %q err=%v", tz, err)
	}
	if _, err := ValidateTimezone("Invalid/Timezone"); !errors.Is(err, ErrInvalidTimezone) {
		t.Fatalf("expected ErrInvalidTimezone, got %v", err)
	}
}

func TestValidatePayday(t *testing.T) {
	day25 := int16(25)
	if _, err := ValidatePayday(&day25, nil); err != nil {
		t.Fatalf("expected valid payday day 25, got %v", err)
	}

	day32 := int16(32)
	if _, err := ValidatePayday(&day32, nil); !errors.Is(err, ErrInvalidPaydayDay) {
		t.Fatalf("expected ErrInvalidPaydayDay, got %v", err)
	}

	if _, err := ValidatePayday(nil, nil); !errors.Is(err, ErrPaydayRequired) {
		t.Fatalf("expected ErrPaydayRequired, got %v", err)
	}

	validOverride := "2026-12-25"
	if parsed, err := ValidatePayday(nil, &validOverride); err != nil || parsed == nil {
		t.Fatalf("expected valid override date, got parsed=%v err=%v", parsed, err)
	}

	badOverride := "25-12-2026"
	if _, err := ValidatePayday(nil, &badOverride); !errors.Is(err, ErrInvalidPaydayOverride) {
		t.Fatalf("expected ErrInvalidPaydayOverride, got %v", err)
	}
}

func TestValidateOpeningBalance(t *testing.T) {
	if err := ValidateOpeningBalance(0); err != nil {
		t.Fatalf("expected 0 to be valid, got %v", err)
	}
	if err := ValidateOpeningBalance(-1); !errors.Is(err, ErrNegativeBalance) {
		t.Fatalf("expected ErrNegativeBalance, got %v", err)
	}
}

func TestValidateWorkDaysScheduleAndCount(t *testing.T) {
	if s, err := ValidateWorkDaysSchedule(""); err != nil || s != WorkScheduleMonFri {
		t.Fatalf("empty schedule -> got %q err=%v, want %q", s, err, WorkScheduleMonFri)
	}
	if s, err := ValidateWorkDaysSchedule("mon_sat"); err != nil || s != WorkScheduleMonSat {
		t.Fatalf("mon_sat -> got %q err=%v", s, err)
	}
	if s, err := ValidateWorkDaysSchedule("manual"); err != nil || s != WorkScheduleManual {
		t.Fatalf("manual -> got %q err=%v", s, err)
	}
	if _, err := ValidateWorkDaysSchedule("weekend"); !errors.Is(err, ErrInvalidWorkDaysSchedule) {
		t.Fatalf("expected ErrInvalidWorkDaysSchedule, got %v", err)
	}

	// Jan 2027: 21 Mon-Fri, 26 Mon-Sat; Feb 2027: 20 Mon-Fri, 24 Mon-Sat; Mar 2027: 23 Mon-Fri
	if got := CountWorkingDaysInMonth(2027, time.January, WorkScheduleMonFri); got != 21 {
		t.Errorf("Jan 2027 Mon-Fri = %d, want 21", got)
	}
	if got := CountWorkingDaysInMonth(2027, time.February, WorkScheduleMonFri); got != 20 {
		t.Errorf("Feb 2027 Mon-Fri = %d, want 20", got)
	}
	if got := CountWorkingDaysInMonth(2027, time.March, WorkScheduleMonFri); got != 23 {
		t.Errorf("Mar 2027 Mon-Fri = %d, want 23", got)
	}
	if got := CountWorkingDaysInMonth(2027, time.February, WorkScheduleMonSat); got != 24 {
		t.Errorf("Feb 2027 Mon-Sat = %d, want 24", got)
	}
}
