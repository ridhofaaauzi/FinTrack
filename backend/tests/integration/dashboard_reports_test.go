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

func TestDashboardAndReportsFlow(t *testing.T) {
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

	email := fmt.Sprintf("report-%s@example.com", uuid.NewString()[:8])
	t.Cleanup(func() {
		_, _ = application.DB.Exec(context.Background(), "DELETE FROM users WHERE lower(email) = lower($1)", email)
	})

	token := registerUserForTest(t, application.Router, email, "Report User")

	// 1. Setup profile (opening_balance = 1,000,000; payday_day = 25)
	if resp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/financial-profile", map[string]any{
		"currency_code":   "IDR",
		"timezone":        "Asia/Jakarta",
		"payday_day":      25,
		"opening_balance": 1000000,
	}, token, nil); resp.Code != http.StatusOK {
		t.Fatalf("update profile failed (%d): %s", resp.Code, resp.Body.String())
	}

	// 2. Get current period & configure plan (planned_income = 6,500,000; variable = 3,700,000)
	curResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/current", nil, token, nil)
	var cur struct {
		Period struct {
			ID string `json:"id"`
		} `json:"period"`
	}
	_ = json.Unmarshal(curResp.Body.Bytes(), &cur)

	if resp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/budget-periods/"+cur.Period.ID+"/plan", map[string]any{
		"planned_income":    6500000,
		"calculation_basis": "planned_income",
		"confirm":           true,
		"allocations": []map[string]any{
			{"allocation_type": "fixed", "name": "Bills", "amount": 1050000},
			{"allocation_type": "savings", "name": "Savings", "amount": 1500000},
			{"allocation_type": "other", "name": "Other", "amount": 250000},
		},
	}, token, nil); resp.Code != http.StatusOK {
		t.Fatalf("upsert plan failed (%d): %s", resp.Code, resp.Body.String())
	}

	// 3. Record actual income (6,500,000) and expense (300,000) today
	nowISO := time.Now().UTC().Format(time.RFC3339)
	if resp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions", map[string]any{
		"transaction_type": "income",
		"amount":           6500000,
		"description":      "Gaji bulanan",
		"occurred_at":      nowISO,
	}, token, nil); resp.Code != http.StatusCreated {
		t.Fatalf("create income failed (%d): %s", resp.Code, resp.Body.String())
	}
	if resp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions", map[string]any{
		"transaction_type": "expense",
		"amount":           300000,
		"description":      "Makan & transport",
		"payment_method":   "e-wallet",
		"occurred_at":      nowISO,
	}, token, nil); resp.Code != http.StatusCreated {
		t.Fatalf("create expense failed (%d): %s", resp.Code, resp.Body.String())
	}

	// 4. GET /api/v1/dashboard
	dashResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/dashboard", nil, token, nil)
	if dashResp.Code != http.StatusOK {
		t.Fatalf("dashboard expected 200, got %d: %s", dashResp.Code, dashResp.Body.String())
	}
	var dash struct {
		CashPosition struct {
			OpeningBalance int64 `json:"opening_balance"`
			AvailableCash  int64 `json:"available_cash"`
		} `json:"cash_position"`
		Income struct {
			Planned int64 `json:"planned"`
			Actual  int64 `json:"actual"`
		} `json:"income"`
		Budget struct {
			Variable          int64 `json:"variable"`
			RemainingVariable int64 `json:"remaining_variable"`
		} `json:"budget"`
		RecentTransactions []map[string]any `json:"recent_transactions"`
	}
	_ = json.Unmarshal(dashResp.Body.Bytes(), &dash)
	// Available cash = 1,000,000 (opening) + 6,500,000 (actual income) - 300,000 (expense) = 7,200,000
	if dash.CashPosition.AvailableCash != 7200000 {
		t.Fatalf("expected available_cash=7200000, got %d", dash.CashPosition.AvailableCash)
	}
	if dash.Budget.Variable != 3700000 || dash.Budget.RemainingVariable != 3400000 {
		t.Fatalf("unexpected budget overview: %+v", dash.Budget)
	}
	if len(dash.RecentTransactions) != 2 {
		t.Fatalf("expected 2 recent transactions, got %d", len(dash.RecentTransactions))
	}

	// 5. GET /api/v1/reports/summary (payday_period vs calendar_month)
	paydaySumResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/reports/summary?mode=payday_period", nil, token, nil)
	if paydaySumResp.Code != http.StatusOK {
		t.Fatalf("payday summary expected 200, got %d: %s", paydaySumResp.Code, paydaySumResp.Body.String())
	}
	calSumResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/reports/summary?mode=calendar_month", nil, token, nil)
	if calSumResp.Code != http.StatusOK {
		t.Fatalf("calendar summary expected 200, got %d: %s", calSumResp.Code, calSumResp.Body.String())
	}

	// 6. GET /api/v1/reports/expenses-by-category
	catRepResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/reports/expenses-by-category?mode=payday_period", nil, token, nil)
	if catRepResp.Code != http.StatusOK {
		t.Fatalf("expenses-by-category expected 200, got %d: %s", catRepResp.Code, catRepResp.Body.String())
	}

	// 7. GET /api/v1/reports/trends?granularity=daily
	trendsResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/reports/trends?granularity=daily&mode=payday_period", nil, token, nil)
	if trendsResp.Code != http.StatusOK {
		t.Fatalf("trends expected 200, got %d: %s", trendsResp.Code, trendsResp.Body.String())
	}
}
