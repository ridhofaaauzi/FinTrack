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

func TestSavingsGoalsMultiInstrumentAndIsolation(t *testing.T) {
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

	emailA := fmt.Sprintf("savings-a-%s@example.com", uuid.NewString()[:8])
	emailB := fmt.Sprintf("savings-b-%s@example.com", uuid.NewString()[:8])
	t.Cleanup(func() {
		_, _ = application.DB.Exec(context.Background(), "DELETE FROM users WHERE lower(email) IN (lower($1), lower($2))", emailA, emailB)
	})

	tokenA := registerUserForTest(t, application.Router, emailA, "Savings User A")
	tokenB := registerUserForTest(t, application.Router, emailB, "Savings User B")

	// Setup profile & budget plan for User A so we can verify savings do NOT alter variable spend
	if resp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/financial-profile", map[string]any{
		"currency_code":   "IDR",
		"timezone":        "Asia/Jakarta",
		"payday_day":      25,
		"opening_balance": 1000000,
	}, tokenA, nil); resp.Code != http.StatusOK {
		t.Fatalf("update profile failed (%d): %s", resp.Code, resp.Body.String())
	}

	curResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/current", nil, tokenA, nil)
	periodID := jsonField(t, curResp.Body.Bytes(), "period", "id")
	if resp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/budget-periods/"+periodID+"/plan", map[string]any{
		"planned_income":    6000000,
		"calculation_basis": "planned_income",
		"confirm":           true,
		"allocations": []map[string]any{
			{"allocation_type": "savings", "name": "Investasi Bibit & Emas", "amount": 2000000},
		},
	}, tokenA, nil); resp.Code != http.StatusOK {
		t.Fatalf("upsert plan failed (%d): %s", resp.Code, resp.Body.String())
	}

	// 1. Create multi-instrument goals: Reksadana (Bibit) + Emas (Pegadaian)
	respBibit := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/savings-goals", map[string]any{
		"name":            "Dana Darurat",
		"instrument_type": "reksadana",
		"platform_name":   "Bibit",
		"target_amount":   5000000,
		"target_date":     "2027-12-31",
	}, tokenA, nil)
	if respBibit.Code != http.StatusCreated {
		t.Fatalf("create Bibit goal failed (%d): %s", respBibit.Code, respBibit.Body.String())
	}
	bibitGoalID := jsonField(t, respBibit.Body.Bytes(), "goal", "id")

	respEmas := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/savings-goals", map[string]any{
		"name":            "Tabungan Emas 5 Gram",
		"instrument_type": "emas",
		"platform_name":   "Pegadaian",
		"target_amount":   2000000,
	}, tokenA, nil)
	if respEmas.Code != http.StatusCreated {
		t.Fatalf("create Emas goal failed (%d): %s", respEmas.Code, respEmas.Body.String())
	}
	emasGoalID := jsonField(t, respEmas.Body.Bytes(), "goal", "id")

	// 2. Deposit 1,500,000 to Bibit and 2,000,000 to Emas (should auto-complete Emas)
	today := time.Now().UTC().Format("2006-01-02")
	respDep1 := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/savings-goals/"+bibitGoalID+"/contributions", map[string]any{
		"contribution_type": "deposit",
		"amount":            1500000,
		"contribution_date": today,
		"note":              "Topup RDPU bulan ini",
	}, tokenA, nil)
	if respDep1.Code != http.StatusCreated {
		t.Fatalf("deposit Bibit failed (%d): %s", respDep1.Code, respDep1.Body.String())
	}
	dep1ID := jsonField(t, respDep1.Body.Bytes(), "contribution", "id")

	respDep2 := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/savings-goals/"+emasGoalID+"/contributions", map[string]any{
		"contribution_type": "deposit",
		"amount":            2000000,
		"contribution_date": today,
		"note":              "Beli emas digital",
	}, tokenA, nil)
	if respDep2.Code != http.StatusCreated {
		t.Fatalf("deposit Emas failed (%d): %s", respDep2.Code, respDep2.Body.String())
	}
	if status := jsonField(t, respDep2.Body.Bytes(), "goal", "status"); status != "completed" {
		t.Fatalf("expected Emas goal auto-completed, got status=%q", status)
	}

	// 3. Reject withdrawal exceeding collected balance
	respBadWithdraw := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/savings-goals/"+bibitGoalID+"/contributions", map[string]any{
		"contribution_type": "withdrawal",
		"amount":            2000000,
		"contribution_date": today,
	}, tokenA, nil)
	if respBadWithdraw.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for overdraft withdrawal, got %d: %s", respBadWithdraw.Code, respBadWithdraw.Body.String())
	}

	// 4. Valid withdrawal 500,000 from Bibit -> net collected = 1,000,000
	respWithdraw := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/savings-goals/"+bibitGoalID+"/contributions", map[string]any{
		"contribution_type": "withdrawal",
		"amount":            500000,
		"contribution_date": today,
		"note":              "Cairkan sebagian",
	}, tokenA, nil)
	if respWithdraw.Code != http.StatusCreated {
		t.Fatalf("valid withdrawal failed (%d): %s", respWithdraw.Code, respWithdraw.Body.String())
	}
	withdrawID := jsonField(t, respWithdraw.Body.Bytes(), "contribution", "id")

	// 5. Update manual estimated value on Emas (e.g. gold price rose to 2,150,000)
	respPatch := doJSONRequest(t, application.Router, http.MethodPatch, "/api/v1/savings-goals/"+emasGoalID, map[string]any{
		"current_estimated_value": 2150000,
	}, tokenA, nil)
	if respPatch.Code != http.StatusOK {
		t.Fatalf("patch estimated value failed (%d): %s", respPatch.Code, respPatch.Body.String())
	}

	// 6. List goals overview -> verify totals and multi-instrument summary
	listResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/savings-goals", nil, tokenA, nil)
	if listResp.Code != http.StatusOK {
		t.Fatalf("list goals failed (%d): %s", listResp.Code, listResp.Body.String())
	}
	var overview struct {
		TotalCollected      int64 `json:"total_collected"`
		TotalTarget         int64 `json:"total_target"`
		Goals               []any `json:"goals"`
		SummaryByInstrument []struct {
			InstrumentType  string `json:"instrument_type"`
			CollectedAmount int64  `json:"collected_amount"`
		} `json:"summary_by_instrument"`
	}
	if err := json.Unmarshal(listResp.Body.Bytes(), &overview); err != nil {
		t.Fatalf("unmarshal overview: %v", err)
	}
	if overview.TotalCollected != 3000000 {
		t.Fatalf("expected total_collected=3000000, got %d", overview.TotalCollected)
	}
	if overview.TotalTarget != 7000000 {
		t.Fatalf("expected total_target=7000000, got %d", overview.TotalTarget)
	}
	if len(overview.SummaryByInstrument) != 2 {
		t.Fatalf("expected 2 instruments in summary, got %d", len(overview.SummaryByInstrument))
	}

	// 7. Cross-user IDOR isolation: User B must get 404 on User A's goal & contributions
	idorGet := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/savings-goals/"+bibitGoalID, nil, tokenB, nil)
	if idorGet.Code != http.StatusNotFound {
		t.Fatalf("IDOR GET expected 404, got %d", idorGet.Code)
	}
	idorContrib := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/savings-goals/"+bibitGoalID+"/contributions", map[string]any{
		"contribution_type": "deposit",
		"amount":            100000,
		"contribution_date": today,
	}, tokenB, nil)
	if idorContrib.Code != http.StatusNotFound {
		t.Fatalf("IDOR POST contribution expected 404, got %d", idorContrib.Code)
	}
	idorDelete := doJSONRequest(t, application.Router, http.MethodDelete, "/api/v1/savings-goals/"+bibitGoalID+"/contributions/"+dep1ID, nil, tokenB, nil)
	if idorDelete.Code != http.StatusNotFound {
		t.Fatalf("IDOR DELETE contribution expected 404, got %d", idorDelete.Code)
	}

	// 8. Verify savings deposits did NOT affect dashboard.budget.actual_variable_spend
	dashResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/dashboard", nil, tokenA, nil)
	if dashResp.Code != http.StatusOK {
		t.Fatalf("dashboard failed (%d): %s", dashResp.Code, dashResp.Body.String())
	}
	var dash struct {
		Budget struct {
			ActualVariableSpend int64 `json:"actual_variable_spend"`
		} `json:"budget"`
	}
	if err := json.Unmarshal(dashResp.Body.Bytes(), &dash); err != nil {
		t.Fatalf("unmarshal dashboard: %v", err)
	}
	if dash.Budget.ActualVariableSpend != 0 {
		t.Fatalf("savings deposits must NOT increase actual_variable_spend, got %d", dash.Budget.ActualVariableSpend)
	}

	// 9. Delete the withdrawal and verify balance recalculates back to 1,500,000
	delResp := doJSONRequest(t, application.Router, http.MethodDelete, "/api/v1/savings-goals/"+bibitGoalID+"/contributions/"+withdrawID, nil, tokenA, nil)
	if delResp.Code != http.StatusOK {
		t.Fatalf("delete contribution failed (%d): %s", delResp.Code, delResp.Body.String())
	}
	var delBody struct {
		Goal struct {
			CollectedAmount int64 `json:"collected_amount"`
		} `json:"goal"`
	}
	if err := json.Unmarshal(delResp.Body.Bytes(), &delBody); err != nil {
		t.Fatalf("unmarshal delete response: %v", err)
	}
	if delBody.Goal.CollectedAmount != 1500000 {
		t.Fatalf("expected collected_amount=1500000 after deleting withdrawal, got %d", delBody.Goal.CollectedAmount)
	}
}
