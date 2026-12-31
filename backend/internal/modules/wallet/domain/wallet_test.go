package domain

import (
	"errors"
	"testing"
)

func TestWalletValidation(t *testing.T) {
	if name, err := NormalizeName("  BCA Utama  "); err != nil || name != "BCA Utama" {
		t.Fatalf("expected BCA Utama, got %q err=%v", name, err)
	}
	if _, err := NormalizeName("   "); !errors.Is(err, ErrInvalidWalletName) {
		t.Fatalf("expected ErrInvalidWalletName, got %v", err)
	}

	if wt, err := ValidateWalletType(""); err != nil || wt != WalletTypeBank {
		t.Fatalf("expected default bank, got %q err=%v", wt, err)
	}
	if wt, err := ValidateWalletType("ewallet"); err != nil || wt != WalletTypeEWallet {
		t.Fatalf("expected ewallet, got %q err=%v", wt, err)
	}
	if _, err := ValidateWalletType("crypto"); !errors.Is(err, ErrInvalidWalletType) {
		t.Fatalf("expected ErrInvalidWalletType, got %v", err)
	}

	if c, err := ValidateColor(""); err != nil || c != "emerald" {
		t.Fatalf("expected default emerald, got %q err=%v", c, err)
	}
	if c, err := ValidateColor(" #0066AE "); err != nil || c != "#0066ae" {
		t.Fatalf("expected normalized hex #0066ae, got %q err=%v", c, err)
	}
	if _, err := ValidateColor("neon"); !errors.Is(err, ErrInvalidWalletColor) {
		t.Fatalf("expected ErrInvalidWalletColor, got %v", err)
	}
	if _, err := ValidateColor("#123"); !errors.Is(err, ErrInvalidWalletColor) {
		t.Fatalf("expected ErrInvalidWalletColor for short hex, got %v", err)
	}
}
