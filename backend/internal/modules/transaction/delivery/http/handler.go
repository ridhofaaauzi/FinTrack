package http

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"fintrack/backend/internal/middleware"
	"fintrack/backend/internal/modules/transaction/application"
	"fintrack/backend/internal/modules/transaction/domain"
	"fintrack/backend/internal/modules/transaction/infrastructure"
	"fintrack/backend/internal/platform/httpx"
)

type Handler struct {
	service *application.Service
}

func NewHandler(service *application.Service) *Handler {
	return &Handler{service: service}
}

type createTransactionRequest struct {
	CategoryID                 *uuid.UUID `json:"category_id"`
	WalletID                   *uuid.UUID `json:"wallet_id"`
	DestinationWalletID        *uuid.UUID `json:"destination_wallet_id"`
	TransactionType            string     `json:"transaction_type"`
	Amount                     int64      `json:"amount"`
	AdminFee                   int64      `json:"admin_fee"`
	Description                *string    `json:"description"`
	OccurredAt                 time.Time  `json:"occurred_at"`
	PaymentMethod              *string    `json:"payment_method"`
	CountsTowardVariableBudget *bool      `json:"counts_toward_variable_budget"`
	IdempotencyKey             string     `json:"idempotency_key"`
}

type updateTransactionRequest struct {
	CategoryID                 *uuid.UUID `json:"category_id"`
	ClearCategory              bool       `json:"clear_category"`
	WalletID                   *uuid.UUID `json:"wallet_id"`
	ClearWallet                bool       `json:"clear_wallet"`
	DestinationWalletID        *uuid.UUID `json:"destination_wallet_id"`
	Amount                     *int64     `json:"amount"`
	AdminFee                   *int64     `json:"admin_fee"`
	Description                *string    `json:"description"`
	OccurredAt                 *time.Time `json:"occurred_at"`
	PaymentMethod              *string    `json:"payment_method"`
	CountsTowardVariableBudget *bool      `json:"counts_toward_variable_budget"`
}

type transactionListItemResponse struct {
	ID                         uuid.UUID  `json:"id"`
	CategoryID                 *uuid.UUID `json:"category_id,omitempty"`
	CategoryName               *string    `json:"category_name,omitempty"`
	WalletID                   *uuid.UUID `json:"wallet_id,omitempty"`
	WalletName                 *string    `json:"wallet_name,omitempty"`
	DestinationWalletID        *uuid.UUID `json:"destination_wallet_id,omitempty"`
	DestinationWalletName      *string    `json:"destination_wallet_name,omitempty"`
	TransactionType            string     `json:"transaction_type"`
	Amount                     int64      `json:"amount"`
	AdminFee                   int64      `json:"admin_fee"`
	Description                *string    `json:"description,omitempty"`
	OccurredAt                 time.Time  `json:"occurred_at"`
	PaymentMethod              *string    `json:"payment_method,omitempty"`
	CountsTowardVariableBudget bool       `json:"counts_toward_variable_budget"`
}

type transactionDetailResponse struct {
	transactionListItemResponse
	BudgetPeriodID *uuid.UUID `json:"budget_period_id,omitempty"`
	CreatedAt      time.Time  `json:"created_at"`
	UpdatedAt      time.Time  `json:"updated_at"`
}

type transactionListResponse struct {
	Items      []transactionListItemResponse `json:"items"`
	Page       int                           `json:"page"`
	PageSize   int                           `json:"page_size"`
	TotalItems int64                         `json:"total_items"`
	TotalPages int                           `json:"total_pages"`
}

func toListItemDTO(tx domain.Transaction) transactionListItemResponse {
	return transactionListItemResponse{
		ID:                         tx.ID,
		CategoryID:                 tx.CategoryID,
		CategoryName:               tx.CategoryName,
		WalletID:                   tx.WalletID,
		WalletName:                 tx.WalletName,
		DestinationWalletID:        tx.DestinationWalletID,
		DestinationWalletName:      tx.DestinationWalletName,
		TransactionType:            tx.TransactionType,
		Amount:                     tx.Amount,
		AdminFee:                   tx.AdminFee,
		Description:                tx.Description,
		OccurredAt:                 tx.OccurredAt,
		PaymentMethod:              tx.PaymentMethod,
		CountsTowardVariableBudget: tx.CountsTowardVariableBudget,
	}
}

func toDetailDTO(tx domain.Transaction) transactionDetailResponse {
	return transactionDetailResponse{
		transactionListItemResponse: toListItemDTO(tx),
		BudgetPeriodID:              tx.BudgetPeriodID,
		CreatedAt:                   tx.CreatedAt,
		UpdatedAt:                   tx.UpdatedAt,
	}
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	q := r.URL.Query()
	filter := domain.ListFilter{
		UserID:          userID,
		TransactionType: strings.TrimSpace(q.Get("type")),
		PaymentMethod:   strings.TrimSpace(q.Get("payment_method")),
		Sort:            strings.TrimSpace(q.Get("sort")),
	}

	if catRaw := strings.TrimSpace(q.Get("category_id")); catRaw != "" {
		id, err := uuid.Parse(catRaw)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid category_id parameter.", reqID)
			return
		}
		filter.CategoryID = &id
	}

	if walletRaw := strings.TrimSpace(q.Get("wallet_id")); walletRaw != "" {
		id, err := uuid.Parse(walletRaw)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid wallet_id parameter.", reqID)
			return
		}
		filter.WalletID = &id
	}

	if fromRaw := strings.TrimSpace(q.Get("from")); fromRaw != "" {
		t, err := parseQueryTime(fromRaw, false)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid from date parameter.", reqID)
			return
		}
		filter.From = &t
	}

	if toRaw := strings.TrimSpace(q.Get("to")); toRaw != "" {
		t, err := parseQueryTime(toRaw, true)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid to date parameter.", reqID)
			return
		}
		filter.To = &t
	}

	if pageRaw := strings.TrimSpace(q.Get("page")); pageRaw != "" {
		p, err := strconv.Atoi(pageRaw)
		if err != nil || p < 1 {
			httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid page parameter.", reqID)
			return
		}
		filter.Page = p
	}

	if sizeRaw := strings.TrimSpace(q.Get("page_size")); sizeRaw != "" {
		s, err := strconv.Atoi(sizeRaw)
		if err != nil || s < 1 {
			httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid page_size parameter.", reqID)
			return
		}
		filter.PageSize = s
	}

	result, err := h.service.List(r.Context(), filter)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	items := make([]transactionListItemResponse, 0, len(result.Items))
	for _, tx := range result.Items {
		items = append(items, toListItemDTO(tx))
	}

	httpx.JSON(w, http.StatusOK, transactionListResponse{
		Items:      items,
		Page:       result.Page,
		PageSize:   result.PageSize,
		TotalItems: result.TotalItems,
		TotalPages: result.TotalPages,
	})
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	var req createTransactionRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	idemKey := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if idemKey == "" {
		idemKey = req.IdempotencyKey
	}

	tx, createdNew, err := h.service.Create(r.Context(), application.CreateInput{
		UserID:                     userID,
		CategoryID:                 req.CategoryID,
		WalletID:                   req.WalletID,
		DestinationWalletID:        req.DestinationWalletID,
		TransactionType:            req.TransactionType,
		Amount:                     req.Amount,
		AdminFee:                   req.AdminFee,
		Description:                req.Description,
		OccurredAt:                 req.OccurredAt,
		PaymentMethod:              req.PaymentMethod,
		CountsTowardVariableBudget: req.CountsTowardVariableBudget,
		IdempotencyKey:             idemKey,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	status := http.StatusCreated
	if !createdNew {
		status = http.StatusOK
	}
	httpx.JSON(w, status, map[string]any{"transaction": toDetailDTO(tx)})
}

func (h *Handler) GetByID(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	txID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid transaction ID.", reqID)
		return
	}

	tx, err := h.service.GetByID(r.Context(), userID, txID)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"transaction": toDetailDTO(tx)})
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	txID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid transaction ID.", reqID)
		return
	}

	var req updateTransactionRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	tx, err := h.service.Update(r.Context(), application.UpdateInput{
		UserID:                     userID,
		TransactionID:              txID,
		CategoryID:                 req.CategoryID,
		ClearCategory:              req.ClearCategory,
		WalletID:                   req.WalletID,
		ClearWallet:                req.ClearWallet,
		DestinationWalletID:        req.DestinationWalletID,
		Amount:                     req.Amount,
		AdminFee:                   req.AdminFee,
		Description:                req.Description,
		OccurredAt:                 req.OccurredAt,
		PaymentMethod:              req.PaymentMethod,
		CountsTowardVariableBudget: req.CountsTowardVariableBudget,
	})
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"transaction": toDetailDTO(tx)})
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	txID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_ID", "Invalid transaction ID.", reqID)
		return
	}

	if err := h.service.Delete(r.Context(), userID, txID); err != nil {
		h.handleError(w, reqID, err)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

type batchImportRequest struct {
	Transactions []createTransactionRequest `json:"transactions"`
}

func (h *Handler) BatchImport(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	var req batchImportRequest
	if err := httpx.DecodeStrictJSON(r, &req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed request body.", reqID)
		return
	}

	if len(req.Transactions) == 0 {
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "At least one transaction row is required.", reqID)
		return
	}
	if len(req.Transactions) > 200 {
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Maximum 200 transactions per import batch.", reqID)
		return
	}

	inputs := make([]application.CreateInput, 0, len(req.Transactions))
	for _, item := range req.Transactions {
		inputs = append(inputs, application.CreateInput{
			UserID:                     userID,
			CategoryID:                 item.CategoryID,
			TransactionType:            item.TransactionType,
			Amount:                     item.Amount,
			AdminFee:                   item.AdminFee,
			Description:                item.Description,
			OccurredAt:                 item.OccurredAt,
			PaymentMethod:              item.PaymentMethod,
			CountsTowardVariableBudget: item.CountsTowardVariableBudget,
			IdempotencyKey:             item.IdempotencyKey,
		})
	}

	res, err := h.service.BatchImport(r.Context(), userID, inputs)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusCreated, res)
}

func (h *Handler) ListAuditLogs(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	limit := 30
	if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
		if v, err := strconv.Atoi(raw); err == nil && v > 0 {
			limit = v
		}
	}

	entries, err := h.service.ListAuditLogs(r.Context(), userID, limit)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"audit_logs": entries})
}

type scanReceiptRequest struct {
	ImageBase64 string `json:"image_base64"`
	MimeType    string `json:"mime_type"`
}

func (h *Handler) ScanReceipt(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetRequestID(r.Context())
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.", reqID)
		return
	}

	var req scanReceiptRequest
	dec := json.NewDecoder(io.LimitReader(r.Body, 6<<20))
	if err := dec.Decode(&req); err != nil {
		httpx.Error(w, http.StatusBadRequest, "INVALID_JSON", "Malformed receipt payload.", reqID)
		return
	}

	res, err := h.service.ScanReceipt(r.Context(), userID, req.ImageBase64, req.MimeType)
	if err != nil {
		h.handleError(w, reqID, err)
		return
	}

	httpx.JSON(w, http.StatusOK, map[string]any{"scan": res})
}

func (h *Handler) handleError(w http.ResponseWriter, reqID string, err error) {
	switch {
	case errors.Is(err, domain.ErrInvalidTransactionType),
		errors.Is(err, domain.ErrInvalidTransferWallets),
		errors.Is(err, domain.ErrInvalidAmount),
		errors.Is(err, domain.ErrInvalidAdminFee),
		errors.Is(err, domain.ErrInvalidPaymentMethod),
		errors.Is(err, domain.ErrInvalidOccurredAt),
		errors.Is(err, domain.ErrInvalidDescription),
		errors.Is(err, domain.ErrInvalidIdempotencyKey),
		errors.Is(err, domain.ErrCategoryMismatch),
		errors.Is(err, domain.ErrCategoryArchived),
		errors.Is(err, domain.ErrCategoryNotAccessible),
		errors.Is(err, domain.ErrInvalidSort),
		errors.Is(err, infrastructure.ErrInvalidReceiptImage),
		errors.Is(err, infrastructure.ErrReceiptUnreadable):
		httpx.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), reqID)
	case errors.Is(err, infrastructure.ErrScannerNotConfigured):
		httpx.Error(w, http.StatusServiceUnavailable, "SCANNER_UNAVAILABLE", err.Error(), reqID)
	case errors.Is(err, infrastructure.ErrScannerRateLimited):
		httpx.Error(w, http.StatusTooManyRequests, "RATE_LIMITED", err.Error(), reqID)
	case errors.Is(err, infrastructure.ErrScannerUpstream):
		httpx.Error(w, http.StatusBadGateway, "SCANNER_ERROR", err.Error(), reqID)
	case errors.Is(err, domain.ErrTransactionNotFound):
		httpx.Error(w, http.StatusNotFound, "NOT_FOUND", err.Error(), reqID)
	default:
		slog.Error("transaction handler internal error", slog.String("request_id", reqID), slog.Any("error", err))
		httpx.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "An internal error occurred.", reqID)
	}
}

func parseQueryTime(raw string, endOfDayIfDateOnly bool) (time.Time, error) {
	if t, err := time.Parse(time.RFC3339, raw); err == nil {
		return t, nil
	}
	d, err := time.Parse("2006-01-02", raw)
	if err != nil {
		return time.Time{}, err
	}
	if endOfDayIfDateOnly {
		return d.AddDate(0, 0, 1), nil
	}
	return d, nil
}
