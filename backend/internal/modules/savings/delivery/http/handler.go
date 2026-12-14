package http

import (
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"fintrack/backend/internal/middleware"
	"fintrack/backend/internal/modules/savings/application"
	"fintrack/backend/internal/modules/savings/domain"
	"fintrack/backend/internal/platform/httpx"
)

type Handler struct {
	service *application.Service
}

func NewHandler(service *application.Service) *Handler {
	return &Handler{service: service}
}

type createGoalRequest struct {
	Name                  string  `json:"name"`
	InstrumentType        string  `json:"instrument_type"`
	PlatformName          *string `json:"platform_name"`
	TargetAmount          int64   `json:"target_amount"`
	CurrentEstimatedValue *int64  `json:"current_estimated_value"`
	TargetDate            *string `json:"target_date"`
}

type updateGoalRequest struct {
	Name                  *string `json:"name"`
	InstrumentType        *string `json:"instrument_type"`
	PlatformName          *string `json:"platform_name"`
	TargetAmount          *int64  `json:"target_amount"`
	CurrentEstimatedValue *int64  `json:"current_estimated_value"`
	TargetDate            *string `json:"target_date"`
	Status                *string `json:"status"`
}

type addContributionRequest struct {
	ContributionType string  `json:"contribution_type"`
	Amount           int64   `json:"amount"`
	ContributionDate string  `json:"contribution_date"`
	Note             *string `json:"note"`
}

func (h *Handler) ListGoals(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	includeArchived := strings.EqualFold(r.URL.Query().Get("include_archived"), "true")
	overview, err := h.service.ListGoals(r.Context(), userID, includeArchived)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, overview)
}

func (h *Handler) CreateGoal(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	var req createGoalRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	goal, err := h.service.CreateGoal(r.Context(), application.CreateGoalInput{
		UserID:                userID,
		Name:                  req.Name,
		InstrumentType:        req.InstrumentType,
		PlatformName:          req.PlatformName,
		TargetAmount:          req.TargetAmount,
		CurrentEstimatedValue: req.CurrentEstimatedValue,
		TargetDate:            req.TargetDate,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusCreated, map[string]any{"goal": goal})
}

func (h *Handler) GetGoalDetail(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	goalID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid savings goal ID.", reqID)
		return
	}

	detail, err := h.service.GetGoalDetail(r.Context(), userID, goalID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, detail)
}

func (h *Handler) UpdateGoal(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	goalID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid savings goal ID.", reqID)
		return
	}

	var req updateGoalRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	goal, err := h.service.UpdateGoal(r.Context(), application.UpdateGoalInput{
		UserID:                userID,
		GoalID:                goalID,
		Name:                  req.Name,
		InstrumentType:        req.InstrumentType,
		PlatformName:          req.PlatformName,
		TargetAmount:          req.TargetAmount,
		CurrentEstimatedValue: req.CurrentEstimatedValue,
		TargetDate:            req.TargetDate,
		Status:                req.Status,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"goal": goal})
}

func (h *Handler) AddContribution(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	goalID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid savings goal ID.", reqID)
		return
	}

	var req addContributionRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	contrib, goal, err := h.service.AddContribution(r.Context(), application.AddContributionInput{
		UserID:           userID,
		GoalID:           goalID,
		ContributionType: req.ContributionType,
		Amount:           req.Amount,
		ContributionDate: req.ContributionDate,
		Note:             req.Note,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusCreated, map[string]any{
		"contribution": contrib,
		"goal":         goal,
	})
}

func (h *Handler) DeleteContribution(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	goalID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid savings goal ID.", reqID)
		return
	}

	contribID, err := uuid.Parse(chi.URLParam(r, "contribution_id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid contribution ID.", reqID)
		return
	}

	goal, err := h.service.DeleteContribution(r.Context(), userID, goalID, contribID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"goal": goal})
}

func (h *Handler) handleError(w http.ResponseWriter, reqID string, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidGoalName),
		errors.Is(err, domain.ErrInvalidInstrument),
		errors.Is(err, domain.ErrInvalidPlatformName),
		errors.Is(err, domain.ErrInvalidTargetAmount),
		errors.Is(err, domain.ErrInvalidEstimatedValue),
		errors.Is(err, domain.ErrInvalidTargetDate),
		errors.Is(err, domain.ErrInvalidStatus),
		errors.Is(err, domain.ErrInvalidContributionTyp),
		errors.Is(err, domain.ErrInvalidAmount),
		errors.Is(err, domain.ErrInvalidContribDate),
		errors.Is(err, domain.ErrInvalidNote),
		errors.Is(err, domain.ErrInsufficientSavings):
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
	case errors.Is(err, domain.ErrGoalArchived):
		httpx.Error(w, http.StatusConflict, "GOAL_ARCHIVED", err.Error(), reqID)
	case errors.Is(err, domain.ErrGoalNotFound),
		errors.Is(err, domain.ErrContributionNotFound):
		httpx.Error(w, http.StatusNotFound, "NOT_FOUND", err.Error(), reqID)
	default:
		httpx.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "An internal error occurred.", reqID)
	}
}
