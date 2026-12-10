package infrastructure

import (
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

type fixedClock struct {
	now time.Time
}

func (f fixedClock) Now() time.Time { return f.now }

func TestPasswordHasher(t *testing.T) {
	hasher := NewPasswordHasher()

	hash, err := hasher.Hash("SuperSecretPass123!")
	if err != nil {
		t.Fatalf("Hash failed: %v", err)
	}

	ok, err := hasher.Verify("SuperSecretPass123!", hash)
	if err != nil || !ok {
		t.Fatalf("expected password verification to succeed, ok=%v err=%v", ok, err)
	}

	ok, err = hasher.Verify("WrongPassword!", hash)
	if err != nil {
		t.Fatalf("unexpected error on wrong password: %v", err)
	}
	if ok {
		t.Fatal("expected wrong password to fail verification")
	}
}

func TestTokenManager_IssueAndVerify(t *testing.T) {
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	clk := fixedClock{now: now}
	mgr := NewTokenManager("test-secret-key-32-bytes-minimum!", 15*time.Minute, 24*time.Hour, clk)

	userID := uuid.New()
	tokenStr, exp, err := mgr.IssueAccessToken(userID)
	if err != nil {
		t.Fatalf("IssueAccessToken failed: %v", err)
	}
	if !exp.Equal(now.Add(15 * time.Minute)) {
		t.Fatalf("unexpected expiry: got %v", exp)
	}

	gotID, err := mgr.VerifyAccessToken(tokenStr)
	if err != nil {
		t.Fatalf("VerifyAccessToken failed: %v", err)
	}
	if gotID != userID {
		t.Fatalf("expected userID %s, got %s", userID, gotID)
	}

	// Expired token must fail
	expiredMgr := NewTokenManager("test-secret-key-32-bytes-minimum!", 15*time.Minute, 24*time.Hour, fixedClock{now: now.Add(16 * time.Minute)})
	if _, err := expiredMgr.VerifyAccessToken(tokenStr); err == nil {
		t.Fatal("expected expired token to be rejected")
	}

	// Token signed with "none" algorithm must fail
	unsigned := jwt.NewWithClaims(jwt.SigningMethodNone, jwt.RegisteredClaims{
		Issuer:    jwtIssuer,
		Audience:  jwt.ClaimStrings{jwtAudience},
		Subject:   userID.String(),
		ExpiresAt: jwt.NewNumericDate(now.Add(10 * time.Minute)),
	})
	noneToken, err := unsigned.SignedString(jwt.UnsafeAllowNoneSignatureType)
	if err != nil {
		t.Fatalf("sign none token: %v", err)
	}
	if _, err := mgr.VerifyAccessToken(noneToken); err == nil {
		t.Fatal("expected alg=none token to be rejected")
	}
}
