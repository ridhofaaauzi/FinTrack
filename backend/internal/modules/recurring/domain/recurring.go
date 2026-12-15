package domain

import (
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	TypeIncome  = "income"
	TypeExpense = "expense"

	FreqMonthly  = "monthly"
	FreqWeekly   = "weekly"
	FreqBiweekly = "biweekly"

	OccurrenceGenerated = "generated"
	OccurrenceSkipped   = "skipped"
)

var validPaymentMethods = map[string]struct{}{
	"cash":     {},
	"debit":    {},
	"credit":   {},
	"transfer": {},
	"e-wallet": {},
	"qris":     {},
	"other":    {},
}

var (
	ErrInvalidTransactionType = errors.New("transaction_type must be 'income' or 'expense'")
	ErrInvalidAmount          = errors.New("amount must be greater than zero")
	ErrInvalidDescription     = errors.New("description must be between 1 and 255 characters")
	ErrInvalidPaymentMethod   = errors.New("payment_method must be one of cash, debit, credit, transfer, e-wallet, qris, other")
	ErrInvalidFrequency       = errors.New("frequency must be 'monthly', 'weekly', or 'biweekly'")
	ErrInvalidDayOfMonth      = errors.New("day_of_month must be between 1 and 31")
	ErrInvalidNextRunDate     = errors.New("next_run_date must be a valid YYYY-MM-DD date")
	ErrInvalidCategory        = errors.New("category not found or does not match transaction_type")
	ErrTemplateNotFound       = errors.New("recurring template not found")
	ErrTemplateInactive       = errors.New("cannot generate transaction from an inactive recurring template")
)

type RecurringTemplate struct {
	ID                         uuid.UUID  `json:"id"`
	CategoryID                 *uuid.UUID `json:"category_id,omitempty"`
	CategoryName               *string    `json:"category_name,omitempty"`
	TransactionType            string     `json:"transaction_type"`
	Amount                     int64      `json:"amount"`
	Description                string     `json:"description"`
	PaymentMethod              *string    `json:"payment_method,omitempty"`
	CountsTowardVariableBudget bool       `json:"counts_toward_variable_budget"`
	Frequency                  string     `json:"frequency"`
	DayOfMonth                 *int16     `json:"day_of_month,omitempty"`
	NextRunDate                string     `json:"next_run_date"`
	IsActive                   bool       `json:"is_active"`
	LastGeneratedDate          *string    `json:"last_generated_date,omitempty"`
	GeneratedCount             int        `json:"generated_count"`
	CreatedAt                  time.Time  `json:"created_at"`
	UpdatedAt                  time.Time  `json:"updated_at"`
}

type GeneratedResult struct {
	Template      RecurringTemplate `json:"template"`
	TransactionID *uuid.UUID        `json:"transaction_id,omitempty"`
	ScheduledDate string            `json:"scheduled_date"`
	AlreadyExists bool              `json:"already_exists"`
}

type ProcessDueResult struct {
	ProcessedCount int               `json:"processed_count"`
	Results        []GeneratedResult `json:"results"`
}

func ValidateTransactionType(raw string) (string, error) {
	t := strings.ToLower(strings.TrimSpace(raw))
	if t != TypeIncome && t != TypeExpense {
		return "", ErrInvalidTransactionType
	}
	return t, nil
}

func ValidateAmount(amount int64) error {
	if amount <= 0 {
		return ErrInvalidAmount
	}
	return nil
}

func NormalizeDescription(raw string) (string, error) {
	d := strings.TrimSpace(raw)
	if len(d) < 1 || len(d) > 255 {
		return "", ErrInvalidDescription
	}
	return d, nil
}

func ValidatePaymentMethod(raw *string) (*string, error) {
	if raw == nil {
		return nil, nil
	}
	pm := strings.ToLower(strings.TrimSpace(*raw))
	if pm == "" {
		return nil, nil
	}
	if _, ok := validPaymentMethods[pm]; !ok {
		return nil, ErrInvalidPaymentMethod
	}
	return &pm, nil
}

func ValidateFrequency(raw string) (string, error) {
	f := strings.ToLower(strings.TrimSpace(raw))
	if f == "" {
		return FreqMonthly, nil
	}
	switch f {
	case FreqMonthly, FreqWeekly, FreqBiweekly:
		return f, nil
	default:
		return "", ErrInvalidFrequency
	}
}

func ValidateDayOfMonth(day *int16) error {
	if day != nil && (*day < 1 || *day > 31) {
		return ErrInvalidDayOfMonth
	}
	return nil
}

func ParseDate(raw string) (time.Time, error) {
	t, err := time.Parse("2006-01-02", strings.TrimSpace(raw))
	if err != nil {
		return time.Time{}, ErrInvalidNextRunDate
	}
	return t, nil
}

// ComputeNextRunDate advances a scheduled date by one cycle, clamping day-of-month for short months (e.g. Jan 31 -> Feb 28/29 -> Mar 31).
func ComputeNextRunDate(current time.Time, frequency string, dayOfMonth *int16) time.Time {
	switch frequency {
	case FreqWeekly:
		return current.AddDate(0, 0, 7)
	case FreqBiweekly:
		return current.AddDate(0, 0, 14)
	default: // monthly
		targetDay := current.Day()
		if dayOfMonth != nil && *dayOfMonth >= 1 && *dayOfMonth <= 31 {
			targetDay = int(*dayOfMonth)
		}
		y, m := current.Year(), current.Month()
		m++
		if m > time.December {
			m = time.January
			y++
		}
		lastDay := daysInMonth(y, m)
		if targetDay > lastDay {
			targetDay = lastDay
		}
		return time.Date(y, m, targetDay, 0, 0, 0, 0, time.UTC)
	}
}

func daysInMonth(year int, month time.Month) int {
	return time.Date(year, month+1, 0, 0, 0, 0, 0, time.UTC).Day()
}
