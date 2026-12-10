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
)

var (
	ErrInvalidCategoryName  = errors.New("category name must be between 1 and 80 characters")
	ErrInvalidCategoryType  = errors.New("category_type must be 'income' or 'expense'")
	ErrCategoryNotFound     = errors.New("category not found")
	ErrCategoryDuplicate    = errors.New("an active category with this name and type already exists")
	ErrCannotModifyDefault  = errors.New("system default categories cannot be modified or archived")
)

type Category struct {
	ID           uuid.UUID  `json:"id"`
	UserID       *uuid.UUID `json:"user_id,omitempty"`
	Name         string     `json:"name"`
	CategoryType string     `json:"category_type"`
	IsDefault    bool       `json:"is_default"`
	IsArchived   bool       `json:"is_archived"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
}

func NormalizeName(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	if len(name) < 1 || len(name) > 80 {
		return "", ErrInvalidCategoryName
	}
	return name, nil
}

func ValidateType(raw string) (string, error) {
	t := strings.ToLower(strings.TrimSpace(raw))
	if t != TypeIncome && t != TypeExpense {
		return "", ErrInvalidCategoryType
	}
	return t, nil
}
