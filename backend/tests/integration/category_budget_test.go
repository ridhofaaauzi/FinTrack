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

func TestCategoryBudgetsFlowAndNoDoubleDeduction(t *testing.T) {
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

	emailA := fmt.Sprintf("catbudget-a-%s@example.com", uuid.NewString()[:8])
	emailB := fmt.Sprintf("catbudget-b-%s@example.com", uuid.NewString()[:8])
	t.Cleanup(func() {
		_, _ = application.DB.Exec(context.Background(), "DELETE FROM users WHERE lower(email) IN (lower($1), lower($2))", emailA, emailB)
	})

	tokenA := registerUserForTest(t, application.Router, emailA, "CatBudget User A")
	tokenB := registerUserForTest(t, application.Router, emailB, "CatBudget User B")

	// 1. Configure profile & budget plan (variable_budget = 3,000,000)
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

	planResp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/budget-periods/"+periodID+"/plan", map[string]any{
		"planned_income":    5000000,
		"calculation_basis": "planned_income",
		"confirm":           true,
		"allocations": []map[string]any{
			{"allocation_type": "fixed", "name": "Kos", "amount": 1000000},
			{"allocation_type": "savings", "name": "Tabungan", "amount": 1000000},
		},
	}, tokenA, nil)
	if planResp.Code != http.StatusOK {
		t.Fatalf("upsert plan failed (%d): %s", planResp.Code, planResp.Body.String())
	}
	var beforePlan struct {
		Plan struct {
			VariableBudget int64 `json:"variable_budget"`
		} `json:"plan"`
		Metrics struct {
			DailySafeLimit int64 `json:"daily_safe_limit"`
		} `json:"metrics"`
	}
	_ = json.Unmarshal(planResp.Body.Bytes(), &beforePlan)
	if beforePlan.Plan.VariableBudget != 3000000 {
		t.Fatalf("expected variable_budget=3000000, got %d", beforePlan.Plan.VariableBudget)
	}

	// 2. Fetch categories to pick 2 expense categories + 1 income category
	catResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/categories", nil, tokenA, nil)
	var catList struct {
		Categories []struct {
			ID           string `json:"id"`
			Name         string `json:"name"`
			CategoryType string `json:"category_type"`
		} `json:"categories"`
	}
	_ = json.Unmarshal(catResp.Body.Bytes(), &catList)
	var expCat1, expCat2, incCat string
	for _, c := range catList.Categories {
		if c.CategoryType == "expense" && expCat1 == "" {
			expCat1 = c.ID
		} else if c.CategoryType == "expense" && expCat2 == "" {
			expCat2 = c.ID
		} else if c.CategoryType == "income" && incCat == "" {
			incCat = c.ID
		}
	}
	if expCat1 == "" || expCat2 == "" || incCat == "" {
		t.Fatalf("missing default categories for test")
	}

	// 3. Reject income category in category budgets
	badCatResp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/budget-periods/"+periodID+"/category-budgets", map[string]any{
		"items": []map[string]any{
			{"category_id": incCat, "limit_amount": 500000, "warning_threshold_percent": 80},
		},
	}, tokenA, nil)
	if badCatResp.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for income category, got %d: %s", badCatResp.Code, badCatResp.Body.String())
	}

	// 4. Set category budgets (1,000,000 + 800,000 = 1,800,000 <= 3,000,000)
	putResp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/budget-periods/"+periodID+"/category-budgets", map[string]any{
		"items": []map[string]any{
			{"category_id": expCat1, "limit_amount": 1000000, "warning_threshold_percent": 80},
			{"category_id": expCat2, "limit_amount": 800000, "warning_threshold_percent": 80},
		},
	}, tokenA, nil)
	if putResp.Code != http.StatusOK {
		t.Fatalf("put category budgets failed (%d): %s", putResp.Code, putResp.Body.String())
	}

	// 5. Verify NO DOUBLE DEDUCTION: variable_budget and daily_safe_limit must remain identical
	afterCurResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/current", nil, tokenA, nil)
	var afterPlan struct {
		Plan struct {
			VariableBudget int64 `json:"variable_budget"`
		} `json:"plan"`
		Metrics struct {
			DailySafeLimit int64 `json:"daily_safe_limit"`
		} `json:"metrics"`
	}
	_ = json.Unmarshal(afterCurResp.Body.Bytes(), &afterPlan)
	if afterPlan.Plan.VariableBudget != beforePlan.Plan.VariableBudget || afterPlan.Metrics.DailySafeLimit != beforePlan.Metrics.DailySafeLimit {
		t.Fatalf("category budgets must NOT double-deduct variable_budget/daily_safe_limit: before=(%d,%d) after=(%d,%d)",
			beforePlan.Plan.VariableBudget, beforePlan.Metrics.DailySafeLimit,
			afterPlan.Plan.VariableBudget, afterPlan.Metrics.DailySafeLimit)
	}

	// 6. Record expenses: 850,000 on expCat1 (warning 85%) and 900,000 on expCat2 (exceeded 112%)
	nowISO := time.Now().UTC().Format(time.RFC3339)
	for _, tx := range []struct {
		catID  string
		amount int64
	}{
		{expCat1, 850000},
		{expCat2, 900000},
	} {
		resp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions", map[string]any{
			"transaction_type": "expense",
			"category_id":      tx.catID,
			"amount":           tx.amount,
			"occurred_at":      nowISO,
			"payment_method":   "qris",
		}, tokenA, nil)
		if resp.Code != http.StatusCreated {
			t.Fatalf("create expense failed (%d): %s", resp.Code, resp.Body.String())
		}
	}

	getResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/"+periodID+"/category-budgets", nil, tokenA, nil)
	if getResp.Code != http.StatusOK {
		t.Fatalf("get category budgets failed (%d): %s", getResp.Code, getResp.Body.String())
	}
	var summary struct {
		VariableBudget        int64 `json:"variable_budget"`
		TotalCategoryLimit    int64 `json:"total_category_limit"`
		ExceedsVariableBudget bool  `json:"exceeds_variable_budget"`
		Items                 []struct {
			CategoryID         string `json:"category_id"`
			ActualSpend        int64  `json:"actual_spend"`
			RemainingAmount    int64  `json:"remaining_amount"`
			UtilizationPercent int    `json:"utilization_percent"`
			Status             string `json:"status"`
		} `json:"items"`
	}
	_ = json.Unmarshal(getResp.Body.Bytes(), &summary)
	if summary.TotalCategoryLimit != 1800000 || summary.ExceedsVariableBudget {
		t.Fatalf("unexpected summary totals: %+v", summary)
	}
	for _, it := range summary.Items {
		if it.CategoryID == expCat1 && (it.Status != "warning" || it.UtilizationPercent != 85) {
			t.Fatalf("expected expCat1 warning 85%%, got %+v", it)
		}
		if it.CategoryID == expCat2 && (it.Status != "exceeded" || it.RemainingAmount != -100000) {
			t.Fatalf("expected expCat2 exceeded -100000, got %+v", it)
		}
	}

	// 7. Exceeds variable budget warning when sum > 3,000,000
	overResp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/budget-periods/"+periodID+"/category-budgets", map[string]any{
		"items": []map[string]any{
			{"category_id": expCat1, "limit_amount": 2500000, "warning_threshold_percent": 80},
			{"category_id": expCat2, "limit_amount": 1000000, "warning_threshold_percent": 80},
		},
	}, tokenA, nil)
	if overResp.Code != http.StatusOK {
		t.Fatalf("put over-limit category budgets failed (%d): %s", overResp.Code, overResp.Body.String())
	}
	_ = json.Unmarshal(overResp.Body.Bytes(), &summary)
	if !summary.ExceedsVariableBudget {
		t.Fatalf("expected exceeds_variable_budget=true when total 3,500,000 > variable 3,000,000")
	}

	// 8. Cross-user IDOR isolation
	if resp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/"+periodID+"/category-budgets", nil, tokenB, nil); resp.Code != http.StatusNotFound {
		t.Fatalf("IDOR GET expected 404, got %d", resp.Code)
	}
	if resp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/budget-periods/"+periodID+"/category-budgets", map[string]any{
		"items": []map[string]any{},
	}, tokenB, nil); resp.Code != http.StatusNotFound {
		t.Fatalf("IDOR PUT expected 404, got %d", resp.Code)
	}
}
