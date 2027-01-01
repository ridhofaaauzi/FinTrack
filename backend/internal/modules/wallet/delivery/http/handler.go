package http

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"fintrack/backend/internal/middleware"
	"fintrack/backend/internal/modules/wallet/application"
	"fintrack/backend/internal/modules/wallet/domain"
	"fintrack/backend/internal/platform/httpx"
)

type Handler struct {
	service *application.Service
}

func NewHandler(service *application.Service) *Handler {
	return &Handler{service: service}
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	includeArchived := r.URL.Query().Get("include_archived") == "true"
	overview, err := h.service.ListOverview(r.Context(), userID, includeArchived)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, overview)
}

type createWalletRequest struct {
	Name           string `json:"name"`
	WalletType     string `json:"wallet_type"`
	OpeningBalance int64  `json:"opening_balance"`
	Color          string `json:"color"`
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	var req createWalletRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	wallet, err := h.service.Create(r.Context(), userID, application.CreateInput{
		Name:           req.Name,
		WalletType:     req.WalletType,
		OpeningBalance: req.OpeningBalance,
		Color:          req.Color,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusCreated, map[string]any{"wallet": wallet})
}

type updateWalletRequest struct {
	Name           *string `json:"name"`
	WalletType     *string `json:"wallet_type"`
	OpeningBalance *int64  `json:"opening_balance"`
	Color          *string `json:"color"`
	IsArchived     *bool   `json:"is_archived"`
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid wallet ID.", reqID)
		return
	}

	var req updateWalletRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	wallet, err := h.service.Update(r.Context(), userID, id, application.UpdateInput{
		Name:           req.Name,
		WalletType:     req.WalletType,
		OpeningBalance: req.OpeningBalance,
		Color:          req.Color,
		IsArchived:     req.IsArchived,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"wallet": wallet})
}

func (h *Handler) Archive(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid wallet ID.", reqID)
		return
	}

	wallet, err := h.service.Archive(r.Context(), userID, id)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"wallet": wallet})
}

type reconcileWalletRequest struct {
	ActualBalance int64  `json:"actual_balance"`
	Note          string `json:"note"`
}

func (h *Handler) Reconcile(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid wallet ID.", reqID)
		return
	}

	var req reconcileWalletRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	result, err := h.service.Reconcile(r.Context(), userID, id, application.ReconcileInput{
		ActualBalance: req.ActualBalance,
		Note:          req.Note,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, result)
}

func (h *Handler) handleError(w http.ResponseWriter, reqID string, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidWalletName),
		errors.Is(err, domain.ErrInvalidWalletType),
		errors.Is(err, domain.ErrInvalidWalletColor):
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
	case errors.Is(err, domain.ErrDuplicateWallet):
		httpx.Error(w, http.StatusConflict, "DUPLICATE_WALLET", err.Error(), reqID)
	case errors.Is(err, domain.ErrWalletNotFound):
		httpx.Error(w, http.StatusNotFound, "NOT_FOUND", err.Error(), reqID)
	default:
		httpx.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "An internal error occurred.", reqID)
	}
}
