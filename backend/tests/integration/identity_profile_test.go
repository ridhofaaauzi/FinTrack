package integration

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/app"
	"fintrack/backend/internal/config"
	"fintrack/backend/internal/platform/logger"
)

func TestIdentityAndFinancialProfileFlow(t *testing.T) {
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
		t.Skipf("PostgreSQL not reachable for integration test: %v", err)
	}

	testEmail := fmt.Sprintf("inttest-%s@example.com", uuid.NewString()[:8])
	t.Cleanup(func() {
		_, _ = application.DB.Exec(context.Background(), "DELETE FROM users WHERE lower(email) = lower($1)", testEmail)
	})

	// 1. Register
	regBody := map[string]string{
		"email":        testEmail,
		"password":     "SecurePass123!",
		"display_name": "Budi Santoso",
	}
	regResp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/auth/register", regBody, "", nil)
	if regResp.Code != http.StatusCreated {
		t.Fatalf("register expected 201, got %d: %s", regResp.Code, regResp.Body.String())
	}

	var authRes struct {
		User struct {
			ID          string `json:"id"`
			Email       string `json:"email"`
			DisplayName string `json:"display_name"`
		} `json:"user"`
		AccessToken string `json:"access_token"`
	}
	if err := json.Unmarshal(regResp.Body.Bytes(), &authRes); err != nil {
		t.Fatalf("decode register response: %v", err)
	}
	if authRes.AccessToken == "" {
		t.Fatal("expected non-empty access_token")
	}

	var refreshCookie *http.Cookie
	for _, c := range regResp.Result().Cookies() {
		if c.Name == "fintrack_refresh_token" {
			refreshCookie = c
		}
	}
	if refreshCookie == nil || !refreshCookie.HttpOnly {
		t.Fatal("expected HttpOnly fintrack_refresh_token cookie")
	}

	// 2. Unauthenticated /me returns 401
	unauthResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/me", nil, "", nil)
	if unauthResp.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated /me expected 401, got %d", unauthResp.Code)
	}

	// 3. Authenticated /me returns 200
	meResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/me", nil, authRes.AccessToken, nil)
	if meResp.Code != http.StatusOK {
		t.Fatalf("authenticated /me expected 200, got %d: %s", meResp.Code, meResp.Body.String())
	}

	// 4. GET /financial-profile returns default IDR profile
	profResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/financial-profile", nil, authRes.AccessToken, nil)
	if profResp.Code != http.StatusOK {
		t.Fatalf("get financial-profile expected 200, got %d: %s", profResp.Code, profResp.Body.String())
	}

	// 5. PUT /financial-profile updates payday & opening balance
	updateProfBody := map[string]any{
		"currency_code":   "IDR",
		"timezone":        "Asia/Jakarta",
		"payday_day":      25,
		"opening_balance": 5000000,
	}
	updResp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/financial-profile", updateProfBody, authRes.AccessToken, nil)
	if updResp.Code != http.StatusOK {
		t.Fatalf("put financial-profile expected 200, got %d: %s", updResp.Code, updResp.Body.String())
	}

	// 6. Refresh token rotation
	refResp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/auth/refresh", nil, "", refreshCookie)
	if refResp.Code != http.StatusOK {
		t.Fatalf("refresh expected 200, got %d: %s", refResp.Code, refResp.Body.String())
	}
	var newRefreshCookie *http.Cookie
	for _, c := range refResp.Result().Cookies() {
		if c.Name == "fintrack_refresh_token" {
			newRefreshCookie = c
		}
	}
	if newRefreshCookie == nil || newRefreshCookie.Value == refreshCookie.Value {
		t.Fatal("expected rotated refresh token cookie")
	}

	// 7. Reusing old refresh token must fail (reuse detection revokes family)
	reuseResp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/auth/refresh", nil, "", refreshCookie)
	if reuseResp.Code != http.StatusUnauthorized {
		t.Fatalf("reused refresh token expected 401, got %d", reuseResp.Code)
	}

	// 8. After reuse detection, the new token in the same family must also be revoked
	afterReuseResp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/auth/refresh", nil, "", newRefreshCookie)
	if afterReuseResp.Code != http.StatusUnauthorized {
		t.Fatalf("token in revoked family expected 401, got %d", afterReuseResp.Code)
	}
}

func doJSONRequest(t *testing.T, handler http.Handler, method, path string, body any, bearer string, cookie *http.Cookie) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			t.Fatalf("encode json: %v", err)
		}
	}
	req := httptest.NewRequest(method, path, &buf)
	req.Header.Set("Content-Type", "application/json")
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	if cookie != nil {
		req.AddCookie(cookie)
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec
}
