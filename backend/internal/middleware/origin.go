package middleware

import (
	"net/http"
	"strings"

	"fintrack/backend/internal/platform/httpx"
)

// RequireTrustedOrigin mitigates cross-site CSRF on cookie-authenticated endpoints
// (such as /auth/refresh and /auth/logout when SameSite=None is used in production).
// Requests without an Origin header (e.g. non-browser clients or same-origin calls) are allowed;
// requests with an Origin header must match an entry in allowedOrigins.
func RequireTrustedOrigin(allowedOrigins []string) func(http.Handler) http.Handler {
	allowed := make(map[string]struct{}, len(allowedOrigins))
	for _, o := range allowedOrigins {
		if trimmed := strings.TrimRight(strings.TrimSpace(o), "/"); trimmed != "" {
			allowed[strings.ToLower(trimmed)] = struct{}{}
		}
	}

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			origin := strings.TrimRight(strings.TrimSpace(r.Header.Get("Origin")), "/")
			if origin != "" {
				if _, ok := allowed[strings.ToLower(origin)]; !ok {
					reqID := GetRequestID(r.Context())
					httpx.Error(w, http.StatusForbidden, "FORBIDDEN_ORIGIN", "Untrusted request origin.", reqID)
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}
