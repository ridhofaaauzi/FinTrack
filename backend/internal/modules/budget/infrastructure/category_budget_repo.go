package infrastructure

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"fintrack/backend/internal/modules/budget/domain"
)

func (r *Repository) ListCategoryBudgets(ctx context.Context, userID, periodID uuid.UUID) ([]domain.CategoryBudgetItem, error) {
	rows, err := r.db.Query(ctx, `
		SELECT
			cb.id,
			cb.budget_period_id,
			cb.category_id,
			c.name,
			cb.limit_amount,
			cb.warning_threshold_percent,
			COALESCE(tx.actual_spend, 0) AS actual_spend,
			cb.created_at,
			cb.updated_at
		FROM category_budgets cb
		INNER JOIN categories c ON c.id = cb.category_id
		LEFT JOIN (
			SELECT category_id, COALESCE(SUM(amount + admin_fee), 0) AS actual_spend
			FROM transactions
			WHERE user_id = $1
			  AND budget_period_id = $2
			  AND transaction_type = 'expense'
			  AND deleted_at IS NULL
			GROUP BY category_id
		) tx ON tx.category_id = cb.category_id
		WHERE cb.user_id = $1
		  AND cb.budget_period_id = $2
		ORDER BY c.name ASC
	`, userID, periodID)
	if err != nil {
		return nil, fmt.Errorf("list category budgets: %w", err)
	}
	defer rows.Close()

	items := make([]domain.CategoryBudgetItem, 0)
	for rows.Next() {
		var item domain.CategoryBudgetItem
		var threshold int16
		if err := rows.Scan(
			&item.ID,
			&item.BudgetPeriodID,
			&item.CategoryID,
			&item.CategoryName,
			&item.LimitAmount,
			&threshold,
			&item.ActualSpend,
			&item.CreatedAt,
			&item.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan category budget: %w", err)
		}
		item.WarningThresholdPercent = int(threshold)
		item.RemainingAmount, item.UtilizationPercent, item.Status = domain.ComputeCategoryBudgetStatus(
			item.ActualSpend,
			item.LimitAmount,
			item.WarningThresholdPercent,
		)
		items = append(items, item)
	}
	return items, rows.Err()
}

func (r *Repository) ReplaceCategoryBudgets(ctx context.Context, userID, periodID uuid.UUID, drafts []domain.CategoryBudgetDraft) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Lock period and verify ownership & open status
	var status string
	err = tx.QueryRow(ctx, `
		SELECT status
		FROM budget_periods
		WHERE id = $1 AND user_id = $2
		FOR UPDATE
	`, periodID, userID).Scan(&status)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrPeriodNotFound
		}
		return fmt.Errorf("lock budget period: %w", err)
	}
	if status == domain.PeriodStatusClosed {
		return domain.ErrPeriodClosed
	}

	// Verify every requested category_id is an active expense category owned by user or system default
	if len(drafts) > 0 {
		catIDs := make([]string, 0, len(drafts))
		for _, d := range drafts {
			catIDs = append(catIDs, d.CategoryID.String())
		}
		var validCount int
		if err := tx.QueryRow(ctx, `
			SELECT COUNT(*)
			FROM categories
			WHERE id = ANY($1::uuid[])
			  AND (user_id IS NULL OR user_id = $2)
			  AND category_type = 'expense'
			  AND is_archived = false
		`, catIDs, userID).Scan(&validCount); err != nil {
			return fmt.Errorf("validate expense categories: %w", err)
		}
		if validCount != len(drafts) {
			return domain.ErrInvalidExpenseCategory
		}
	}

	if _, err := tx.Exec(ctx, `
		DELETE FROM category_budgets
		WHERE user_id = $1 AND budget_period_id = $2
	`, userID, periodID); err != nil {
		return fmt.Errorf("clear category budgets: %w", err)
	}

	for _, d := range drafts {
		if _, err := tx.Exec(ctx, `
			INSERT INTO category_budgets (user_id, budget_period_id, category_id, limit_amount, warning_threshold_percent)
			VALUES ($1, $2, $3, $4, $5)
		`, userID, periodID, d.CategoryID, d.LimitAmount, d.WarningThresholdPercent); err != nil {
			return fmt.Errorf("insert category budget: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit category budgets: %w", err)
	}
	return nil
}
