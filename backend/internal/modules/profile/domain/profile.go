package domain

import (
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
)

var (
	ErrProfileNotFound       = errors.New("financial profile not found")
	ErrInvalidCurrency       = errors.New("currency code must be IDR for MVP")
	ErrInvalidTimezone       = errors.New("invalid IANA timezone")
	ErrInvalidPaydayDay      = errors.New("payday_day must be between 1 and 31")
	ErrInvalidPaydayOverride  = errors.New("next_payday_override must be a valid YYYY-MM-DD date")
	ErrPaydayRequired         = errors.New("at least one of payday_day or next_payday_override must be provided")
	ErrNegativeBalance        = errors.New("opening_balance must be zero or greater")
	ErrInvalidPayScheme       = errors.New("pay_scheme must be 'monthly' or 'daily'")
	ErrNegativeDailyRate       = errors.New("daily_rate must be zero or greater")
	ErrNegativeOvertimeRate    = errors.New("overtime_hourly_rate must be zero or greater")
	ErrInvalidTargetWorkDays   = errors.New("target_work_days must be between 1 and 31")
	ErrInvalidWorkDaysSchedule = errors.New("work_days_schedule must be 'mon_fri', 'mon_sat', or 'manual'")
)

const (
	PaySchemeMonthly = "monthly"
	PaySchemeDaily   = "daily"

	WorkScheduleMonFri = "mon_fri"
	WorkScheduleMonSat = "mon_sat"
	WorkScheduleManual = "manual"
)

type FinancialProfile struct {
	ID                 uuid.UUID `json:"id"`
	UserID             uuid.UUID `json:"user_id"`
	CurrencyCode       string    `json:"currency_code"`
	Timezone           string    `json:"timezone"`
	PaydayDay          *int16    `json:"payday_day"`
	NextPaydayOverride *string   `json:"next_payday_override"`
	OpeningBalance     int64     `json:"opening_balance"`
	PayScheme          string    `json:"pay_scheme"`
	DailyRate          int64     `json:"daily_rate"`
	OvertimeHourlyRate int64     `json:"overtime_hourly_rate"`
	TargetWorkDays     int16     `json:"target_work_days"`
	WorkDaysSchedule   string    `json:"work_days_schedule"`
	SetupCompletedAt   *string   `json:"setup_completed_at"`
	CreatedAt          time.Time `json:"created_at"`
	UpdatedAt          time.Time `json:"updated_at"`
}

func ValidateCurrency(raw string) (string, error) {
	code := strings.ToUpper(strings.TrimSpace(raw))
	if code == "" {
		return "IDR", nil
	}
	if code != "IDR" {
		return "", ErrInvalidCurrency
	}
	return code, nil
}

func ValidateTimezone(raw string) (string, error) {
	tz := strings.TrimSpace(raw)
	if tz == "" {
		return "Asia/Jakarta", nil
	}
	if _, err := time.LoadLocation(tz); err != nil {
		return "", ErrInvalidTimezone
	}
	return tz, nil
}

func ValidatePayday(paydayDay *int16, nextOverride *string) (*time.Time, error) {
	if paydayDay != nil && (*paydayDay < 1 || *paydayDay > 31) {
		return nil, ErrInvalidPaydayDay
	}

	var parsedOverride *time.Time
	if nextOverride != nil {
		trimmed := strings.TrimSpace(*nextOverride)
		if trimmed != "" {
			t, err := time.Parse("2006-01-02", trimmed)
			if err != nil {
				return nil, ErrInvalidPaydayOverride
			}
			parsedOverride = &t
		}
	}

	if paydayDay == nil && parsedOverride == nil {
		return nil, ErrPaydayRequired
	}

	return parsedOverride, nil
}

func ValidateOpeningBalance(amount int64) error {
	if amount < 0 {
		return ErrNegativeBalance
	}
	return nil
}

func ValidatePayScheme(raw string) (string, error) {
	s := strings.ToLower(strings.TrimSpace(raw))
	if s == "" {
		return PaySchemeMonthly, nil
	}
	if s != PaySchemeMonthly && s != PaySchemeDaily {
		return "", ErrInvalidPayScheme
	}
	return s, nil
}

func ValidateTargetWorkDays(days *int16) (int16, error) {
	if days == nil || *days == 0 {
		return 22, nil
	}
	if *days < 1 || *days > 31 {
		return 0, ErrInvalidTargetWorkDays
	}
	return *days, nil
}

func ValidateWorkDaysSchedule(raw string) (string, error) {
	s := strings.ToLower(strings.TrimSpace(raw))
	if s == "" {
		return WorkScheduleMonFri, nil
	}
	switch s {
	case WorkScheduleMonFri, WorkScheduleMonSat, WorkScheduleManual:
		return s, nil
	default:
		return "", ErrInvalidWorkDaysSchedule
	}
}

// CountWorkingDaysInRange counts scheduled working days in [startInclusive, endExclusive).
func CountWorkingDaysInRange(startInclusive, endExclusive time.Time, schedule string) int16 {
	var count int16
	for d := startInclusive; d.Before(endExclusive); d = d.AddDate(0, 0, 1) {
		wd := d.Weekday()
		switch schedule {
		case WorkScheduleMonFri:
			if wd >= time.Monday && wd <= time.Friday {
				count++
			}
		case WorkScheduleMonSat:
			if wd >= time.Monday && wd <= time.Saturday {
				count++
			}
		}
	}
	if count < 1 {
		return 1
	}
	return count
}

// CountWorkingDaysInMonth returns the number of scheduled working days in a calendar month.
func CountWorkingDaysInMonth(year int, month time.Month, schedule string) int16 {
	start := time.Date(year, month, 1, 0, 0, 0, 0, time.UTC)
	end := start.AddDate(0, 1, 0)
	return CountWorkingDaysInRange(start, end, schedule)
}
