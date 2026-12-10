package money

import "errors"

// IDR represents Indonesian Rupiah stored as exact integer units (BIGINT in PostgreSQL).
// Never use float32 or float64 for monetary calculations.
type IDR int64

var (
	ErrNegativeAmount = errors.New("amount must be zero or greater")
	ErrNonPositive    = errors.New("amount must be greater than zero")
)

func NewPositive(amount int64) (IDR, error) {
	if amount <= 0 {
		return 0, ErrNonPositive
	}
	return IDR(amount), nil
}

func NewNonNegative(amount int64) (IDR, error) {
	if amount < 0 {
		return 0, ErrNegativeAmount
	}
	return IDR(amount), nil
}

func MaxZero(v IDR) IDR {
	if v < 0 {
		return 0
	}
	return v
}
