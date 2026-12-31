package middleware

import (
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"fintrack/backend/internal/platform/httpx"
)

const (
	rateBucketIdleTTL   = 10 * time.Minute
	rateBucketMaxEntries = 10_000
)

type rateBucket struct {
	tokens    float64
	lastCheck time.Time
}

// RateLimiter implements a bounded per-IP token bucket limiter safe behind reverse proxies.
type RateLimiter struct {
	mu          sync.Mutex
	buckets     map[string]*rateBucket
	rate        float64 // tokens per second
	capacity    float64
	lastCleanup time.Time
}

func NewRateLimiter(requestsPerMinute int, burst int) *RateLimiter {
	if requestsPerMinute <= 0 {
		requestsPerMinute = 30
	}
	if burst <= 0 {
		burst = 10
	}
	return &RateLimiter{
		buckets:     make(map[string]*rateBucket),
		rate:        float64(requestsPerMinute) / 60.0,
		capacity:    float64(burst),
		lastCleanup: time.Now(),
	}
}

func (rl *RateLimiter) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip := extractClientIP(r)
		if !rl.allow("ip:" + ip) {
			reqID := GetRequestID(r.Context())
			w.Header().Set("Retry-After", "60")
			httpx.Error(w, http.StatusTooManyRequests, "RATE_LIMITED", "Too many requests. Please try again later.", reqID)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// MiddlewareByUserOrIP rate-limits by authenticated user ID when present in context,
// falling back to client IP. Ideal for expensive AI/external API endpoints like receipt scanning.
func (rl *RateLimiter) MiddlewareByUserOrIP(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := "ip:" + extractClientIP(r)
		if userID, ok := GetUserID(r.Context()); ok {
			key = "user:" + userID.String()
		}
		if !rl.allow(key) {
			reqID := GetRequestID(r.Context())
			w.Header().Set("Retry-After", "60")
			httpx.Error(w, http.StatusTooManyRequests, "RATE_LIMITED", "Too many scan requests. Please wait a minute and try again.", reqID)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (rl *RateLimiter) allow(key string) bool {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := time.Now()
	if now.Sub(rl.lastCleanup) >= 2*time.Minute || len(rl.buckets) >= rateBucketMaxEntries {
		rl.evictStaleLocked(now)
		rl.lastCleanup = now
	}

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

func (rl *RateLimiter) evictStaleLocked(now time.Time) {
	for k, b := range rl.buckets {
		if now.Sub(b.lastCheck) > rateBucketIdleTTL {
			delete(rl.buckets, k)
		}
	}
	// Hard cap fallback if flooded by unique IPs within TTL
	if len(rl.buckets) >= rateBucketMaxEntries {
		clear(rl.buckets)
	}
}

// extractClientIP prefers the leftmost X-Forwarded-For IP (e.g. behind Render/Cloudflare proxy),
// falling back to RemoteAddr.
func extractClientIP(r *http.Request) string {
	if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
		first := strings.TrimSpace(strings.Split(xff, ",")[0])
		if ip := net.ParseIP(first); ip != nil {
			return ip.String()
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
