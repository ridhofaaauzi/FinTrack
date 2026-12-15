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

func TestRecurringTransactionsAntiDuplicateAndIsolation(t *testing.T) {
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

	emailA := fmt.Sprintf("rec-a-%s@example.com", uuid.NewString()[:8])
	emailB := fmt.Sprintf("rec-b-%s@example.com", uuid.NewString()[:8])
	t.Cleanup(func() {
		_, _ = application.DB.Exec(context.Background(), "DELETE FROM users WHERE lower(email) IN (lower($1), lower($2))", emailA, emailB)
	})

	tokenA := registerUserForTest(t, application.Router, emailA, "Recurring User A")
	tokenB := registerUserForTest(t, application.Router, emailB, "Recurring User B")

	// Setup profile & active period
	if resp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/financial-profile", map[string]any{
		"currency_code":   "IDR",
		"timezone":        "Asia/Jakarta",
		"payday_day":      25,
		"opening_balance": 2000000,
	}, tokenA, nil); resp.Code != http.StatusOK {
		t.Fatalf("update profile failed (%d): %s", resp.Code, resp.Body.String())
	}
	_ = doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/budget-periods/current", nil, tokenA, nil)

	// 1. Create a due monthly expense template (Bayar Kos, scheduled today)
	loc, _ := time.LoadLocation("Asia/Jakarta")
	todayStr := time.Now().In(loc).Format("2006-01-02")

	createResp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/recurring-templates", map[string]any{
		"transaction_type":              "expense",
		"amount":                        1200000,
		"description":                   "Bayar Kos Bulanan",
		"payment_method":                "transfer",
		"counts_toward_variable_budget": false,
		"frequency":                     "monthly",
		"day_of_month":                  31,
		"next_run_date":                 todayStr,
	}, tokenA, nil)
	if createResp.Code != http.StatusCreated {
		t.Fatalf("create template failed (%d): %s", createResp.Code, createResp.Body.String())
	}
	tplID := jsonField(t, createResp.Body.Bytes(), "template", "id")

	// 2. Process due -> should generate 1 transaction and advance next_run_date
	procResp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/recurring-templates/process-due", nil, tokenA, nil)
	if procResp.Code != http.StatusOK {
		t.Fatalf("process-due failed (%d): %s", procResp.Code, procResp.Body.String())
	}
	var procBody struct {
		ProcessedCount int `json:"processed_count"`
		Results        []struct {
			TransactionID string `json:"transaction_id"`
			ScheduledDate string `json:"scheduled_date"`
			AlreadyExists bool   `json:"already_exists"`
		} `json:"results"`
	}
	_ = json.Unmarshal(procResp.Body.Bytes(), &procBody)
	if procBody.ProcessedCount != 1 || len(procBody.Results) != 1 || procBody.Results[0].AlreadyExists {
		t.Fatalf("unexpected process-due result: %+v", procBody)
	}

	// 3. Anti-duplicate test: manually reset next_run_date back to todayStr and call generate-now -> must NOT duplicate!
	if resp := doJSONRequest(t, application.Router, http.MethodPatch, "/api/v1/recurring-templates/"+tplID, map[string]any{
		"next_run_date": todayStr,
	}, tokenA, nil); resp.Code != http.StatusOK {
		t.Fatalf("patch next_run_date failed (%d): %s", resp.Code, resp.Body.String())
	}

	genDupResp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/recurring-templates/"+tplID+"/generate-now", nil, tokenA, nil)
	if genDupResp.Code != http.StatusOK {
		t.Fatalf("generate-now dup check failed (%d): %s", genDupResp.Code, genDupResp.Body.String())
	}
	var dupBody struct {
		AlreadyExists bool `json:"already_exists"`
	}
	_ = json.Unmarshal(genDupResp.Body.Bytes(), &dupBody)
	if !dupBody.AlreadyExists {
		t.Fatalf("expected already_exists=true when regenerating same scheduled_date")
	}

	// Verify only 1 transaction exists in transactions list
	txListResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/transactions", nil, tokenA, nil)
	var txList struct {
		TotalItems int `json:"total_items"`
	}
	_ = json.Unmarshal(txListResp.Body.Bytes(), &txList)
	if txList.TotalItems != 1 {
		t.Fatalf("expected exactly 1 generated transaction (no duplicates), got %d", txList.TotalItems)
	}

	// 4. Pause template -> generate-now must return 409 Conflict
	if resp := doJSONRequest(t, application.Router, http.MethodPatch, "/api/v1/recurring-templates/"+tplID, map[string]any{
		"is_active": false,
	}, tokenA, nil); resp.Code != http.StatusOK {
		t.Fatalf("pause template failed (%d): %s", resp.Code, resp.Body.String())
	}
	if resp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/recurring-templates/"+tplID+"/generate-now", nil, tokenA, nil); resp.Code != http.StatusConflict {
		t.Fatalf("expected 409 for inactive template, got %d", resp.Code)
	}

	// 5. Cross-user IDOR isolation
	if resp := doJSONRequest(t, application.Router, http.MethodPatch, "/api/v1/recurring-templates/"+tplID, map[string]any{
		"amount": 100,
	}, tokenB, nil); resp.Code != http.StatusNotFound {
		t.Fatalf("IDOR PATCH expected 404, got %d", resp.Code)
	}
	if resp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/recurring-templates/"+tplID+"/generate-now", nil, tokenB, nil); resp.Code != http.StatusNotFound {
		t.Fatalf("IDOR generate-now expected 404, got %d", resp.Code)
	}
	if resp := doJSONRequest(t, application.Router, http.MethodDelete, "/api/v1/recurring-templates/"+tplID, nil, tokenB, nil); resp.Code != http.StatusNotFound {
		t.Fatalf("IDOR DELETE expected 404, got %d", resp.Code)
	}

	// 6. Owner deletes template -> 204
	if resp := doJSONRequest(t, application.Router, http.MethodDelete, "/api/v1/recurring-templates/"+tplID, nil, tokenA, nil); resp.Code != http.StatusNoContent {
		t.Fatalf("delete template failed (%d): %s", resp.Code, resp.Body.String())
	}
}
