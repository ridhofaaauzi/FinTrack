package infrastructure

import (
	"context"
	"fmt"
)

type BatchImportCounts struct {
	ImportedCount int `json:"imported_count"`
	SkippedCount  int `json:"skipped_count"`
}

// BatchCreate inserts a validated list of transactions atomically inside a single DB transaction.
// Rows with an already-existing (user_id, idempotency_key) are safely skipped instead of failing the batch.
func (r *Repository) BatchCreate(ctx context.Context, items []CreateParams) (BatchImportCounts, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return BatchImportCounts{}, fmt.Errorf("begin batch import tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var counts BatchImportCounts
	for _, p := range items {
		tag, err := tx.Exec(ctx, `
			INSERT INTO transactions (
				user_id, budget_period_id, category_id, transaction_type, amount, admin_fee,
				description, occurred_at, payment_method, counts_toward_variable_budget, idempotency_key
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
			ON CONFLICT (user_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
		`,
			p.UserID, p.BudgetPeriodID, p.CategoryID, p.TransactionType, p.Amount, p.AdminFee,
			p.Description, p.OccurredAt, p.PaymentMethod, p.CountsTowardVariableBudget, p.IdempotencyKey,
		)
		if err != nil {
			return BatchImportCounts{}, fmt.Errorf("batch insert transaction: %w", err)
		}
		if tag.RowsAffected() == 0 {
			counts.SkippedCount++
		} else {
			counts.ImportedCount++
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return BatchImportCounts{}, fmt.Errorf("commit batch import: %w", err)
	}
	return counts, nil
}
