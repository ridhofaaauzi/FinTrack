package middleware

import (
	"context"
	"net/http"
	"strings"

	"github.com/google/uuid"

	"fintrack/backend/internal/platform/httpx"
)

const UserIDKey ctxKey = "user_id"

// TokenVerifier validates a bearer access token and returns the authenticated user ID.
type TokenVerifier interface {
	VerifyAccessToken(tokenString string) (uuid.UUID, error)
}

func Auth(verifier TokenVerifier) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			reqID := GetRequestID(r.Context())
			authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
			if authHeader == "" {
				httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
				return
			}

			parts := strings.SplitN(authHeader, " ", 2)
			if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || strings.TrimSpace(parts[1]) == "" {
				httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Invalid authorization header.", reqID)
				return
			}

			userID, err := verifier.VerifyAccessToken(strings.TrimSpace(parts[1]))
			if err != nil {
				httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Invalid or expired access token.", reqID)
				return
			}

			ctx := context.WithValue(r.Context(), UserIDKey, userID)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func GetUserID(ctx context.Context) (uuid.UUID, bool) {
	id, ok := ctx.Value(UserIDKey).(uuid.UUID)
	return id, ok
}
