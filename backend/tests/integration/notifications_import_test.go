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

func TestNotificationsAndBatchImportFlow(t *testing.T) {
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

	emailA := fmt.Sprintf("notif-a-%s@example.com", uuid.NewString()[:8])
	emailB := fmt.Sprintf("notif-b-%s@example.com", uuid.NewString()[:8])
	t.Cleanup(func() {
		_, _ = application.DB.Exec(context.Background(), "DELETE FROM users WHERE lower(email) IN (lower($1), lower($2))", emailA, emailB)
	})

	tokenA := registerUserForTest(t, application.Router, emailA, "Notif User A")
	tokenB := registerUserForTest(t, application.Router, emailB, "Notif User B")

	// Setup profile
	if resp := doJSONRequest(t, application.Router, http.MethodPut, "/api/v1/financial-profile", map[string]any{
		"currency_code":   "IDR",
		"timezone":        "Asia/Jakarta",
		"payday_day":      25,
		"opening_balance": 1000000,
	}, tokenA, nil); resp.Code != http.StatusOK {
		t.Fatalf("update profile failed (%d): %s", resp.Code, resp.Body.String())
	}

	// 1. Trigger a recurring_due_soon alert by creating a template due tomorrow
	loc, _ := time.LoadLocation("Asia/Jakarta")
	tomorrowStr := time.Now().In(loc).AddDate(0, 0, 1).Format("2006-01-02")
	if resp := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/recurring-templates", map[string]any{
		"transaction_type": "expense",
		"amount":           350000,
		"description":      "Tagihan Internet",
		"frequency":        "monthly",
		"next_run_date":    tomorrowStr,
	}, tokenA, nil); resp.Code != http.StatusCreated {
		t.Fatalf("create recurring failed (%d): %s", resp.Code, resp.Body.String())
	}

	// 2. Fetch notifications twice -> should create 1 alert and NOT duplicate on second call
	nResp1 := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/notifications", nil, tokenA, nil)
	if nResp1.Code != http.StatusOK {
		t.Fatalf("list notifications failed (%d): %s", nResp1.Code, nResp1.Body.String())
	}
	var list1 struct {
		UnreadCount   int `json:"unread_count"`
		Notifications []struct {
			ID               string `json:"id"`
			NotificationType string `json:"notification_type"`
			IsRead           bool   `json:"is_read"`
		} `json:"notifications"`
	}
	_ = json.Unmarshal(nResp1.Body.Bytes(), &list1)
	if list1.UnreadCount != 1 || len(list1.Notifications) != 1 || list1.Notifications[0].NotificationType != "recurring_due_soon" {
		t.Fatalf("unexpected notifications list1: %+v", list1)
	}
	notifID := list1.Notifications[0].ID

	nResp2 := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/notifications", nil, tokenA, nil)
	var list2 struct {
		UnreadCount int `json:"unread_count"`
	}
	_ = json.Unmarshal(nResp2.Body.Bytes(), &list2)
	if list2.UnreadCount != 1 {
		t.Fatalf("expected deduplicated unread_count=1, got %d", list2.UnreadCount)
	}

	// 3. Cross-user IDOR: User B cannot mark User A's notification read
	if resp := doJSONRequest(t, application.Router, http.MethodPatch, "/api/v1/notifications/"+notifID+"/read", nil, tokenB, nil); resp.Code != http.StatusNotFound {
		t.Fatalf("IDOR mark read expected 404, got %d", resp.Code)
	}

	// 4. Mark read & read-all
	if resp := doJSONRequest(t, application.Router, http.MethodPatch, "/api/v1/notifications/"+notifID+"/read", nil, tokenA, nil); resp.Code != http.StatusOK {
		t.Fatalf("mark read failed (%d): %s", resp.Code, resp.Body.String())
	}
	nResp3 := doJSONRequest(t, application.Router, http.MethodGet, "/api/v1/notifications?unread_only=true", nil, tokenA, nil)
	var list3 struct {
		UnreadCount int `json:"unread_count"`
	}
	_ = json.Unmarshal(nResp3.Body.Bytes(), &list3)
	if list3.UnreadCount != 0 {
		t.Fatalf("expected unread_count=0 after mark read, got %d", list3.UnreadCount)
	}

	// 5. Batch CSV import with idempotency dedup
	nowISO := time.Now().UTC().Format(time.RFC3339)
	batchBody := map[string]any{
		"transactions": []map[string]any{
			{
				"transaction_type": "expense",
				"amount":           45000,
				"description":      "Kopi Pagi CSV",
				"occurred_at":      nowISO,
				"payment_method":   "qris",
				"idempotency_key":  "csv-row-1",
			},
			{
				"transaction_type": "income",
				"amount":           500000,
				"description":      "Freelance CSV",
				"occurred_at":      nowISO,
				"idempotency_key":  "csv-row-2",
			},
		},
	}

	imp1 := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions/import", batchBody, tokenA, nil)
	if imp1.Code != http.StatusCreated {
		t.Fatalf("batch import 1 failed (%d): %s", imp1.Code, imp1.Body.String())
	}
	var impRes struct {
		ImportedCount int `json:"imported_count"`
		SkippedCount  int `json:"skipped_count"`
	}
	_ = json.Unmarshal(imp1.Body.Bytes(), &impRes)
	if impRes.ImportedCount != 2 || impRes.SkippedCount != 0 {
		t.Fatalf("expected 2 imported 0 skipped, got %+v", impRes)
	}

	// Re-submit same batch -> 0 imported, 2 skipped
	imp2 := doJSONRequest(t, application.Router, http.MethodPost, "/api/v1/transactions/import", batchBody, tokenA, nil)
	if imp2.Code != http.StatusCreated {
		t.Fatalf("batch import 2 failed (%d): %s", imp2.Code, imp2.Body.String())
	}
	_ = json.Unmarshal(imp2.Body.Bytes(), &impRes)
	if impRes.ImportedCount != 0 || impRes.SkippedCount != 2 {
		t.Fatalf("expected 0 imported 2 skipped on duplicate batch, got %+v", impRes)
	}
}
