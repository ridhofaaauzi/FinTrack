package infrastructure

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/transaction/domain"
)

var (
	ErrScannerNotConfigured = errors.New("receipt scanner is not configured (missing GEMINI_API_KEY)")
	ErrScannerRateLimited   = errors.New("receipt scanner quota temporarily reached, please try again shortly")
	ErrInvalidReceiptImage  = errors.New("invalid receipt image: supported formats are JPEG, PNG, or WebP up to 4 MB")
	ErrReceiptUnreadable    = errors.New("could not extract transaction details from this image")
	ErrScannerUpstream      = errors.New("receipt scanner service returned an error")
)

const maxDecodedImageBytes = 4 * 1024 * 1024 // 4 MB

var allowedReceiptMIMEs = map[string]struct{}{
	"image/jpeg": {},
	"image/jpg":  {},
	"image/png":  {},
	"image/webp": {},
}

type ActiveCategoryOption struct {
	ID           uuid.UUID
	Name         string
	CategoryType string
}

type ScannedReceipt struct {
	TransactionType       string     `json:"transaction_type"`
	Amount                int64      `json:"amount"`
	AdminFee              int64      `json:"admin_fee"`
	OccurredDate          string     `json:"occurred_date,omitempty"`
	PaymentMethod         string     `json:"payment_method,omitempty"`
	Description           string     `json:"description"`
	CategoryID            *uuid.UUID `json:"category_id,omitempty"`
	CategoryName          *string    `json:"category_name,omitempty"`
	SuggestedCategoryName string     `json:"suggested_category_name,omitempty"`
	Confidence            string     `json:"confidence"`
}

type ReceiptScanner struct {
	apiKey     string
	model      string
	baseURL    string
	httpClient *http.Client
}

func NewReceiptScanner(apiKey, model string) *ReceiptScanner {
	if strings.TrimSpace(model) == "" {
		model = "gemini-3.5-flash-lite"
	}
	return &ReceiptScanner{
		apiKey:  strings.TrimSpace(apiKey),
		model:   strings.TrimSpace(model),
		baseURL: "https://generativelanguage.googleapis.com",
		httpClient: &http.Client{
			Timeout: 35 * time.Second,
		},
	}
}

func (s *ReceiptScanner) IsConfigured() bool {
	return s != nil && s.apiKey != ""
}

func (r *Repository) ListActiveCategoriesForScan(ctx context.Context, userID uuid.UUID) ([]ActiveCategoryOption, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id, name, category_type
		FROM categories
		WHERE is_archived = false
		  AND (user_id IS NULL OR user_id = $1)
		ORDER BY category_type ASC, is_default DESC, lower(name) ASC
	`, userID)
	if err != nil {
		return nil, fmt.Errorf("list active categories for scan: %w", err)
	}
	defer rows.Close()

	out := make([]ActiveCategoryOption, 0)
	for rows.Next() {
		var c ActiveCategoryOption
		if err := rows.Scan(&c.ID, &c.Name, &c.CategoryType); err != nil {
			return nil, fmt.Errorf("scan category option: %w", err)
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

type geminiRawReceipt struct {
	TransactionType       string `json:"transaction_type"`
	Amount                int64  `json:"amount"`
	AdminFee              int64  `json:"admin_fee"`
	OccurredDate          string `json:"occurred_date"`
	PaymentMethod         string `json:"payment_method"`
	Description           string `json:"description"`
	SuggestedCategoryName string `json:"suggested_category_name"`
	Confidence            string `json:"confidence"`
}

func (s *ReceiptScanner) Scan(
	ctx context.Context,
	imageBase64 string,
	mimeType string,
	categories []ActiveCategoryOption,
) (ScannedReceipt, error) {
	if !s.IsConfigured() {
		return ScannedReceipt{}, ErrScannerNotConfigured
	}

	mime := strings.ToLower(strings.TrimSpace(mimeType))
	if mime == "image/jpg" {
		mime = "image/jpeg"
	}
	if _, ok := allowedReceiptMIMEs[mime]; !ok {
		return ScannedReceipt{}, ErrInvalidReceiptImage
	}

	// Strip optional data URL prefix if client sent one.
	cleanB64 := strings.TrimSpace(imageBase64)
	if idx := strings.Index(cleanB64, ","); idx >= 0 && strings.HasPrefix(cleanB64[:idx], "data:") {
		cleanB64 = cleanB64[idx+1:]
	}
	if cleanB64 == "" {
		return ScannedReceipt{}, ErrInvalidReceiptImage
	}

	decoded, err := base64.StdEncoding.DecodeString(cleanB64)
	if err != nil || len(decoded) == 0 || len(decoded) > maxDecodedImageBytes {
		return ScannedReceipt{}, ErrInvalidReceiptImage
	}

	var expNames, incNames []string
	for _, c := range categories {
		if c.CategoryType == domain.TypeIncome {
			incNames = append(incNames, c.Name)
		} else {
			expNames = append(expNames, c.Name)
		}
	}

	prompt := fmt.Sprintf(`Analyze this receipt, invoice, or mobile banking transfer screenshot (commonly Indonesian IDR receipts like Indomaret, Alfamart, restaurants, GoFood/ShopeeFood, QRIS, BCA/BRI/Mandiri/BNI/e-wallet transfers).
Extract the transaction into JSON with these exact rules:
1. "transaction_type": "expense" for purchases/bills/outgoing transfers, or "income" if it clearly shows incoming money/salary received.
2. "amount": integer in IDR (no decimals, no Rp, no dots/commas). If a separate admin fee, bank transfer fee, service fee, or platform fee is shown, put the MAIN transaction amount in "amount" and the fee in "admin_fee" so that amount + admin_fee = grand total paid. If no separate fee is shown, put the grand total in "amount" and 0 in "admin_fee".
3. "admin_fee": integer >= 0 in IDR (bank admin fee, biaya admin, biaya layanan, ongkir/service fee if listed separately; 0 if none or if transaction_type is "income").
4. "occurred_date": "YYYY-MM-DD" if a date is visible on the receipt, otherwise empty string "".
5. "payment_method": one of "qris", "e-wallet", "cash", "debit", "transfer", "credit", "other". Guess from receipt cues (QRIS -> qris, GoPay/OVO/DANA/ShopeePay -> e-wallet, Tunai/Cash -> cash, Debit/EDC -> debit, Transfer/VA/BI-FAST -> transfer, Credit/Visa/Mastercard -> credit, else other).
6. "description": short, clean human-readable summary (max 80 chars) combining merchant/store name and key item or purpose (e.g. "Indomaret - Kopi & Roti", "Transfer BCA - Bayar Listrik").
7. "suggested_category_name": pick the single BEST matching category name EXACTLY from this list if applicable:
   - Expense categories: [%s]
   - Income categories: [%s]
   If none match well, return "".
8. "confidence": "high", "medium", or "low".`,
		strings.Join(expNames, ", "),
		strings.Join(incNames, ", "),
	)

	reqBody := map[string]any{
		"contents": []map[string]any{
			{
				"parts": []map[string]any{
					{"text": prompt},
					{
						"inlineData": map[string]any{
							"mimeType": mime,
							"data":     cleanB64,
						},
					},
				},
			},
		},
		"generationConfig": map[string]any{
			"temperature":      0.1,
			"responseMimeType": "application/json",
			"responseSchema": map[string]any{
				"type": "OBJECT",
				"properties": map[string]any{
					"transaction_type":        map[string]any{"type": "STRING"},
					"amount":                  map[string]any{"type": "INTEGER"},
					"admin_fee":               map[string]any{"type": "INTEGER"},
					"occurred_date":           map[string]any{"type": "STRING"},
					"payment_method":          map[string]any{"type": "STRING"},
					"description":             map[string]any{"type": "STRING"},
					"suggested_category_name": map[string]any{"type": "STRING"},
					"confidence":              map[string]any{"type": "STRING"},
				},
				"required": []string{"transaction_type", "amount", "admin_fee", "occurred_date", "payment_method", "description", "suggested_category_name", "confidence"},
			},
		},
	}

	payloadBytes, err := json.Marshal(reqBody)
	if err != nil {
		return ScannedReceipt{}, fmt.Errorf("marshal gemini request: %w", err)
	}

	endpoint := fmt.Sprintf("%s/v1beta/models/%s:generateContent", strings.TrimRight(s.baseURL, "/"), s.model)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payloadBytes))
	if err != nil {
		return ScannedReceipt{}, fmt.Errorf("create gemini request: %w", err)
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("x-goog-api-key", s.apiKey)

	resp, err := s.httpClient.Do(httpReq)
	if err != nil {
		slog.Error("gemini request failed", slog.String("model", s.model), slog.Any("error", err))
		return ScannedReceipt{}, fmt.Errorf("%w: %v", ErrScannerUpstream, err)
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024))
	if err != nil {
		return ScannedReceipt{}, fmt.Errorf("read gemini response: %w", err)
	}

	if resp.StatusCode == http.StatusTooManyRequests {
		slog.Warn("gemini rate limit hit", slog.String("model", s.model), slog.String("body", strings.TrimSpace(string(respBytes))))
		return ScannedReceipt{}, ErrScannerRateLimited
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		var apiErr struct {
			Error struct {
				Message string `json:"message"`
				Status  string `json:"status"`
			} `json:"error"`
		}
		_ = json.Unmarshal(respBytes, &apiErr)
		slog.Error("gemini api non-2xx response",
			slog.String("model", s.model),
			slog.Int("status", resp.StatusCode),
			slog.String("api_status", apiErr.Error.Status),
			slog.String("api_message", apiErr.Error.Message),
		)
		if apiErr.Error.Message != "" {
			return ScannedReceipt{}, fmt.Errorf("%w: %s", ErrScannerUpstream, apiErr.Error.Message)
		}
		return ScannedReceipt{}, fmt.Errorf("%w (HTTP %d)", ErrScannerUpstream, resp.StatusCode)
	}

	var envelope struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if err := json.Unmarshal(respBytes, &envelope); err != nil {
		return ScannedReceipt{}, fmt.Errorf("decode gemini envelope: %w", err)
	}
	if len(envelope.Candidates) == 0 || len(envelope.Candidates[0].Content.Parts) == 0 {
		return ScannedReceipt{}, ErrReceiptUnreadable
	}

	rawText := strings.TrimSpace(envelope.Candidates[0].Content.Parts[0].Text)
	rawText = strings.TrimPrefix(rawText, "```json")
	rawText = strings.TrimPrefix(rawText, "```")
	rawText = strings.TrimSuffix(rawText, "```")
	rawText = strings.TrimSpace(rawText)

	var parsed geminiRawReceipt
	if err := json.Unmarshal([]byte(rawText), &parsed); err != nil {
		return ScannedReceipt{}, ErrReceiptUnreadable
	}

	return normalizeScannedReceipt(parsed, categories)
}

func normalizeScannedReceipt(raw geminiRawReceipt, categories []ActiveCategoryOption) (ScannedReceipt, error) {
	txType := domain.TypeExpense
	if strings.EqualFold(strings.TrimSpace(raw.TransactionType), domain.TypeIncome) {
		txType = domain.TypeIncome
	}

	amount := raw.Amount
	if amount < 0 {
		amount = -amount
	}
	adminFee := raw.AdminFee
	if adminFee < 0 || txType != domain.TypeExpense {
		adminFee = 0
	}

	// Validate YYYY-MM-DD date if present
	dateStr := strings.TrimSpace(raw.OccurredDate)
	if dateStr != "" {
		if _, err := time.Parse("2006-01-02", dateStr); err != nil {
			dateStr = ""
		}
	}

	pm := strings.ToLower(strings.TrimSpace(raw.PaymentMethod))
	if validatedPM, err := domain.ValidatePaymentMethod(&pm); err == nil && validatedPM != nil {
		pm = *validatedPM
	} else {
		pm = "other"
	}

	desc := strings.TrimSpace(raw.Description)
	if len(desc) > 160 {
		desc = desc[:160]
	}

	confidence := strings.ToLower(strings.TrimSpace(raw.Confidence))
	if confidence != "high" && confidence != "medium" && confidence != "low" {
		confidence = "medium"
	}

	res := ScannedReceipt{
		TransactionType:       txType,
		Amount:                amount,
		AdminFee:              adminFee,
		OccurredDate:          dateStr,
		PaymentMethod:         pm,
		Description:           desc,
		SuggestedCategoryName: strings.TrimSpace(raw.SuggestedCategoryName),
		Confidence:            confidence,
	}

	// Match suggested category name (case-insensitive) against user's active categories of the same type
	if res.SuggestedCategoryName != "" {
		want := strings.ToLower(res.SuggestedCategoryName)
		for _, c := range categories {
			if c.CategoryType == txType && strings.ToLower(strings.TrimSpace(c.Name)) == want {
				id := c.ID
				name := c.Name
				res.CategoryID = &id
				res.CategoryName = &name
				break
			}
		}
	}

	return res, nil
}
