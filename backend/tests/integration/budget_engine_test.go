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

func TestBudgetPeriodPlanAndDynamicDailyLimitFlow(t *testing.T) {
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

	emailA := fmt.Sprintf("budgeta-%s@example.com", uuid.NewString()[:8])
	emailB := fmt.Sprintf("budgetb-%s@example.com", uuid.NewString()[:8])
	t.Cleanup(func() {
		_, _ = application.DB.Exec(context.Background(), "DELETE FROM users WHERE lower(email) IN (lower($1), lower($2))", emailA, emailB)
	})

	tokenA := registerUserForTest(t, application.Router, emailA, "Budget User A")
	tokenB := registerUserForTest(t, application.Router, emailB, "Budget User B")

	// 1. Before configuring payday, /budget-periods/current returns 400
	noPaydayResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/current", nil, tokenA, nil)
	if noPaydayResp.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 before payday setup, got %d", noPaydayResp.Code)
	}

	// 2. Configure payday_day = 25 in financial profile
	profResp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/financial-profile", map[string]any{
		"currency_code":   "IDR",
		"timezone":        "Asia/Jakarta",
		"payday_day":      25,
		"opening_balance": 1000000,
	}, tokenA, nil)
	if profResp.Code != http.StatusOK {
		t.Fatalf("update profile expected 200, got %d: %s", profResp.Code, profResp.Body.String())
	}

	// 3. Get current budget period (auto-created)
	curResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/current", nil, tokenA, nil)
	if curResp.Code != http.StatusOK {
		t.Fatalf("get current period expected 200, got %d: %s", curResp.Code, curResp.Body.String())
	}
	var curDetail struct {
		Period struct {
			ID string `json:"id"`
		} `json:"period"`
		Metrics struct {
			RemainingDays int `json:"remaining_days"`
		} `json:"metrics"`
	}
	_ = json.Unmarshal(curResp.Body.Bytes(), &curDetail)
	if curDetail.Period.ID == "" || curDetail.Metrics.RemainingDays <= 0 {
		t.Fatalf("expected valid current period & remaining_days > 0, got %+v", curDetail)
	}

	// 4. Upsert budget plan using PRD 4.7.6 numbers (variable_budget = 3,700,000)
	planPayload := map[string]any{
		"planned_income":    6500000,
		"calculation_basis": "planned_income",
		"confirm":           true,
		"allocations": []map[string]any{
			{"allocation_type": "fixed", "name": "Kos & Internet", "amount": 1050000},
			{"allocation_type": "savings", "name": "Tabungan Bulanan", "amount": 1500000},
			{"allocation_type": "other", "name": "Keluarga", "amount": 250000},
		},
	}
	planResp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/budget-periods/"+curDetail.Period.ID+"/plan", planPayload, tokenA, nil)
	if planResp.Code != http.StatusOK {
		t.Fatalf("upsert plan expected 200, got %d: %s", planResp.Code, planResp.Body.String())
	}

	var afterPlan struct {
		Plan struct {
			VariableBudget int64 `json:"variable_budget"`
		} `json:"plan"`
		Metrics struct {
			RemainingDays           int   `json:"remaining_days"`
			RemainingVariableBudget int64 `json:"remaining_variable_budget"`
			DailySafeLimit          int64 `json:"daily_safe_limit"`
		} `json:"metrics"`
	}
	_ = json.Unmarshal(planResp.Body.Bytes(), &afterPlan)
	if afterPlan.Plan.VariableBudget != 3700000 {
		t.Fatalf("expected variable_budget=3700000, got %d", afterPlan.Plan.VariableBudget)
	}

	// 5. Record an expense of 1,300,000 today -> remaining_variable_budget becomes 2,400,000
	txResp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions", map[string]any{
		"transaction_type": "expense",
		"amount":           1300000,
		"description":      "Belanja bulanan",
		"payment_method":   "debit",
		"occurred_at":      time.Now().UTC().Format(time.RFC3339),
	}, tokenA, nil)
	if txResp.Code != http.StatusCreated {
		t.Fatalf("create expense expected 201, got %d: %s", txResp.Code, txResp.Body.String())
	}
	var createdTx struct {
		Transaction struct {
			ID string `json:"id"`
		} `json:"transaction"`
	}
	_ = json.Unmarshal(txResp.Body.Bytes(), &createdTx)

	// 6. Verify dynamic recalculation on GET /budget-periods/current
	recalcResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/current", nil, tokenA, nil)
	if recalcResp.Code != http.StatusOK {
		t.Fatalf("get current period after expense expected 200, got %d", recalcResp.Code)
	}
	var recalc struct {
		Metrics struct {
			RemainingDays           int   `json:"remaining_days"`
			ActualVariableSpend     int64 `json:"actual_variable_spend"`
			RemainingVariableBudget int64 `json:"remaining_variable_budget"`
			DailySafeLimit          int64 `json:"daily_safe_limit"`
		} `json:"metrics"`
	}
	_ = json.Unmarshal(recalcResp.Body.Bytes(), &recalc)
	expectedDaily := int64(2400000) / int64(recalc.Metrics.RemainingDays)
	if recalc.Metrics.ActualVariableSpend != 1300000 || recalc.Metrics.RemainingVariableBudget != 2400000 || recalc.Metrics.DailySafeLimit != expectedDaily {
		t.Fatalf("unexpected recalculated metrics: %+v (expected daily=%d)", recalc.Metrics, expectedDaily)
	}

	// 7. Delete expense -> remaining_variable_budget returns to 3,700,000
	delResp := doJSONRequest(t, application.Router, http.MethodDelete, "/api/v1/transactions/"+createdTx.Transaction.ID, nil, tokenA, nil)
	if delResp.Code != http.StatusNoContent {
		t.Fatalf("delete tx expected 204, got %d", delResp.Code)
	}
	afterDelResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/current", nil, tokenA, nil)
	_ = json.Unmarshal(afterDelResp.Body.Bytes(), &recalc)
	if recalc.Metrics.RemainingVariableBudget != 3700000 {
		t.Fatalf("expected remaining_variable_budget=3700000 after delete, got %d", recalc.Metrics.RemainingVariableBudget)
	}

	// 8. Cross-user check: User B cannot read User A's period plan (404)
	crossResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/"+curDetail.Period.ID+"/plan", nil, tokenB, nil)
	if crossResp.Code != http.StatusNotFound {
		t.Fatalf("cross-user period plan expected 404, got %d", crossResp.Code)
	}
}

func TestBudgetPeriodWithPayday31AndOverride(t *testing.T) {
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

	email := fmt.Sprintf("override-%s@example.com", uuid.NewString()[:8])
	t.Cleanup(func() {
		_, _ = application.DB.Exec(context.Background(), "DELETE FROM users WHERE lower(email) = lower($1)", email)
	})
	token := registerUserForTest(t, application.Router, email, "Override User")

	profResp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/financial-profile", map[string]any{
		"currency_code":        "IDR",
		"timezone":             "Asia/Jakarta",
		"payday_day":           31,
		"next_payday_override": "2026-12-31",
		"opening_balance":      2400000,
	}, token, nil)
	if profResp.Code != http.StatusOK {
		t.Fatalf("update profile failed (%d): %s", profResp.Code, profResp.Body.String())
	}

	curResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/current", nil, token, nil)
	if curResp.Code != http.StatusOK {
		t.Fatalf("get current period with override failed (%d): %s", curResp.Code, curResp.Body.String())
	}
}
