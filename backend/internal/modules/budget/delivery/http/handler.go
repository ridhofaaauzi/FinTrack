package http

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"fintrack/backend/internal/middleware"
	"fintrack/backend/internal/modules/budget/application"
	"fintrack/backend/internal/modules/budget/domain"
	"fintrack/backend/internal/platform/httpx"
)

type Handler struct {
	service *application.Service
}

func NewHandler(service *application.Service) *Handler {
	return &Handler{service: service}
}

type allocationRequest struct {
	AllocationType string `json:"allocation_type"`
	Name           string `json:"name"`
	Amount         int64  `json:"amount"`
	IsActive       *bool  `json:"is_active"`
}

type upsertPlanRequest struct {
	PlannedIncome    int64               `json:"planned_income"`
	CalculationBasis string              `json:"calculation_basis"`
	Confirm          bool                `json:"confirm"`
	Allocations      []allocationRequest `json:"allocations"`
}

type categoryBudgetItemRequest struct {
	CategoryID              string `json:"category_id"`
	LimitAmount             int64  `json:"limit_amount"`
	WarningThresholdPercent int    `json:"warning_threshold_percent"`
}

type replaceCategoryBudgetsRequest struct {
	Items []categoryBudgetItemRequest `json:"items"`
}

func (h *Handler) GetCurrentPeriod(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	detail, err := h.service.GetCurrentPeriod(r.Context(), userID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, detail)
}

func (h *Handler) ListPeriods(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	periods, err := h.service.ListPeriods(r.Context(), userID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"budget_periods": periods})
}

func (h *Handler) GetPeriodPlan(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	periodID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid budget period ID.", reqID)
		return
	}

	detail, err := h.service.GetPeriodPlan(r.Context(), userID, periodID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, detail)
}

func (h *Handler) UpsertPeriodPlan(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	periodID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid budget period ID.", reqID)
		return
	}

	var req upsertPlanRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	allocs := make([]domain.AllocationDraft, 0, len(req.Allocations))
	for _, a := range req.Allocations {
		active := true
		if a.IsActive != nil {
			active = *a.IsActive
		}
		allocs = append(allocs, domain.AllocationDraft{
			AllocationType: a.AllocationType,
			Name:           a.Name,
			Amount:         a.Amount,
			IsActive:       active,
		})
	}

	detail, err := h.service.UpsertPeriodPlan(r.Context(), userID, periodID, application.UpsertPlanInput{
		PlannedIncome:    req.PlannedIncome,
		CalculationBasis: req.CalculationBasis,
		Confirm:          req.Confirm,
		Allocations:      allocs,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, detail)
}

func (h *Handler) GetCategoryBudgets(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	periodID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid budget period ID.", reqID)
		return
	}

	summary, err := h.service.GetCategoryBudgets(r.Context(), userID, periodID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, summary)
}

func (h *Handler) ReplaceCategoryBudgets(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	periodID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid budget period ID.", reqID)
		return
	}

	var req replaceCategoryBudgetsRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	drafts := make([]domain.CategoryBudgetDraft, 0, len(req.Items))
	for _, it := range req.Items {
		catID, parseErr := uuid.Parse(it.CategoryID)
		if parseErr != nil {
			httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid category_id UUID.", reqID)
			return
		}
		drafts = append(drafts, domain.CategoryBudgetDraft{
			CategoryID:              catID,
			LimitAmount:             it.LimitAmount,
			WarningThresholdPercent: it.WarningThresholdPercent,
		})
	}

	summary, err := h.service.ReplaceCategoryBudgets(r.Context(), userID, periodID, drafts)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, summary)
}

func (h *Handler) handleError(w http.ResponseWriter, reqID string, err error) {
	switch {
	case errors.Is(err, domain.ErrPaydayNotConfigured),
		errors.Is(err, domain.ErrInvalidPaydayDay),
		errors.Is(err, domain.ErrInvalidPeriodBounds),
		errors.Is(err, domain.ErrInvalidRemainingDays),
		errors.Is(err, domain.ErrInvalidAmount),
		errors.Is(err, domain.ErrInvalidBasis),
		errors.Is(err, domain.ErrInvalidAllocationType),
		errors.Is(err, domain.ErrInvalidAllocationName),
		errors.Is(err, domain.ErrInvalidCategoryBudgetLimit),
		errors.Is(err, domain.ErrInvalidWarningThreshold),
		errors.Is(err, domain.ErrDuplicateCategoryBudget),
		errors.Is(err, domain.ErrInvalidExpenseCategory):
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
	case errors.Is(err, domain.ErrPeriodClosed):
		httpx.Error(w, http.StatusConflict, "PERIOD_CLOSED", err.Error(), reqID)
	case errors.Is(err, domain.ErrPeriodNotFound),
		errors.Is(err, domain.ErrPlanNotFound):
		httpx.Error(w, http.StatusNotFound, "NOT_FOUND", err.Error(), reqID)
	default:
		httpx.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "An internal error occurred.", reqID)
	}
}
