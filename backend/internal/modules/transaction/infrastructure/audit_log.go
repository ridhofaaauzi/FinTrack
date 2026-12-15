package infrastructure

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/transaction/domain"
)

type AuditLogEntry struct {
	ID            uuid.UUID       `json:"id"`
	TransactionID uuid.UUID       `json:"transaction_id"`
	Action        string          `json:"action"`
	BeforeJSON    json.RawMessage `json:"before_json"`
	AfterJSON     json.RawMessage `json:"after_json,omitempty"`
	CreatedAt     time.Time       `json:"created_at"`
}

func (r *Repository) RecordAuditLog(
	ctx context.Context,
	userID, txID uuid.UUID,
	action string,
	beforeTx domain.Transaction,
	afterTx *domain.Transaction,
) error {
	beforeBytes, err := json.Marshal(snapshotTx(beforeTx))
	if err != nil {
		return fmt.Errorf("marshal before audit snapshot: %w", err)
	}

	var afterArg *string
	if afterTx != nil {
		afterBytes, err := json.Marshal(snapshotTx(*afterTx))
		if err != nil {
			return fmt.Errorf("marshal after audit snapshot: %w", err)
		}
		s := string(afterBytes)
		afterArg = &s
	}

	_, err = r.db.Exec(ctx, `
		INSERT INTO transaction_audit_logs (user_id, transaction_id, action, before_json, after_json)
		VALUES ($1, $2, $3, $4::jsonb, $5::jsonb)
	`, userID, txID, action, string(beforeBytes), afterArg)
	if err != nil {
		return fmt.Errorf("insert transaction audit log: %w", err)
	}
	return nil
}

func (r *Repository) ListAuditLogs(ctx context.Context, userID uuid.UUID, limit int) ([]AuditLogEntry, error) {
	if limit <= 0 || limit > 100 {
		limit = 30
	}

	rows, err := r.db.Query(ctx, `
		SELECT id, transaction_id, action, before_json, after_json, created_at
		FROM transaction_audit_logs
		WHERE user_id = $1
		ORDER BY created_at DESC
		LIMIT $2
	`, userID, limit)
	if err != nil {
		return nil, fmt.Errorf("list transaction audit logs: %w", err)
	}
	defer rows.Close()

	entries := make([]AuditLogEntry, 0)
	for rows.Next() {
		var e AuditLogEntry
		var afterBytes []byte
		if err := rows.Scan(&e.ID, &e.TransactionID, &e.Action, &e.BeforeJSON, &afterBytes, &e.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan audit log: %w", err)
		}
		if len(afterBytes) > 0 {
			e.AfterJSON = json.RawMessage(afterBytes)
		}
		entries = append(entries, e)
	}
	return entries, rows.Err()
}

func snapshotTx(tx domain.Transaction) map[string]any {
	return map[string]any{
		"transaction_type":              tx.TransactionType,
		"amount":                        tx.Amount,
		"category_id":                   tx.CategoryID,
		"category_name":                 tx.CategoryName,
		"description":                   tx.Description,
		"payment_method":                tx.PaymentMethod,
		"occurred_at":                   tx.OccurredAt,
		"counts_toward_variable_budget": tx.CountsTowardVariableBudget,
	}
}
