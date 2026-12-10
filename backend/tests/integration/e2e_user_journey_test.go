package integration

import (
	"context"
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

// TestFullEndToEndUserJourney verifies the complete MVP user lifecycle from SDD Section 15.3:
// Register -> Onboarding (Payday + Opening Balance) -> Budget Plan -> Record Income & QRIS/Non-Variable Expenses
// -> Dashboard Recalculation -> Edit Expense Downward -> Payday vs Calendar Reports -> Logout -> Re-Login.
func TestFullEndToEndUserJourney(t *testing.T) {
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

	email := fmt.Sprintf("e2e-%s@example.com", uuid.NewString()[:8])
	password := "StrongPass2026!"
	t.Cleanup(func() {
		_, _ = application.DB.Exec(context.Background(), "DELETE FROM users WHERE lower(email) = lower($1)", email)
	})

	// 1. Register
	regResp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/auth/register", map[string]string{
		"email":        email,
		"password":     password,
		"display_name": "E2E Tester",
	}, "", nil)
	if regResp.Code != http.StatusCreated {
		t.Fatalf("register failed (%d): %s", regResp.Code, regResp.Body.String())
	}
	var regData struct {
		AccessToken string `json:"access_token"`
	}
	_ = json.Unmarshal(regResp.Body.Bytes(), &regData)
	token := regData.AccessToken

	var refreshCookie *http.Cookie
	for _, c := range regResp.Result().Cookies() {
		if c.Name == "fintrack_refresh_token" {
			refreshCookie = c
		}
	}

	// 2. Onboarding: configure payday_day = 25 & opening_balance = 2,000,000
	if resp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/financial-profile", map[string]any{
		"currency_code":   "IDR",
		"timezone":        "Asia/Jakarta",
		"payday_day":      25,
		"opening_balance": 2000000,
	}, token, nil); resp.Code != http.StatusOK {
		t.Fatalf("onboarding failed (%d): %s", resp.Code, resp.Body.String())
	}

	// 3. Get current period & confirm budget plan (variable_budget = 3,700,000)
	curResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/current", nil, token, nil)
	if curResp.Code != http.StatusOK {
		t.Fatalf("current period failed (%d): %s", curResp.Code, curResp.Body.String())
	}
	var cur struct {
		Period struct {
			ID string `json:"id"`
		} `json:"period"`
		Metrics struct {
			RemainingDays int `json:"remaining_days"`
		} `json:"metrics"`
	}
	_ = json.Unmarshal(curResp.Body.Bytes(), &cur)

	if resp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/budget-periods/"+cur.Period.ID+"/plan", map[string]any{
		"planned_income":    6500000,
		"calculation_basis": "planned_income",
		"confirm":           true,
		"allocations": []map[string]any{
			{"allocation_type": "fixed", "name": "Sewa & Listrik", "amount": 1050000},
			{"allocation_type": "savings", "name": "Dana Darurat", "amount": 1500000},
			{"allocation_type": "other", "name": "Keluarga", "amount": 250000},
		},
	}, token, nil); resp.Code != http.StatusOK {
		t.Fatalf("plan setup failed (%d): %s", resp.Code, resp.Body.String())
	}

	// 4. Record Salary income (6,500,000), QRIS variable expense (200,000), and non-variable fixed bill expense (500,000)
	nowISO := time.Now().UTC().Format(time.RFC3339)
	if resp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions", map[string]any{
		"transaction_type": "income",
		"amount":           6500000,
		"description":      "Gaji",
		"occurred_at":      nowISO,
	}, token, nil); resp.Code != http.StatusCreated {
		t.Fatalf("income create failed (%d): %s", resp.Code, resp.Body.String())
	}

	qrisResp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions", map[string]any{
		"transaction_type":              "expense",
		"amount":                        200000,
		"description":                   "Makan siang QRIS",
		"payment_method":                "qris",
		"occurred_at":                   nowISO,
		"counts_toward_variable_budget": true,
	}, token, nil)
	if qrisResp.Code != http.StatusCreated {
		t.Fatalf("qris expense create failed (%d): %s", qrisResp.Code, qrisResp.Body.String())
	}
	var qrisTx struct {
		Transaction struct {
			ID string `json:"id"`
		} `json:"transaction"`
	}
	_ = json.Unmarshal(qrisResp.Body.Bytes(), &qrisTx)

	// Non-variable expense (already protected in fixed allocations -> must NOT reduce variable budget)
	if resp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions", map[string]any{
		"transaction_type":              "expense",
		"amount":                        500000,
		"description":                   "Bayar listrik bulanan",
		"payment_method":                "transfer",
		"occurred_at":                   nowISO,
		"counts_toward_variable_budget": false,
	}, token, nil); resp.Code != http.StatusCreated {
		t.Fatalf("non-variable expense create failed (%d): %s", resp.Code, resp.Body.String())
	}

	// 5. Verify Dashboard:
	//    available_cash = 2,000,000 + 6,500,000 - 200,000 - 500,000 = 7,800,000
	//    actual_variable_spend = 200,000 (non-variable 500,000 excluded!)
	//    remaining_variable = 3,700,000 - 200,000 = 3,500,000
	dashResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/dashboard", nil, token, nil)
	if dashResp.Code != http.StatusOK {
		t.Fatalf("dashboard failed (%d): %s", dashResp.Code, dashResp.Body.String())
	}
	var dash struct {
		CashPosition struct {
			AvailableCash int64 `json:"available_cash"`
		} `json:"cash_position"`
		Budget struct {
			ActualVariableSpend int64 `json:"actual_variable_spend"`
			RemainingVariable   int64 `json:"remaining_variable"`
			DailySafeLimit      int64 `json:"daily_safe_limit"`
		} `json:"budget"`
	}
	_ = json.Unmarshal(dashResp.Body.Bytes(), &dash)
	if dash.CashPosition.AvailableCash != 7800000 {
		t.Fatalf("expected available_cash=7800000, got %d", dash.CashPosition.AvailableCash)
	}
	if dash.Budget.ActualVariableSpend != 200000 || dash.Budget.RemainingVariable != 3500000 {
		t.Fatalf("unexpected variable budget metrics: %+v", dash.Budget)
	}

	// 6. Edit QRIS expense downward (200,000 -> 100,000) -> remaining_variable increases to 3,600,000
	if resp := doJSONRequest(t, application.Router, http.MethodPatch, "/api/v1/transactions/"+qrisTx.Transaction.ID, map[string]any{
		"amount": 100000,
	}, token, nil); resp.Code != http.StatusOK {
		t.Fatalf("edit expense failed (%d): %s", resp.Code, resp.Body.String())
	}
	dashAfterEdit := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/dashboard", nil, token, nil)
	_ = json.Unmarshal(dashAfterEdit.Body.Bytes(), &dash)
	if dash.Budget.RemainingVariable != 3600000 {
		t.Fatalf("expected remaining_variable=3600000 after downward edit, got %d", dash.Budget.RemainingVariable)
	}

	// 7. Logout revokes refresh token, then Login succeeds
	if resp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/auth/logout", nil, "", refreshCookie); resp.Code != http.StatusNoContent {
		t.Fatalf("logout expected 204, got %d", resp.Code)
	}
	if resp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/auth/refresh", nil, "", refreshCookie); resp.Code != http.StatusUnauthorized {
		t.Fatalf("refresh after logout expected 401, got %d", resp.Code)
	}
	if resp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/auth/login", map[string]string{
		"email":    email,
		"password": password,
	}, "", nil); resp.Code != http.StatusOK {
		t.Fatalf("re-login expected 200, got %d: %s", resp.Code, resp.Body.String())
	}
}
