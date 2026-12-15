package http

import (
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"fintrack/backend/internal/middleware"
	"fintrack/backend/internal/modules/recurring/application"
	"fintrack/backend/internal/modules/recurring/domain"
	"fintrack/backend/internal/platform/httpx"
)

type Handler struct {
	service *application.Service
}

func NewHandler(service *application.Service) *Handler {
	return &Handler{service: service}
}

type createTemplateRequest struct {
	CategoryID                 *string `json:"category_id"`
	TransactionType            string  `json:"transaction_type"`
	Amount                     int64   `json:"amount"`
	Description                string  `json:"description"`
	PaymentMethod              *string `json:"payment_method"`
	CountsTowardVariableBudget bool    `json:"counts_toward_variable_budget"`
	Frequency                  string  `json:"frequency"`
	DayOfMonth                 *int16  `json:"day_of_month"`
	NextRunDate                string  `json:"next_run_date"`
}

type updateTemplateRequest struct {
	CategoryID                 *string `json:"category_id"`
	Amount                     *int64  `json:"amount"`
	Description                *string `json:"description"`
	PaymentMethod              *string `json:"payment_method"`
	CountsTowardVariableBudget *bool   `json:"counts_toward_variable_budget"`
	Frequency                  *string `json:"frequency"`
	DayOfMonth                 *int16  `json:"day_of_month"`
	NextRunDate                *string `json:"next_run_date"`
	IsActive                   *bool   `json:"is_active"`
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	items, err := h.service.ListTemplates(r.Context(), userID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"templates": items})
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	var req createTemplateRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	var catID *uuid.UUID
	if req.CategoryID != nil && strings.TrimSpace(*req.CategoryID) != "" {
		parsed, err := uuid.Parse(strings.TrimSpace(*req.CategoryID))
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid category_id UUID.", reqID)
			return
		}
		catID = &parsed
	}

	tpl, err := h.service.CreateTemplate(r.Context(), application.CreateTemplateInput{
		UserID:                     userID,
		CategoryID:                 catID,
		TransactionType:            req.TransactionType,
		Amount:                     req.Amount,
		Description:                req.Description,
		PaymentMethod:              req.PaymentMethod,
		CountsTowardVariableBudget: req.CountsTowardVariableBudget,
		Frequency:                  req.Frequency,
		DayOfMonth:                 req.DayOfMonth,
		NextRunDate:                req.NextRunDate,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusCreated, map[string]any{"template": tpl})
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	templateID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid recurring template ID.", reqID)
		return
	}

	var req updateTemplateRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	in := application.UpdateTemplateInput{
		UserID:                     userID,
		TemplateID:                 templateID,
		Amount:                     req.Amount,
		Description:                req.Description,
		CountsTowardVariableBudget: req.CountsTowardVariableBudget,
		Frequency:                  req.Frequency,
		NextRunDate:                req.NextRunDate,
		IsActive:                   req.IsActive,
	}

	if req.CategoryID != nil {
		in.CategoryProvided = true
		trimmed := strings.TrimSpace(*req.CategoryID)
		if trimmed != "" {
			parsed, parseErr := uuid.Parse(trimmed)
			if parseErr != nil {
				httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid category_id UUID.", reqID)
				return
			}
			in.CategoryID = &parsed
		}
	}
	if req.PaymentMethod != nil {
		in.PaymentMethodProvided = true
		in.PaymentMethod = req.PaymentMethod
	}
	if req.DayOfMonth != nil {
		in.DayOfMonthProvided = true
		in.DayOfMonth = req.DayOfMonth
	}

	tpl, err := h.service.UpdateTemplate(r.Context(), in)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"template": tpl})
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	templateID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid recurring template ID.", reqID)
		return
	}

	if err := h.service.DeleteTemplate(r.Context(), userID, templateID); err != nil {
		h.handleError(w, reqID, err)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) GenerateNow(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	templateID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid recurring template ID.", reqID)
		return
	}

	res, err := h.service.GenerateNow(r.Context(), userID, templateID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, res)
}

func (h *Handler) ProcessDue(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	res, err := h.service.ProcessDue(r.Context(), userID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, res)
}

func (h *Handler) handleError(w http.ResponseWriter, reqID string, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidTransactionType),
		errors.Is(err, domain.ErrInvalidAmount),
		errors.Is(err, domain.ErrInvalidDescription),
		errors.Is(err, domain.ErrInvalidPaymentMethod),
		errors.Is(err, domain.ErrInvalidFrequency),
		errors.Is(err, domain.ErrInvalidDayOfMonth),
		errors.Is(err, domain.ErrInvalidNextRunDate),
		errors.Is(err, domain.ErrInvalidCategory):
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
	case errors.Is(err, domain.ErrTemplateInactive):
		httpx.Error(w, http.StatusConflict, "TEMPLATE_INACTIVE", err.Error(), reqID)
	case errors.Is(err, domain.ErrTemplateNotFound):
		httpx.Error(w, http.StatusNotFound, "NOT_FOUND", err.Error(), reqID)
	default:
		httpx.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "An internal error occurred.", reqID)
	}
}
