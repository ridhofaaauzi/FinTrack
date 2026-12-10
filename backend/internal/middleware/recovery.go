package middleware

import (
	"log/slog"
	"net/http"

	"fintrack/backend/internal/platform/httpx"
)

func Recovery(log *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			defer func() {
				if rec := recover(); rec != nil {
					reqID := GetRequestID(r.Context())
					log.Error("panic recovered",
						slog.Any("panic", rec),
						slog.String("request_id", reqID),
						slog.String("path", r.URL.Path),
					)
					httpx.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "An internal error occurred.", reqID)
				}
			}()
			next.ServeHTTP(w, r)
		})
	}
}
