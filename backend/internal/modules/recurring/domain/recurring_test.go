package domain_test

import (
	"errors"
	"testing"
	"time"

	"fintrack/backend/internal/modules/recurring/domain"
)

func TestComputeNextRunDate_Month31ClampingAndFrequencies(t *testing.T) {
	day31 := int16(31)

	// Non-leap year: Jan 31 -> Feb 28 -> Mar 31
	jan31 := time.Date(2026, time.January, 31, 0, 0, 0, 0, time.UTC)
	feb := domain.ComputeNextRunDate(jan31, domain.FreqMonthly, &day31)
	if feb.Format("2006-01-02") != "2026-02-28" {
		t.Fatalf("Jan 31 2026 -> want 2026-02-28, got %s", feb.Format("2006-01-02"))
	}
	mar := domain.ComputeNextRunDate(feb, domain.FreqMonthly, &day31)
	if mar.Format("2006-01-02") != "2026-03-31" {
		t.Fatalf("Feb 28 2026 (dayOfMonth=31) -> want 2026-03-31, got %s", mar.Format("2006-01-02"))
	}

	// Leap year: Jan 31 2028 -> Feb 29 2028
	jan31Leap := time.Date(2028, time.January, 31, 0, 0, 0, 0, time.UTC)
	febLeap := domain.ComputeNextRunDate(jan31Leap, domain.FreqMonthly, &day31)
	if febLeap.Format("2006-01-02") != "2028-02-29" {
		t.Fatalf("Jan 31 2028 -> want 2028-02-29, got %s", febLeap.Format("2006-01-02"))
	}

	// Year rollover: Dec 31 -> Jan 31 next year
	dec31 := time.Date(2026, time.December, 31, 0, 0, 0, 0, time.UTC)
	nextJan := domain.ComputeNextRunDate(dec31, domain.FreqMonthly, &day31)
	if nextJan.Format("2006-01-02") != "2027-01-31" {
		t.Fatalf("Dec 31 2026 -> want 2027-01-31, got %s", nextJan.Format("2006-01-02"))
	}

	// Weekly & Biweekly
	base := time.Date(2026, time.December, 15, 0, 0, 0, 0, time.UTC)
	if w := domain.ComputeNextRunDate(base, domain.FreqWeekly, nil); w.Format("2006-01-02") != "2026-12-22" {
		t.Fatalf("weekly: got %s", w.Format("2006-01-02"))
	}
	if bw := domain.ComputeNextRunDate(base, domain.FreqBiweekly, nil); bw.Format("2006-01-02") != "2026-12-29" {
		t.Fatalf("biweekly: got %s", bw.Format("2006-01-02"))
	}
}

func TestRecurringValidators(t *testing.T) {
	if _, err := domain.ValidateTransactionType("transfer"); !errors.Is(err, domain.ErrInvalidTransactionType) {
		t.Errorf("expected ErrInvalidTransactionType, got %v", err)
	}
	if err := domain.ValidateAmount(0); !errors.Is(err, domain.ErrInvalidAmount) {
		t.Errorf("expected ErrInvalidAmount, got %v", err)
	}
	if _, err := domain.ValidateFrequency("yearly"); !errors.Is(err, domain.ErrInvalidFrequency) {
		t.Errorf("expected ErrInvalidFrequency, got %v", err)
	}
	qris := "QRIS"
	if pm, err := domain.ValidatePaymentMethod(&qris); err != nil || pm == nil || *pm != "qris" {
		t.Errorf("expected qris payment method, got (%v, %v)", pm, err)
	}
	badDay := int16(32)
	if err := domain.ValidateDayOfMonth(&badDay); !errors.Is(err, domain.ErrInvalidDayOfMonth) {
		t.Errorf("expected ErrInvalidDayOfMonth, got %v", err)
	}
}
