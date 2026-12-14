package domain_test

import (
	"errors"
	"strings"
	"testing"

	"fintrack/backend/internal/modules/savings/domain"
)

func TestValidateInstrument(t *testing.T) {
	validCases := map[string]string{
		"":            "bank",
		"  ":          "bank",
		"cash":        "cash",
		"BANK":        "bank",
		"reksadana":   "reksadana",
		"Emas":        "emas",
		"deposito":    "deposito",
		"other":       "other",
		" reksadana ": "reksadana",
	}
	for input, want := range validCases {
		got, err := domain.ValidateInstrument(input)
		if err != nil {
			t.Errorf("ValidateInstrument(%q) unexpected error: %v", input, err)
		}
		if got != want {
			t.Errorf("ValidateInstrument(%q) = %q, want %q", input, got, want)
		}
	}

	invalidCases := []string{"crypto", "saham", "invalid", "qris"}
	for _, input := range invalidCases {
		_, err := domain.ValidateInstrument(input)
		if !errors.Is(err, domain.ErrInvalidInstrument) {
			t.Errorf("ValidateInstrument(%q) error = %v, want ErrInvalidInstrument", input, err)
		}
	}
}

func TestNormalizeGoalNameAndPlatform(t *testing.T) {
	name, err := domain.NormalizeGoalName("  Dana Darurat Bibit  ")
	if err != nil || name != "Dana Darurat Bibit" {
		t.Fatalf("NormalizeGoalName got (%q, %v)", name, err)
	}
	if _, err := domain.NormalizeGoalName("   "); !errors.Is(err, domain.ErrInvalidGoalName) {
		t.Errorf("expected ErrInvalidGoalName for empty string, got %v", err)
	}
	if _, err := domain.NormalizeGoalName(strings.Repeat("a", 121)); !errors.Is(err, domain.ErrInvalidGoalName) {
		t.Errorf("expected ErrInvalidGoalName for >120 chars, got %v", err)
	}

	raw := "  Bibit  "
	platform, err := domain.NormalizePlatformName(&raw)
	if err != nil || platform == nil || *platform != "Bibit" {
		t.Fatalf("NormalizePlatformName got (%v, %v)", platform, err)
	}
	empty := "   "
	platform, err = domain.NormalizePlatformName(&empty)
	if err != nil || platform != nil {
		t.Fatalf("expected nil platform for blank string, got (%v, %v)", platform, err)
	}
	tooLong := strings.Repeat("b", 81)
	if _, err := domain.NormalizePlatformName(&tooLong); !errors.Is(err, domain.ErrInvalidPlatformName) {
		t.Errorf("expected ErrInvalidPlatformName, got %v", err)
	}
}

func TestValidateAmountsAndDates(t *testing.T) {
	if err := domain.ValidateTargetAmount(100000); err != nil {
		t.Errorf("unexpected error: %v", err)
	}
	if err := domain.ValidateTargetAmount(0); !errors.Is(err, domain.ErrInvalidTargetAmount) {
		t.Errorf("expected ErrInvalidTargetAmount for 0, got %v", err)
	}
	if err := domain.ValidateTargetAmount(-500); !errors.Is(err, domain.ErrInvalidTargetAmount) {
		t.Errorf("expected ErrInvalidTargetAmount for negative, got %v", err)
	}

	zero := int64(0)
	if err := domain.ValidateEstimatedValue(&zero); err != nil {
		t.Errorf("zero estimated value should be allowed, got %v", err)
	}
	neg := int64(-1)
	if err := domain.ValidateEstimatedValue(&neg); !errors.Is(err, domain.ErrInvalidEstimatedValue) {
		t.Errorf("negative estimated value should fail, got %v", err)
	}

	goodDate := "2027-06-30"
	parsed, err := domain.ParseOptionalDate(&goodDate, domain.ErrInvalidTargetDate)
	if err != nil || parsed == nil || parsed.Format("2006-01-02") != "2027-06-30" {
		t.Fatalf("ParseOptionalDate valid failed: %v, %v", parsed, err)
	}
	badDate := "30-06-2027"
	if _, err := domain.ParseOptionalDate(&badDate, domain.ErrInvalidTargetDate); !errors.Is(err, domain.ErrInvalidTargetDate) {
		t.Errorf("expected ErrInvalidTargetDate, got %v", err)
	}
}

func TestValidateContributionTypeAndStatus(t *testing.T) {
	if got, err := domain.ValidateContributionType(""); err != nil || got != domain.ContributionDeposit {
		t.Errorf("empty contribution type should default to deposit, got (%q, %v)", got, err)
	}
	if got, err := domain.ValidateContributionType("WITHDRAWAL"); err != nil || got != domain.ContributionWithdrawal {
		t.Errorf("expected withdrawal, got (%q, %v)", got, err)
	}
	if _, err := domain.ValidateContributionType("transfer"); !errors.Is(err, domain.ErrInvalidContributionTyp) {
		t.Errorf("expected ErrInvalidContributionTyp, got %v", err)
	}

	for _, s := range []string{"active", "completed", "archived"} {
		if got, err := domain.ValidateStatus(s); err != nil || got != s {
			t.Errorf("ValidateStatus(%q) failed: (%q, %v)", s, got, err)
		}
	}
	if _, err := domain.ValidateStatus("deleted"); !errors.Is(err, domain.ErrInvalidStatus) {
		t.Errorf("expected ErrInvalidStatus, got %v", err)
	}
}

func TestComputeProgressPercent(t *testing.T) {
	cases := []struct {
		collected int64
		target    int64
		want      int
	}{
		{0, 10_000_000, 0},
		{-100, 10_000_000, 0},
		{500_000, 0, 0},
		{2_500_000, 10_000_000, 25},
		{9_999_999, 10_000_000, 99},
		{10_000_000, 10_000_000, 100},
		{15_000_000, 10_000_000, 100},
	}
	for _, tc := range cases {
		if got := domain.ComputeProgressPercent(tc.collected, tc.target); got != tc.want {
			t.Errorf("ComputeProgressPercent(%d, %d) = %d, want %d", tc.collected, tc.target, got, tc.want)
		}
	}
}
