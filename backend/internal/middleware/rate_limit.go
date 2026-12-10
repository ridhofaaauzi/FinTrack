package middleware

import (
	"net"
	"net/http"
	"sync"
	"time"

	"fintrack/backend/internal/platform/httpx"
)

type rateBucket struct {
	tokens    float64
	lastCheck time.Time
}

// RateLimiter implements a simple per-IP token bucket limiter for sensitive endpoints.
type RateLimiter struct {
	mu       sync.Mutex
	buckets  map[string]*rateBucket
	rate     float64 // tokens per second
	capacity float64
}

func NewRateLimiter(requestsPerMinute int, burst int) *RateLimiter {
	if requestsPerMinute <= 0 {
		requestsPerMinute = 30
	}
	if burst <= 0 {
		burst = 10
	}
	return &RateLimiter{
		buckets:  make(map[string]*rateBucket),
		rate:     float64(requestsPerMinute) / 60.0,
		capacity: float64(burst),
	}
}

func (rl *RateLimiter) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip := extractIP(r)
		if !rl.allow(ip) {
			reqID := GetRequestID(r.Context())
			w.Header().Set("Retry-After", "60")
			httpx.Error(w, http.StatusTooManyRequests, "RATE_LIMITED", "Too many requests. Please try again later.", reqID)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (rl *RateLimiter) allow(key string) bool {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := time.Now()
	b, ok := rl.buckets[key]
	if !ok {
		rl.buckets[key] = &rateBucket{
			tokens:    rl.capacity - 1,
			lastCheck: now,
		}
		return true
	}

	elapsed := now.Sub(b.lastCheck).Seconds()
	b.lastCheck = now
	b.tokens += elapsed * rl.rate
	if b.tokens > rl.capacity {
		b.tokens = rl.capacity
	}
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}

func extractIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
