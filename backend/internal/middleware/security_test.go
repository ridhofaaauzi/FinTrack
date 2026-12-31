package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
)

func TestRequireTrustedOrigin(t *testing.T) {
	mw := RequireTrustedOrigin([]string{"https://fintrack.ridhofauzi543.workers.dev"})
	handler := mw(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	t.Run("allows trusted origin", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/refresh", nil)
		req.Header.Set("Origin", "https://fintrack.ridhofauzi543.workers.dev")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
	})

	t.Run("rejects untrusted cross-site origin with 403", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
		req.Header.Set("Origin", "https://evil.example.com")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected 403, got %d", rec.Code)
		}
	})

	t.Run("allows requests without Origin header", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/refresh", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
	})
}

func TestRateLimiter_UsesXForwardedFor(t *testing.T) {
	rl := NewRateLimiter(1, 1)
	handler := rl.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	// First request from IP 1.2.3.4 succeeds
	req1 := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
	req1.RemoteAddr = "10.0.0.1:12345"
	req1.Header.Set("X-Forwarded-For", "1.2.3.4, 10.0.0.1")
	rec1 := httptest.NewRecorder()
	handler.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec1.Code)
	}

	// Second immediate request from same client IP 1.2.3.4 is rate-limited
	req2 := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
	req2.RemoteAddr = "10.0.0.1:12346"
	req2.Header.Set("X-Forwarded-For", "1.2.3.4, 10.0.0.1")
	rec2 := httptest.NewRecorder()
	handler.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 for same IP, got %d", rec2.Code)
	}

	// Request from different client IP 5.6.7.8 behind same proxy succeeds
	req3 := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
	req3.RemoteAddr = "10.0.0.1:12347"
	req3.Header.Set("X-Forwarded-For", "5.6.7.8, 10.0.0.1")
	rec3 := httptest.NewRecorder()
	handler.ServeHTTP(rec3, req3)
	if rec3.Code != http.StatusOK {
		t.Fatalf("expected 200 for different client IP behind proxy, got %d", rec3.Code)
	}
}

func TestRateLimiter_ByUserOrIP(t *testing.T) {
	rl := NewRateLimiter(1, 1)
	handler := rl.MiddlewareByUserOrIP(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	userA := uuid.New()
	userB := uuid.New()

	// User A first scan succeeds
	req1 := httptest.NewRequest(http.MethodPost, "/api/v1/transactions/scan-receipt", nil)
	req1 = req1.WithContext(context.WithValue(req1.Context(), UserIDKey, userA))
	req1.Header.Set("X-Forwarded-For", "1.1.1.1")
	rec1 := httptest.NewRecorder()
	handler.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusOK {
		t.Fatalf("expected 200 for user A first scan, got %d", rec1.Code)
	}

	// User A second immediate scan from a DIFFERENT IP is still blocked (keyed by user ID)
	req2 := httptest.NewRequest(http.MethodPost, "/api/v1/transactions/scan-receipt", nil)
	req2 = req2.WithContext(context.WithValue(req2.Context(), UserIDKey, userA))
	req2.Header.Set("X-Forwarded-For", "2.2.2.2")
	rec2 := httptest.NewRecorder()
	handler.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 for user A second scan, got %d", rec2.Code)
	}

	// User B on the SAME shared Wi-Fi IP as User A still succeeds
	req3 := httptest.NewRequest(http.MethodPost, "/api/v1/transactions/scan-receipt", nil)
	req3 = req3.WithContext(context.WithValue(req3.Context(), UserIDKey, userB))
	req3.Header.Set("X-Forwarded-For", "1.1.1.1")
	rec3 := httptest.NewRecorder()
	handler.ServeHTTP(rec3, req3)
	if rec3.Code != http.StatusOK {
		t.Fatalf("expected 200 for user B on shared IP, got %d", rec3.Code)
	}
}
