package integration

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/app"
	"fintrack/backend/internal/config"
	"fintrack/backend/internal/platform/logger"
)

func TestPasswordResetAndTransactionAuditTrail(t *testing.T) {
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://fintrack:fintrack_dev_password@localhost:5432/fintrack?sslmode=disable"
	}

	cfg := config.Config{
		AppEnv:             "test",
		AppPort:            "8080",
		AppTimezone:        "Asia/Jakarta",
		DatabaseURL:        dbURL,
		AuthJWTSecret:      "integration-test-secret-key-32-bytes",
		AuthAccessTokenTTL: 15 * time.Minute,
		AuthRefreshTTL:     24 * time.Hour,
		CORSAllowedOrigins: []string{"http://localhost:5173"},
	}

	ctx := context.Background()
	application, err := app.New(ctx, cfg, logger.New("test"))
	if err != nil {
		t.Fatalf("init app: %v", err)
	}
	defer application.Close()

	if err := application.DB.Ping(ctx); err != nil {
		t.Skipf("PostgreSQL not reachable: %v", err)
	}

	emailA := fmt.Sprintf("audit-a-%s@example.com", uuid.NewString()[:8])
	emailB := fmt.Sprintf("audit-b-%s@example.com", uuid.NewString()[:8])
	t.Cleanup(func() {
		_, _ = application.DB.Exec(context.Background(), "DELETE FROM users WHERE lower(email) IN (lower($1), lower($2))", emailA, emailB)
	})

	tokenA := registerUserForTest(t, application.Router, emailA, "Audit User A")
	tokenB := registerUserForTest(t, application.Router, emailB, "Audit User B")

	// 1. Forgot-password anti-enumeration: unknown email returns 200
	respUnknown := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/auth/forgot-password", map[string]any{
		"email": "does-not-exist@example.com",
	}, "", nil)
	if respUnknown.Code != http.StatusOK {
		t.Fatalf("unknown email forgot-password expected 200, got %d", respUnknown.Code)
	}

	// 2. Forgot-password for User A creates a hashed token row in password_reset_tokens
	respForgot := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/auth/forgot-password", map[string]any{
		"email": emailA,
	}, "", nil)
	if respForgot.Code != http.StatusOK {
		t.Fatalf("forgot-password failed (%d): %s", respForgot.Code, respForgot.Body.String())
	}

	var userID uuid.UUID
	if err := application.DB.QueryRow(ctx, "SELECT id FROM users WHERE lower(email) = lower($1)", emailA).Scan(&userID); err != nil {
		t.Fatalf("lookup user id: %v", err)
	}
	var tokenCount int
	if err := application.DB.QueryRow(ctx, "SELECT COUNT(*) FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL", userID).Scan(&tokenCount); err != nil || tokenCount != 1 {
		t.Fatalf("expected 1 active reset token, got count=%d err=%v", tokenCount, err)
	}

	// Insert a known test token hash so we can exercise the full HTTP reset-password flow without leaking raw tokens in API responses
	knownRawToken := "test-reset-token-" + uuid.NewString()
	sum := sha256.Sum256([]byte(knownRawToken))
	knownHash := hex.EncodeToString(sum[:])
	if _, err := application.DB.Exec(ctx, `
		INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
		VALUES ($1, $2, now() + interval '30 minutes')
	`, userID, knownHash); err != nil {
		t.Fatalf("insert known test reset token: %v", err)
	}

	// 3. Reset password succeeds
	newPass := "NewStrongPass2026!"
	respReset := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/auth/reset-password", map[string]any{
		"token":        knownRawToken,
		"new_password": newPass,
	}, "", nil)
	if respReset.Code != http.StatusOK {
		t.Fatalf("reset-password failed (%d): %s", respReset.Code, respReset.Body.String())
	}

	// 4. Reusing same reset token must fail with 401
	respReuse := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/auth/reset-password", map[string]any{
		"token":        knownRawToken,
		"new_password": "AnotherPassword2026!",
	}, "", nil)
	if respReuse.Code != http.StatusUnauthorized {
		t.Fatalf("reused reset token expected 401, got %d", respReuse.Code)
	}

	// 5. Login with new password succeeds
	respLogin := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/auth/login", map[string]any{
		"email":    emailA,
		"password": newPass,
	}, "", nil)
	if respLogin.Code != http.StatusOK {
		t.Fatalf("login with new password failed (%d): %s", respLogin.Code, respLogin.Body.String())
	}

	// 6. Transaction Audit Trail: create -> update -> delete -> check audit logs
	nowISO := time.Now().UTC().Format(time.RFC3339)
	txCreate := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions", map[string]any{
		"transaction_type": "expense",
		"amount":           50000,
		"description":      "Makan Siang Awal",
		"occurred_at":      nowISO,
		"payment_method":   "qris",
	}, tokenA, nil)
	if txCreate.Code != http.StatusCreated {
		t.Fatalf("create tx failed (%d): %s", txCreate.Code, txCreate.Body.String())
	}
	txID := jsonField(t, txCreate.Body.Bytes(), "transaction", "id")

	if resp := doJSONRequest(t, application.Router, http.MethodPatch, "/api/v1/transactions/"+txID, map[string]any{
		"amount":      75000,
		"description": "Makan Siang Diubah",
	}, tokenA, nil); resp.Code != http.StatusOK {
		t.Fatalf("update tx failed (%d): %s", resp.Code, resp.Body.String())
	}

	if resp := doJSONRequest(t, application.Router, http.MethodDelete, "/api/v1/transactions/"+txID, nil, tokenA, nil); resp.Code != http.StatusNoContent {
		t.Fatalf("delete tx failed (%d): %s", resp.Code, resp.Body.String())
	}

	auditRespA := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/transactions/audit-logs", nil, tokenA, nil)
	if auditRespA.Code != http.StatusOK {
		t.Fatalf("get audit logs failed (%d): %s", auditRespA.Code, auditRespA.Body.String())
	}
	var auditA struct {
		AuditLogs []struct {
			Action        string         `json:"action"`
			TransactionID string         `json:"transaction_id"`
			BeforeJSON    map[string]any `json:"before_json"`
			AfterJSON     map[string]any `json:"after_json"`
		} `json:"audit_logs"`
	}
	_ = json.Unmarshal(auditRespA.Body.Bytes(), &auditA)
	if len(auditA.AuditLogs) != 2 {
		t.Fatalf("expected 2 audit logs (delete + update), got %d", len(auditA.AuditLogs))
	}
	if auditA.AuditLogs[0].Action != "delete" || auditA.AuditLogs[1].Action != "update" {
		t.Fatalf("unexpected audit log order/actions: %+v", auditA.AuditLogs)
	}

	// User B must see 0 audit logs (strict isolation)
	auditRespB := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/transactions/audit-logs", nil, tokenB, nil)
	var auditB struct {
		AuditLogs []any `json:"audit_logs"`
	}
	_ = json.Unmarshal(auditRespB.Body.Bytes(), &auditB)
	if len(auditB.AuditLogs) != 0 {
		t.Fatalf("User B must not see User A audit logs, got %d", len(auditB.AuditLogs))
	}
}
