package domain

import (
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	TypeIncome     = "income"
	TypeExpense    = "expense"
	TypeTransfer   = "transfer"
	TypeAdjustment = "adjustment"

	StatusPosted = "posted"
	StatusVoided = "voided"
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
	ErrInvalidTransactionType = errors.New("transaction_type must be 'income', 'expense', or 'transfer'")
	ErrInvalidTransferWallets = errors.New("transfer requires two different wallets (wallet_id and destination_wallet_id)")
	ErrInvalidAmount          = errors.New("amount must be greater than zero")
	ErrInvalidAdminFee        = errors.New("admin_fee must be zero or greater")
	ErrInvalidPaymentMethod   = errors.New("payment_method must be one of cash, debit, credit, transfer, e-wallet, qris, other")
	ErrInvalidOccurredAt      = errors.New("occurred_at is required")
	ErrInvalidDescription     = errors.New("description must be at most 500 characters")
	ErrInvalidIdempotencyKey  = errors.New("idempotency key must be at most 100 characters")
	ErrCategoryMismatch       = errors.New("category type does not match transaction type")
	ErrCategoryArchived       = errors.New("archived category cannot be used for new transactions")
	ErrCategoryNotAccessible  = errors.New("category not found or not accessible")
	ErrTransactionNotFound    = errors.New("transaction not found")
	ErrInvalidSort            = errors.New("invalid sort parameter")
)

type Transaction struct {
	ID                         uuid.UUID  `json:"id"`
	UserID                     uuid.UUID  `json:"user_id"`
	BudgetPeriodID             *uuid.UUID `json:"budget_period_id,omitempty"`
	CategoryID                 *uuid.UUID `json:"category_id,omitempty"`
	CategoryName               *string    `json:"category_name,omitempty"`
	WalletID                   *uuid.UUID `json:"wallet_id,omitempty"`
	WalletName                 *string    `json:"wallet_name,omitempty"`
	DestinationWalletID        *uuid.UUID `json:"destination_wallet_id,omitempty"`
	DestinationWalletName      *string    `json:"destination_wallet_name,omitempty"`
	TransactionType            string     `json:"transaction_type"`
	AdjustmentDirection        *string    `json:"adjustment_direction,omitempty"`
	Amount                     int64      `json:"amount"`
	AdminFee                   int64      `json:"admin_fee"`
	Description                *string    `json:"description,omitempty"`
	OccurredAt                 time.Time  `json:"occurred_at"`
	PaymentMethod              *string    `json:"payment_method,omitempty"`
	CountsTowardVariableBudget bool       `json:"counts_toward_variable_budget"`
	Status                     string     `json:"status"`
	IdempotencyKey             *string    `json:"idempotency_key,omitempty"`
	CreatedAt                  time.Time  `json:"created_at"`
	UpdatedAt                  time.Time  `json:"updated_at"`
}

type ListFilter struct {
	UserID          uuid.UUID
	TransactionType string
	CategoryID      *uuid.UUID
	WalletID        *uuid.UUID
	PaymentMethod   string
	From            *time.Time
	To              *time.Time
	Page            int
	PageSize        int
	Sort            string
}

type ListResult struct {
	Items      []Transaction `json:"items"`
	Page       int           `json:"page"`
	PageSize   int           `json:"page_size"`
	TotalItems int64         `json:"total_items"`
	TotalPages int           `json:"total_pages"`
}

func ValidateType(raw string) (string, error) {
	t := strings.ToLower(strings.TrimSpace(raw))
	if t != TypeIncome && t != TypeExpense && t != TypeTransfer {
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

func NormalizeDescription(raw *string) (*string, error) {
	if raw == nil {
		return nil, nil
	}
	trimmed := strings.TrimSpace(*raw)
	if trimmed == "" {
		return nil, nil
	}
	if len(trimmed) > 500 {
		return nil, ErrInvalidDescription
	}
	return &trimmed, nil
}

func NormalizeIdempotencyKey(raw string) (*string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, nil
	}
	if len(trimmed) > 100 {
		return nil, ErrInvalidIdempotencyKey
	}
	return &trimmed, nil
}

func ValidateSort(raw string) (string, error) {
	s := strings.ToLower(strings.TrimSpace(raw))
	if s == "" {
		return "occurred_at_desc", nil
	}
	switch s {
	case "occurred_at_desc", "occurred_at_asc", "amount_desc", "amount_asc":
		return s, nil
	default:
		return "", ErrInvalidSort
	}
}
