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
	ErrInvalidPaydayOverride = errors.New("next_payday_override must be a valid YYYY-MM-DD date")
	ErrPaydayRequired        = errors.New("at least one of payday_day or next_payday_override must be provided")
	ErrNegativeBalance       = errors.New("opening_balance must be zero or greater")
)

type FinancialProfile struct {
	ID                 uuid.UUID `json:"id"`
	UserID             uuid.UUID `json:"user_id"`
	CurrencyCode       string    `json:"currency_code"`
	Timezone           string    `json:"timezone"`
	PaydayDay          *int16    `json:"payday_day"`
	NextPaydayOverride *string   `json:"next_payday_override"`
	OpeningBalance     int64     `json:"opening_balance"`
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
