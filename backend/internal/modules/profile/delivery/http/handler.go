package http

import (
	"encoding/json"
	"errors"
	"net/http"

	"fintrack/backend/internal/middleware"
	"fintrack/backend/internal/modules/profile/application"
	"fintrack/backend/internal/modules/profile/domain"
	"fintrack/backend/internal/platform/httpx"
)

type Handler struct {
	service *application.Service
}

func NewHandler(service *application.Service) *Handler {
	return &Handler{service: service}
}

type updateProfileRequest struct {
	CurrencyCode       string  `json:"currency_code"`
	Timezone           string  `json:"timezone"`
	PaydayDay          *int16  `json:"payday_day"`
	NextPaydayOverride *string `json:"next_payday_override"`
	OpeningBalance     int64   `json:"opening_balance"`
}

func (h *Handler) GetProfile(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	profile, err := h.service.GetProfile(r.Context(), userID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"financial_profile": profile})
}

func (h *Handler) UpdateProfile(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	var req updateProfileRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	profile, err := h.service.UpdateProfile(r.Context(), userID, application.UpdateProfileInput{
		CurrencyCode:       req.CurrencyCode,
		Timezone:           req.Timezone,
		PaydayDay:          req.PaydayDay,
		NextPaydayOverride: req.NextPaydayOverride,
		OpeningBalance:     req.OpeningBalance,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"financial_profile": profile})
}

func (h *Handler) handleError(w http.ResponseWriter, reqID string, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidCurrency),
		errors.Is(err, domain.ErrInvalidTimezone),
		errors.Is(err, domain.ErrInvalidPaydayDay),
		errors.Is(err, domain.ErrInvalidPaydayOverride),
		errors.Is(err, domain.ErrPaydayRequired),
		errors.Is(err, domain.ErrNegativeBalance):
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
	case errors.Is(err, domain.ErrProfileNotFound):
		httpx.Error(w, http.StatusNotFound, "NOT_FOUND", err.Error(), reqID)
	default:
		httpx.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "An internal error occurred.", reqID)
	}
}
