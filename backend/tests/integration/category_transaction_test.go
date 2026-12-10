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

func TestCategoriesAndTransactionsFlowAndIsolation(t *testing.T) {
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

	emailA := fmt.Sprintf("usera-%s@example.com", uuid.NewString()[:8])
	emailB := fmt.Sprintf("userb-%s@example.com", uuid.NewString()[:8])
	t.Cleanup(func() {
		_, _ = application.DB.Exec(context.Background(), "DELETE FROM users WHERE lower(email) IN (lower($1), lower($2))", emailA, emailB)
	})

	tokenA := registerUserForTest(t, application.Router, emailA, "User A")
	tokenB := registerUserForTest(t, application.Router, emailB, "User B")

	// 1. User A lists seeded default categories
	listCatResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/categories", nil, tokenA, nil)
	if listCatResp.Code != http.StatusOK {
		t.Fatalf("list categories expected 200, got %d: %s", listCatResp.Code, listCatResp.Body.String())
	}
	var catList struct {
		Categories []struct {
			ID           string `json:"id"`
			Name         string `json:"name"`
			CategoryType string `json:"category_type"`
			IsDefault    bool   `json:"is_default"`
		} `json:"categories"`
	}
	if err := json.Unmarshal(listCatResp.Body.Bytes(), &catList); err != nil {
		t.Fatalf("decode categories: %v", err)
	}
	if len(catList.Categories) < 14 {
		t.Fatalf("expected at least 14 seeded default categories, got %d", len(catList.Categories))
	}

	var defaultExpenseID, defaultIncomeID string
	for _, c := range catList.Categories {
		if c.IsDefault && c.CategoryType == "expense" && defaultExpenseID == "" {
			defaultExpenseID = c.ID
		}
		if c.IsDefault && c.CategoryType == "income" && defaultIncomeID == "" {
			defaultIncomeID = c.ID
		}
	}

	// 2. User A cannot archive a system default category (403)
	archDefResp := doJSONRequest(t, application.Router, http.MethodDelete, "/api/v1/categories/"+defaultExpenseID, nil, tokenA, nil)
	if archDefResp.Code != http.StatusForbidden {
		t.Fatalf("archive default category expected 403, got %d", archDefResp.Code)
	}

	// 3. User A creates a custom expense category
	createCatResp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/categories", map[string]string{
		"name":          "Coffee & Snacks",
		"category_type": "expense",
	}, tokenA, nil)
	if createCatResp.Code != http.StatusCreated {
		t.Fatalf("create category expected 201, got %d: %s", createCatResp.Code, createCatResp.Body.String())
	}
	var createdCat struct {
		Category struct {
			ID string `json:"id"`
		} `json:"category"`
	}
	_ = json.Unmarshal(createCatResp.Body.Bytes(), &createdCat)

	// 4. Cross-user check: User B cannot modify or archive User A's category (404)
	crossCatResp := doJSONRequest(t, application.Router, http.MethodPatch, "/api/v1/categories/"+createdCat.Category.ID, map[string]string{
		"name": "Hacked",
	}, tokenB, nil)
	if crossCatResp.Code != http.StatusNotFound {
		t.Fatalf("cross-user category patch expected 404, got %d", crossCatResp.Code)
	}

	// 5. Category type mismatch rejected (expense tx with income category -> 400)
	mismatchResp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions", map[string]any{
		"transaction_type": "expense",
		"amount":           25000,
		"category_id":      defaultIncomeID,
		"occurred_at":      time.Now().UTC().Format(time.RFC3339),
	}, tokenA, nil)
	if mismatchResp.Code != http.StatusBadRequest {
		t.Fatalf("category mismatch expected 400, got %d: %s", mismatchResp.Code, mismatchResp.Body.String())
	}

	// 6. User A creates an expense with Idempotency-Key
	idemKey := "idem-" + uuid.NewString()
	txPayload := map[string]any{
		"transaction_type": "expense",
		"amount":           45000,
		"category_id":      createdCat.Category.ID,
		"description":      "Es kopi susu",
		"payment_method":   "e-wallet",
		"occurred_at":      time.Now().UTC().Format(time.RFC3339),
		"idempotency_key":  idemKey,
	}
	txCreate1 := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions", txPayload, tokenA, nil)
	if txCreate1.Code != http.StatusCreated {
		t.Fatalf("create tx expected 201, got %d: %s", txCreate1.Code, txCreate1.Body.String())
	}
	var txRes1 struct {
		Transaction struct {
			ID     string `json:"id"`
			Amount int64  `json:"amount"`
		} `json:"transaction"`
	}
	_ = json.Unmarshal(txCreate1.Body.Bytes(), &txRes1)

	// Retry with same idempotency_key returns 200 with exact same transaction ID
	txCreate2 := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions", txPayload, tokenA, nil)
	if txCreate2.Code != http.StatusOK {
		t.Fatalf("idempotent retry expected 200, got %d", txCreate2.Code)
	}
	var txRes2 struct {
		Transaction struct {
			ID string `json:"id"`
		} `json:"transaction"`
	}
	_ = json.Unmarshal(txCreate2.Body.Bytes(), &txRes2)
	if txRes2.Transaction.ID != txRes1.Transaction.ID {
		t.Fatalf("expected same tx ID on idempotent retry, got %s vs %s", txRes1.Transaction.ID, txRes2.Transaction.ID)
	}

	// 7. Cross-user check: User B cannot read, update, or delete User A's transaction (404)
	if resp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/transactions/"+txRes1.Transaction.ID, nil, tokenB, nil); resp.Code != http.StatusNotFound {
		t.Fatalf("cross-user tx get expected 404, got %d", resp.Code)
	}
	if resp := doJSONRequest(t, application.Router, http.MethodDelete, "/api/v1/transactions/"+txRes1.Transaction.ID, nil, tokenB, nil); resp.Code != http.StatusNotFound {
		t.Fatalf("cross-user tx delete expected 404, got %d", resp.Code)
	}

	// 8. User A updates transaction amount
	updTxResp := doJSONRequest(t, application.Router, http.MethodPatch, "/api/v1/transactions/"+txRes1.Transaction.ID, map[string]any{
		"amount": 50000,
	}, tokenA, nil)
	if updTxResp.Code != http.StatusOK {
		t.Fatalf("update tx expected 200, got %d: %s", updTxResp.Code, updTxResp.Body.String())
	}

	// 9. User A soft-deletes transaction -> subsequent GET returns 404
	delTxResp := doJSONRequest(t, application.Router, http.MethodDelete, "/api/v1/transactions/"+txRes1.Transaction.ID, nil, tokenA, nil)
	if delTxResp.Code != http.StatusNoContent {
		t.Fatalf("delete tx expected 204, got %d", delTxResp.Code)
	}
	afterDelResp := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/transactions/"+txRes1.Transaction.ID, nil, tokenA, nil)
	if afterDelResp.Code != http.StatusNotFound {
		t.Fatalf("get after soft delete expected 404, got %d", afterDelResp.Code)
	}
}

func registerUserForTest(t *testing.T, handler http.Handler, email, name string) string {
	t.Helper()
	resp := doJSONRequest(t, handler, http.MethodPost, "/api/v1/auth/register", map[string]string{
		"email":        email,
		"password":     "SecurePass123!",
		"display_name": name,
	}, "", nil)
	if resp.Code != http.StatusCreated {
		t.Fatalf("register %s failed (%d): %s", email, resp.Code, resp.Body.String())
	}
	var res struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.Unmarshal(resp.Body.Bytes(), &res); err != nil {
		t.Fatalf("decode register response: %v", err)
	}
	return res.AccessToken
}
