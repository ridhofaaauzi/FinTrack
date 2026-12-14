package domain

import (
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	StatusActive    = "active"
	StatusCompleted = "completed"
	StatusArchived  = "archived"

	ContributionDeposit    = "deposit"
	ContributionWithdrawal = "withdrawal"
)

var validInstruments = map[string]struct{}{
	"cash":      {},
	"bank":      {},
	"reksadana": {},
	"emas":      {},
	"deposito":  {},
	"other":     {},
}

var (
	ErrInvalidGoalName        = errors.New("goal name must be between 1 and 120 characters")
	ErrInvalidInstrument      = errors.New("instrument_type must be one of cash, bank, reksadana, emas, deposito, other")
	ErrInvalidPlatformName    = errors.New("platform_name must be at most 80 characters")
	ErrInvalidTargetAmount    = errors.New("target_amount must be greater than zero")
	ErrInvalidEstimatedValue  = errors.New("current_estimated_value must be zero or greater")
	ErrInvalidTargetDate      = errors.New("target_date must be a valid YYYY-MM-DD date")
	ErrInvalidStatus          = errors.New("status must be active, completed, or archived")
	ErrInvalidContributionTyp = errors.New("contribution_type must be 'deposit' or 'withdrawal'")
	ErrInvalidAmount          = errors.New("amount must be greater than zero")
	ErrInvalidContribDate     = errors.New("contribution_date must be a valid YYYY-MM-DD date")
	ErrInvalidNote            = errors.New("note must be at most 300 characters")
	ErrGoalNotFound           = errors.New("savings goal not found")
	ErrContributionNotFound   = errors.New("savings contribution not found")
	ErrInsufficientSavings    = errors.New("withdrawal amount exceeds collected savings balance")
	ErrGoalArchived           = errors.New("cannot record contribution on an archived savings goal")
)

type SavingsGoal struct {
	ID                    uuid.UUID `json:"id"`
	Name                  string    `json:"name"`
	InstrumentType        string    `json:"instrument_type"`
	PlatformName          *string   `json:"platform_name,omitempty"`
	TargetAmount          int64     `json:"target_amount"`
	CollectedAmount       int64     `json:"collected_amount"`
	ProgressPercent       int       `json:"progress_percent"`
	CurrentEstimatedValue *int64    `json:"current_estimated_value,omitempty"`
	TargetDate            *string   `json:"target_date,omitempty"`
	Status                string    `json:"status"`
	CreatedAt             time.Time `json:"created_at"`
	UpdatedAt             time.Time `json:"updated_at"`
}

type SavingsContribution struct {
	ID               uuid.UUID `json:"id"`
	SavingsGoalID    uuid.UUID `json:"savings_goal_id"`
	ContributionType string    `json:"contribution_type"`
	Amount           int64     `json:"amount"`
	ContributionDate string    `json:"contribution_date"`
	Note             *string   `json:"note,omitempty"`
	CreatedAt        time.Time `json:"created_at"`
}

type InstrumentSummary struct {
	InstrumentType  string `json:"instrument_type"`
	GoalCount       int    `json:"goal_count"`
	CollectedAmount int64  `json:"collected_amount"`
	TargetAmount    int64  `json:"target_amount"`
}

type SavingsOverview struct {
	Goals               []SavingsGoal       `json:"goals"`
	SummaryByInstrument []InstrumentSummary `json:"summary_by_instrument"`
	TotalCollected      int64               `json:"total_collected"`
	TotalTarget         int64               `json:"total_target"`
	Currency            string              `json:"currency"`
}

type GoalDetail struct {
	Goal          SavingsGoal           `json:"goal"`
	Contributions []SavingsContribution `json:"contributions"`
}

func NormalizeGoalName(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	if len(name) < 1 || len(name) > 120 {
		return "", ErrInvalidGoalName
	}
	return name, nil
}

func ValidateInstrument(raw string) (string, error) {
	inst := strings.ToLower(strings.TrimSpace(raw))
	if inst == "" {
		return "bank", nil
	}
	if _, ok := validInstruments[inst]; !ok {
		return "", ErrInvalidInstrument
	}
	return inst, nil
}

func NormalizePlatformName(raw *string) (*string, error) {
	if raw == nil {
		return nil, nil
	}
	trimmed := strings.TrimSpace(*raw)
	if trimmed == "" {
		return nil, nil
	}
	if len(trimmed) > 80 {
		return nil, ErrInvalidPlatformName
	}
	return &trimmed, nil
}

func ValidateTargetAmount(amount int64) error {
	if amount <= 0 {
		return ErrInvalidTargetAmount
	}
	return nil
}

func ValidateEstimatedValue(v *int64) error {
	if v != nil && *v < 0 {
		return ErrInvalidEstimatedValue
	}
	return nil
}

func ParseOptionalDate(raw *string, invalidErr error) (*time.Time, error) {
	if raw == nil {
		return nil, nil
	}
	trimmed := strings.TrimSpace(*raw)
	if trimmed == "" {
		return nil, nil
	}
	t, err := time.Parse("2006-01-02", trimmed)
	if err != nil {
		return nil, invalidErr
	}
	return &t, nil
}

func ValidateStatus(raw string) (string, error) {
	s := strings.ToLower(strings.TrimSpace(raw))
	switch s {
	case StatusActive, StatusCompleted, StatusArchived:
		return s, nil
	default:
		return "", ErrInvalidStatus
	}
}

func ValidateContributionType(raw string) (string, error) {
	t := strings.ToLower(strings.TrimSpace(raw))
	if t == "" {
		return ContributionDeposit, nil
	}
	if t != ContributionDeposit && t != ContributionWithdrawal {
		return "", ErrInvalidContributionTyp
	}
	return t, nil
}

func NormalizeNote(raw *string) (*string, error) {
	if raw == nil {
		return nil, nil
	}
	trimmed := strings.TrimSpace(*raw)
	if trimmed == "" {
		return nil, nil
	}
	if len(trimmed) > 300 {
		return nil, ErrInvalidNote
	}
	return &trimmed, nil
}

// ComputeProgressPercent returns integer progress percentage clamped to [0, 100].
func ComputeProgressPercent(collected, target int64) int {
	if target <= 0 || collected <= 0 {
		return 0
	}
	if collected >= target {
		return 100
	}
	return int((collected * 100) / target)
}
