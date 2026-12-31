package http

import (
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
	PayScheme          string  `json:"pay_scheme"`
	DailyRate          int64   `json:"daily_rate"`
	OvertimeHourlyRate int64   `json:"overtime_hourly_rate"`
	TargetWorkDays     *int16  `json:"target_work_days"`
	WorkDaysSchedule   string  `json:"work_days_schedule"`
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
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	profile, err := h.service.UpdateProfile(r.Context(), userID, application.UpdateProfileInput{
		CurrencyCode:       req.CurrencyCode,
		Timezone:           req.Timezone,
		PaydayDay:          req.PaydayDay,
		NextPaydayOverride: req.NextPaydayOverride,
		OpeningBalance:     req.OpeningBalance,
		PayScheme:          req.PayScheme,
		DailyRate:          req.DailyRate,
		OvertimeHourlyRate: req.OvertimeHourlyRate,
		TargetWorkDays:     req.TargetWorkDays,
		WorkDaysSchedule:   req.WorkDaysSchedule,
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
		errors.Is(err, domain.ErrNegativeBalance),
		errors.Is(err, domain.ErrInvalidPayScheme),
		errors.Is(err, domain.ErrNegativeDailyRate),
		errors.Is(err, domain.ErrNegativeOvertimeRate),
		errors.Is(err, domain.ErrInvalidTargetWorkDays),
		errors.Is(err, domain.ErrInvalidWorkDaysSchedule):
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
	case errors.Is(err, domain.ErrProfileNotFound):
		httpx.Error(w, http.StatusNotFound, "NOT_FOUND", err.Error(), reqID)
	default:
		httpx.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "An internal error occurred.", reqID)
	}
}
