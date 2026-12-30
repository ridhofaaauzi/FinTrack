package infrastructure

import (
	"context"
	"encoding/base64"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
)

func TestReceiptScanner_ScanSuccessAndCategoryMatch(t *testing.T) {
	foodID := uuid.New()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("x-goog-api-key") != "test-key" {
			t.Errorf("expected x-goog-api-key header, got %q", r.Header.Get("x-goog-api-key"))
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"candidates": [{
				"content": {
					"parts": [{
						"text": "{\"transaction_type\":\"expense\",\"amount\":45000,\"admin_fee\":2500,\"occurred_date\":\"2026-12-30\",\"payment_method\":\"qris\",\"description\":\"Kopi Kenangan - Latte\",\"suggested_category_name\":\"Food & Beverage\",\"confidence\":\"high\"}"
					}]
				}
			}]
		}`))
	}))
	defer server.Close()

	scanner := NewReceiptScanner("test-key", "gemini-3.5-flash-lite")
	scanner.baseURL = server.URL

	sampleImg := base64.StdEncoding.EncodeToString([]byte("fake-jpeg-bytes"))
	res, err := scanner.Scan(context.Background(), sampleImg, "image/jpeg", []ActiveCategoryOption{
		{ID: foodID, Name: "Food & Beverage", CategoryType: "expense"},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if res.Amount != 45000 || res.AdminFee != 2500 {
		t.Fatalf("expected amount=45000 admin_fee=2500, got %d / %d", res.Amount, res.AdminFee)
	}
	if res.PaymentMethod != "qris" || res.OccurredDate != "2026-12-30" {
		t.Fatalf("unexpected method/date: %s / %s", res.PaymentMethod, res.OccurredDate)
	}
	if res.CategoryID == nil || *res.CategoryID != foodID {
		t.Fatalf("expected matched category ID %s, got %v", foodID, res.CategoryID)
	}
}

func TestReceiptScanner_ValidationAndRateLimit(t *testing.T) {
	unconfigured := NewReceiptScanner("", "")
	if _, err := unconfigured.Scan(context.Background(), "abc", "image/jpeg", nil); !errors.Is(err, ErrScannerNotConfigured) {
		t.Fatalf("expected ErrScannerNotConfigured, got %v", err)
	}

	rateLimitedServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer rateLimitedServer.Close()

	scanner := NewReceiptScanner("test-key", "gemini-3.5-flash-lite")
	scanner.baseURL = rateLimitedServer.URL

	if _, err := scanner.Scan(context.Background(), "abc", "application/pdf", nil); !errors.Is(err, ErrInvalidReceiptImage) {
		t.Fatalf("expected ErrInvalidReceiptImage for pdf, got %v", err)
	}

	sampleImg := base64.StdEncoding.EncodeToString([]byte("fake-png"))
	if _, err := scanner.Scan(context.Background(), sampleImg, "image/png", nil); !errors.Is(err, ErrScannerRateLimited) {
		t.Fatalf("expected ErrScannerRateLimited, got %v", err)
	}
}
