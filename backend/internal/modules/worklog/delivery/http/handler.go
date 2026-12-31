package http

import (
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"fintrack/backend/internal/middleware"
	"fintrack/backend/internal/modules/worklog/application"
	"fintrack/backend/internal/modules/worklog/domain"
	"fintrack/backend/internal/platform/httpx"
)

type Handler struct {
	service *application.Service
}

func NewHandler(service *application.Service) *Handler {
	return &Handler{service: service}
}

func (h *Handler) GetSummary(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	var periodID *uuid.UUID
	if raw := strings.TrimSpace(r.URL.Query().Get("period_id")); raw != "" {
		parsed, err := uuid.Parse(raw)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid period_id UUID.", reqID)
			return
		}
		periodID = &parsed
	}

	summary, err := h.service.GetSummary(r.Context(), userID, application.SummaryFilter{
		PeriodID:  periodID,
		Month:     strings.TrimSpace(r.URL.Query().Get("month")),
		StartDate: strings.TrimSpace(r.URL.Query().Get("start_date")),
		EndDate:   strings.TrimSpace(r.URL.Query().Get("end_date")),
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, summary)
}

type upsertWorkLogRequest struct {
	AttendanceStatus string  `json:"attendance_status"`
	DailyRate        *int64  `json:"daily_rate"`
	OvertimeMinutes  int     `json:"overtime_minutes"`
	OvertimeAmount   *int64  `json:"overtime_amount"`
	Note             *string `json:"note"`
}

func (h *Handler) UpsertLog(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	workDate := chi.URLParam(r, "date")
	var req upsertWorkLogRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	log, err := h.service.UpsertLog(r.Context(), userID, application.UpsertLogInput{
		WorkDate:         workDate,
		AttendanceStatus: req.AttendanceStatus,
		DailyRate:        req.DailyRate,
		OvertimeMinutes:  req.OvertimeMinutes,
		OvertimeAmount:   req.OvertimeAmount,
		Note:             req.Note,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"work_log": log})
}

type batchUpsertWorkLogsRequest struct {
	Dates            []string `json:"dates"`
	AttendanceStatus string   `json:"attendance_status"`
	SkipExisting     *bool    `json:"skip_existing"`
}

func (h *Handler) BatchUpsertLogs(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	var req batchUpsertWorkLogsRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	skipExisting := true
	if req.SkipExisting != nil {
		skipExisting = *req.SkipExisting
	}

	savedCount, err := h.service.BatchUpsertLogs(r.Context(), userID, application.BatchUpsertInput{
		Dates:            req.Dates,
		AttendanceStatus: req.AttendanceStatus,
		SkipExisting:     skipExisting,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"saved_count": savedCount})
}

func (h *Handler) DeleteLog(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	workDate := chi.URLParam(r, "date")
	if err := h.service.DeleteLog(r.Context(), userID, workDate); err != nil {
		h.handleError(w, reqID, err)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

type settlePeriodRequest struct {
	PeriodID      *string `json:"period_id"`
	Month         string  `json:"month"`
	StartDate     string  `json:"start_date"`
	EndDate       string  `json:"end_date"`
	CategoryID    *string `json:"category_id"`
	SettledAmount *int64  `json:"settled_amount"`
	Description   string  `json:"description"`
}

func (h *Handler) SettlePeriod(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	var req settlePeriodRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	var periodID *uuid.UUID
	if req.PeriodID != nil && strings.TrimSpace(*req.PeriodID) != "" {
		parsed, err := uuid.Parse(strings.TrimSpace(*req.PeriodID))
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid period_id UUID.", reqID)
			return
		}
		periodID = &parsed
	}

	var categoryID *uuid.UUID
	if req.CategoryID != nil && strings.TrimSpace(*req.CategoryID) != "" {
		parsed, err := uuid.Parse(strings.TrimSpace(*req.CategoryID))
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid category_id UUID.", reqID)
			return
		}
		categoryID = &parsed
	}

	settlement, err := h.service.SettlePeriod(r.Context(), userID, application.SettlePeriodInput{
		PeriodID:      periodID,
		Month:         req.Month,
		StartDate:     req.StartDate,
		EndDate:       req.EndDate,
		CategoryID:    categoryID,
		SettledAmount: req.SettledAmount,
		Description:   req.Description,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusCreated, map[string]any{"settlement": settlement})
}

func (h *Handler) handleError(w http.ResponseWriter, reqID string, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidAttendanceStatus),
		errors.Is(err, domain.ErrInvalidWorkDate),
		errors.Is(err, domain.ErrInvalidOvertimeMinutes),
		errors.Is(err, domain.ErrNegativeOvertimeAmount),
		errors.Is(err, domain.ErrNegativeDailyRate),
		errors.Is(err, domain.ErrInvalidSettleAmount),
		errors.Is(err, domain.ErrInvalidIncomeCategory),
		errors.Is(err, domain.ErrInvalidBatchDates):
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
	case errors.Is(err, domain.ErrWorkLogNotFound),
		errors.Is(err, domain.ErrProfileNotFound),
		errors.Is(err, domain.ErrPeriodNotFound):
		httpx.Error(w, http.StatusNotFound, "NOT_FOUND", err.Error(), reqID)
	case errors.Is(err, domain.ErrPeriodAlreadySettled):
		httpx.Error(w, http.StatusConflict, "ALREADY_SETTLED", err.Error(), reqID)
	default:
		httpx.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "An internal error occurred.", reqID)
	}
}
