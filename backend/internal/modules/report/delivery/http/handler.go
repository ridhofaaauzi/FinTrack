package http

import (
	"errors"
	"net/http"
	"strings"

	"github.com/google/uuid"

	"fintrack/backend/internal/middleware"
	budgetDomain "fintrack/backend/internal/modules/budget/domain"
	"fintrack/backend/internal/modules/report/application"
	"fintrack/backend/internal/modules/report/domain"
	"fintrack/backend/internal/platform/httpx"
)

type Handler struct {
	service *application.Service
}

func NewHandler(service *application.Service) *Handler {
	return &Handler{service: service}
}

func (h *Handler) GetDashboard(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	resp, err := h.service.GetDashboard(r.Context(), userID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, resp)
}

func (h *Handler) GetSummary(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	rangeInput, err := parseRangeInput(r)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
		return
	}

	resp, err := h.service.GetSummaryReport(r.Context(), userID, rangeInput)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, resp)
}

func (h *Handler) GetExpensesByCategory(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	rangeInput, err := parseRangeInput(r)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
		return
	}

	resp, err := h.service.GetExpensesByCategoryReport(r.Context(), userID, rangeInput)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, resp)
}

func (h *Handler) GetTrends(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	rangeInput, err := parseRangeInput(r)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
		return
	}
	granularity := strings.TrimSpace(r.URL.Query().Get("granularity"))

	resp, err := h.service.GetTrendsReport(r.Context(), userID, granularity, rangeInput)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, resp)
}

func (h *Handler) GetOverview(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	rangeInput, err := parseRangeInput(r)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
		return
	}
	granularity := strings.TrimSpace(r.URL.Query().Get("granularity"))

	resp, err := h.service.GetOverviewReport(r.Context(), userID, granularity, rangeInput)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, resp)
}

func parseRangeInput(r *http.Request) (application.ReportRangeInput, error) {
	q := r.URL.Query()
	in := application.ReportRangeInput{
		Mode:  strings.TrimSpace(q.Get("mode")),
		Month: strings.TrimSpace(q.Get("month")),
		From:  strings.TrimSpace(q.Get("from")),
		To:    strings.TrimSpace(q.Get("to")),
	}
	if pid := strings.TrimSpace(q.Get("period_id")); pid != "" {
		id, err := uuid.Parse(pid)
		if err != nil {
			return application.ReportRangeInput{}, errors.New("invalid period_id parameter")
		}
		in.PeriodID = &id
	}
	return in, nil
}

func (h *Handler) handleError(w http.ResponseWriter, reqID string, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidReportMode),
		errors.Is(err, domain.ErrInvalidGranularity),
		errors.Is(err, domain.ErrInvalidMonth),
		errors.Is(err, domain.ErrInvalidDateRange),
		errors.Is(err, budgetDomain.ErrPaydayNotConfigured):
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
	case errors.Is(err, budgetDomain.ErrPeriodNotFound):
		httpx.Error(w, http.StatusNotFound, "NOT_FOUND", err.Error(), reqID)
	default:
		httpx.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "An internal error occurred.", reqID)
	}
}
