package domain

import (
	"errors"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
)

const (
	WalletTypeBank    = "bank"
	WalletTypeEWallet = "ewallet"
	WalletTypeCash    = "cash"
	WalletTypeOther   = "other"
)

var validWalletTypes = map[string]struct{}{
	WalletTypeBank:    {},
	WalletTypeEWallet: {},
	WalletTypeCash:    {},
	WalletTypeOther:   {},
}

var validWalletColors = map[string]struct{}{
	"emerald": {},
	"sky":     {},
	"violet":  {},
	"amber":   {},
	"rose":    {},
	"slate":   {},
}

var (
	ErrInvalidWalletName  = errors.New("wallet name must be between 1 and 80 characters")
	ErrInvalidWalletType  = errors.New("wallet_type must be one of bank, ewallet, cash, other")
	ErrInvalidWalletColor = errors.New("color must be one of emerald, sky, violet, amber, rose, slate")
	ErrDuplicateWallet    = errors.New("an active wallet with this name already exists")
	ErrWalletNotFound     = errors.New("wallet not found")
)

type Wallet struct {
	ID             uuid.UUID `json:"id"`
	UserID         uuid.UUID `json:"user_id"`
	Name           string    `json:"name"`
	WalletType     string    `json:"wallet_type"`
	OpeningBalance int64     `json:"opening_balance"`
	CurrentBalance int64     `json:"current_balance"`
	Color          string    `json:"color"`
	IsArchived     bool      `json:"is_archived"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type WalletsOverview struct {
	Wallets      []Wallet `json:"wallets"`
	TotalBalance int64    `json:"total_balance"`
	ActiveCount  int      `json:"active_count"`
}

type ReconcileResult struct {
	Wallet        Wallet     `json:"wallet"`
	BookBalance   int64      `json:"book_balance"`
	ActualBalance int64      `json:"actual_balance"`
	Difference    int64      `json:"difference"`
	TransactionID *uuid.UUID `json:"transaction_id,omitempty"`
}

func NormalizeName(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if len(trimmed) == 0 || len(trimmed) > 80 {
		return "", ErrInvalidWalletName
	}
	return trimmed, nil
}

func ValidateWalletType(raw string) (string, error) {
	wt := strings.ToLower(strings.TrimSpace(raw))
	if wt == "" {
		return WalletTypeBank, nil
	}
	if _, ok := validWalletTypes[wt]; !ok {
		return "", ErrInvalidWalletType
	}
	return wt, nil
}

var hexColorRegex = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

func ValidateColor(raw string) (string, error) {
	c := strings.ToLower(strings.TrimSpace(raw))
	if c == "" {
		return "emerald", nil
	}
	if _, ok := validWalletColors[c]; ok {
		return c, nil
	}
	if hexColorRegex.MatchString(c) {
		return c, nil
	}
	return "", ErrInvalidWalletColor
}
