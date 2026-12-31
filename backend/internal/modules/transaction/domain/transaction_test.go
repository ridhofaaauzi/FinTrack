package domain

import (
	"errors"
	"testing"
)

func TestValidateTransactionFields(t *testing.T) {
	if typ, err := ValidateType("EXPENSE"); err != nil || typ != TypeExpense {
		t.Fatalf("expected expense, got %q err=%v", typ, err)
	}
	if typ, err := ValidateType("TRANSFER"); err != nil || typ != TypeTransfer {
		t.Fatalf("expected transfer, got %q err=%v", typ, err)
	}
	if _, err := ValidateType("unknown"); !errors.Is(err, ErrInvalidTransactionType) {
		t.Fatalf("expected ErrInvalidTransactionType, got %v", err)
	}

	if err := ValidateAmount(15000); err != nil {
		t.Fatalf("expected positive amount valid, got %v", err)
	}
	if err := ValidateAmount(0); !errors.Is(err, ErrInvalidAmount) {
		t.Fatalf("expected ErrInvalidAmount for 0, got %v", err)
	}

	validPM := "e-wallet"
	if pm, err := ValidatePaymentMethod(&validPM); err != nil || pm == nil || *pm != "e-wallet" {
		t.Fatalf("expected e-wallet valid, got %v err=%v", pm, err)
	}
	qrisPM := "QRIS"
	if pm, err := ValidatePaymentMethod(&qrisPM); err != nil || pm == nil || *pm != "qris" {
		t.Fatalf("expected qris valid, got %v err=%v", pm, err)
	}
	badPM := "crypto"
	if _, err := ValidatePaymentMethod(&badPM); !errors.Is(err, ErrInvalidPaymentMethod) {
		t.Fatalf("expected ErrInvalidPaymentMethod, got %v", err)
	}

	if s, err := ValidateSort(""); err != nil || s != "occurred_at_desc" {
		t.Fatalf("expected default sort occurred_at_desc, got %q err=%v", s, err)
	}
	if _, err := ValidateSort("amount DESC; DROP TABLE transactions;"); !errors.Is(err, ErrInvalidSort) {
		t.Fatalf("expected ErrInvalidSort for SQL injection payload, got %v", err)
	}
}
