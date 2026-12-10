package httpx

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDecodeStrictJSON(t *testing.T) {
	type payload struct {
		Name string `json:"name"`
	}

	t.Run("accepts valid single JSON object", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"name":"FinTrack"}`))
		var p payload
		if err := DecodeStrictJSON(req, &p); err != nil || p.Name != "FinTrack" {
			t.Fatalf("expected valid decode, got p=%+v err=%v", p, err)
		}
	})

	t.Run("rejects unknown fields (mass assignment protection)", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"name":"FinTrack","is_admin":true}`))
		var p payload
		if err := DecodeStrictJSON(req, &p); err == nil {
			t.Fatal("expected unknown field to be rejected")
		}
	})

	t.Run("rejects trailing JSON data", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"name":"FinTrack"}{"extra":1}`))
		var p payload
		if err := DecodeStrictJSON(req, &p); err == nil {
			t.Fatal("expected trailing JSON to be rejected")
		}
	})
}
