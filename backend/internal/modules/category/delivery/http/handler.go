package http

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"fintrack/backend/internal/middleware"
	"fintrack/backend/internal/modules/category/application"
	"fintrack/backend/internal/modules/category/domain"
	"fintrack/backend/internal/platform/httpx"
)

type Handler struct {
	service *application.Service
}

func NewHandler(service *application.Service) *Handler {
	return &Handler{service: service}
}

type createCategoryRequest struct {
	Name         string `json:"name"`
	CategoryType string `json:"category_type"`
}

type updateCategoryRequest struct {
	Name string `json:"name"`
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	catType := strings.TrimSpace(r.URL.Query().Get("type"))
	includeArchived := strings.EqualFold(r.URL.Query().Get("include_archived"), "true")

	categories, err := h.service.List(r.Context(), userID, catType, includeArchived)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"categories": categories})
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	var req createCategoryRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	cat, err := h.service.Create(r.Context(), userID, req.Name, req.CategoryType)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusCreated, map[string]any{"category": cat})
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	categoryID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid category ID.", reqID)
		return
	}

	var req updateCategoryRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	cat, err := h.service.Update(r.Context(), userID, categoryID, req.Name)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"category": cat})
}

func (h *Handler) Archive(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	categoryID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid category ID.", reqID)
		return
	}

	cat, err := h.service.Archive(r.Context(), userID, categoryID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"category": cat})
}

func (h *Handler) handleError(w http.ResponseWriter, reqID string, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidCategoryName),
		errors.Is(err, domain.ErrInvalidCategoryType):
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
	case errors.Is(err, domain.ErrCannotModifyDefault):
		httpx.Error(w, http.StatusForbidden, "FORBIDDEN", err.Error(), reqID)
	case errors.Is(err, domain.ErrCategoryNotFound):
		httpx.Error(w, http.StatusNotFound, "NOT_FOUND", err.Error(), reqID)
	case errors.Is(err, domain.ErrCategoryDuplicate):
		httpx.Error(w, http.StatusConflict, "CATEGORY_CONFLICT", err.Error(), reqID)
	default:
		httpx.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "An internal error occurred.", reqID)
	}
}
