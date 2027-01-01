package infrastructure

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"fintrack/backend/internal/modules/report/domain"
)

type Repository struct {
	db *pgxpool.Pool
}

func NewRepository(db *pgxpool.Pool) *Repository {
	return &Repository{db: db}
}

func (r *Repository) GetCashPosition(ctx context.Context, userID uuid.UUID) (domain.CashPosition, error) {
	var pos domain.CashPosition
	err := r.db.QueryRow(ctx, `
		WITH active_wallets AS (
			SELECT id, opening_balance
			FROM wallets
			WHERE user_id = $1 AND is_archived = false
		),
		wallet_meta AS (
			SELECT COUNT(*)::BIGINT AS wallet_count, COALESCE(SUM(opening_balance), 0)::BIGINT AS wallets_opening
			FROM active_wallets
		),
		all_tx AS (
			SELECT
				COALESCE(SUM(CASE WHEN transaction_type = 'income' THEN amount ELSE 0 END), 0)::BIGINT AS cum_income,
				COALESCE(SUM(CASE
					WHEN transaction_type = 'expense' THEN amount + admin_fee
					WHEN transaction_type = 'transfer' THEN admin_fee
					ELSE 0
				END), 0)::BIGINT AS cum_expenses,
				COALESCE(SUM(CASE
					WHEN transaction_type = 'adjustment' AND adjustment_direction = 'in' THEN amount
					WHEN transaction_type = 'adjustment' AND adjustment_direction = 'out' THEN -amount
					ELSE 0
				END), 0)::BIGINT AS cum_adjustments
			FROM transactions
			WHERE user_id = $1
			  AND status = 'posted'
			  AND deleted_at IS NULL
		),
		wallet_delta AS (
			SELECT
				COALESCE(SUM(CASE
					WHEN wallet_id IN (SELECT id FROM active_wallets) AND transaction_type = 'income' THEN amount
					WHEN wallet_id IN (SELECT id FROM active_wallets) AND transaction_type IN ('expense', 'transfer') THEN -(amount + admin_fee)
					WHEN wallet_id IN (SELECT id FROM active_wallets) AND transaction_type = 'adjustment' AND adjustment_direction = 'in' THEN amount
					WHEN wallet_id IN (SELECT id FROM active_wallets) AND transaction_type = 'adjustment' AND adjustment_direction = 'out' THEN -amount
					ELSE 0
				END), 0)::BIGINT
				+ COALESCE(SUM(CASE
					WHEN destination_wallet_id IN (SELECT id FROM active_wallets) AND transaction_type = 'transfer' THEN amount
					ELSE 0
				END), 0)::BIGINT AS net_wallet_delta
			FROM transactions
			WHERE user_id = $1
			  AND status = 'posted'
			  AND deleted_at IS NULL
		)
		SELECT
			CASE WHEN wm.wallet_count > 0 THEN wm.wallets_opening
			     ELSE COALESCE((SELECT opening_balance FROM financial_profiles WHERE user_id = $1), 0)
			END,
			atx.cum_income,
			atx.cum_expenses,
			CASE WHEN wm.wallet_count > 0 THEN wm.wallets_opening + wd.net_wallet_delta
			     ELSE COALESCE((SELECT opening_balance FROM financial_profiles WHERE user_id = $1), 0) + atx.cum_income - atx.cum_expenses + atx.cum_adjustments
			END
		FROM wallet_meta wm, all_tx atx, wallet_delta wd
	`, userID).Scan(&pos.OpeningBalance, &pos.CumulativeIncome, &pos.CumulativeExpenses, &pos.AvailableCash)
	if err != nil {
		return domain.CashPosition{}, fmt.Errorf("get cash position: %w", err)
	}
	return pos, nil
}

func (r *Repository) GetRecentTransactions(ctx context.Context, userID uuid.UUID, limit int) ([]domain.RecentTransaction, error) {
	if limit <= 0 || limit > 50 {
		limit = 5
	}
	rows, err := r.db.Query(ctx, `
		SELECT t.id, t.category_id, c.name, t.transaction_type, t.amount, t.admin_fee,
		       t.description, t.payment_method, t.occurred_at
		FROM transactions t
		LEFT JOIN categories c ON c.id = t.category_id
		WHERE t.user_id = $1
		  AND t.status = 'posted'
		  AND t.deleted_at IS NULL
		ORDER BY t.occurred_at DESC, t.created_at DESC
		LIMIT $2
	`, userID, limit)
	if err != nil {
		return nil, fmt.Errorf("get recent transactions: %w", err)
	}
	defer rows.Close()

	items := make([]domain.RecentTransaction, 0)
	for rows.Next() {
		var item domain.RecentTransaction
		if err := rows.Scan(
			&item.ID, &item.CategoryID, &item.CategoryName, &item.TransactionType,
			&item.Amount, &item.AdminFee, &item.Description, &item.PaymentMethod, &item.OccurredAt,
		); err != nil {
			return nil, fmt.Errorf("scan recent transaction: %w", err)
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

type RangeAggregates struct {
	TotalIncome      int64
	TotalExpenses    int64
	VariableExpenses int64
	TransactionCount int64
}

func (r *Repository) GetRangeAggregates(ctx context.Context, userID uuid.UUID, startUTC, endUTC time.Time) (RangeAggregates, error) {
	var agg RangeAggregates
	err := r.db.QueryRow(ctx, `
		SELECT
			COALESCE(SUM(CASE WHEN transaction_type = 'income' THEN amount ELSE 0 END), 0),
			COALESCE(SUM(CASE
				WHEN transaction_type = 'expense' THEN amount + admin_fee
				WHEN transaction_type = 'transfer' THEN admin_fee
				ELSE 0
			END), 0),
			COALESCE(SUM(CASE WHEN transaction_type = 'expense' AND counts_toward_variable_budget = true THEN amount + admin_fee ELSE 0 END), 0),
			COUNT(*)
		FROM transactions
		WHERE user_id = $1
		  AND occurred_at >= $2
		  AND occurred_at < $3
		  AND status = 'posted'
		  AND deleted_at IS NULL
	`, userID, startUTC.UTC(), endUTC.UTC()).Scan(
		&agg.TotalIncome,
		&agg.TotalExpenses,
		&agg.VariableExpenses,
		&agg.TransactionCount,
	)
	if err != nil {
		return RangeAggregates{}, fmt.Errorf("get range aggregates: %w", err)
	}
	return agg, nil
}

func (r *Repository) GetBreakdownByCategory(ctx context.Context, userID uuid.UUID, txType string, startUTC, endUTC time.Time) ([]domain.CategoryBreakdownItem, error) {
	rows, err := r.db.Query(ctx, `
		SELECT
			t.category_id,
			COALESCE(c.name, 'Uncategorized') AS category_name,
			SUM(t.amount + t.admin_fee) AS total_amount,
			COUNT(*) AS tx_count
		FROM transactions t
		LEFT JOIN categories c ON c.id = t.category_id
		WHERE t.user_id = $1
		  AND t.transaction_type = $2
		  AND t.occurred_at >= $3
		  AND t.occurred_at < $4
		  AND t.status = 'posted'
		  AND t.deleted_at IS NULL
		GROUP BY t.category_id, COALESCE(c.name, 'Uncategorized')
		ORDER BY total_amount DESC, category_name ASC
	`, userID, txType, startUTC.UTC(), endUTC.UTC())
	if err != nil {
		return nil, fmt.Errorf("get category breakdown: %w", err)
	}
	defer rows.Close()

	items := make([]domain.CategoryBreakdownItem, 0)
	for rows.Next() {
		var item domain.CategoryBreakdownItem
		if err := rows.Scan(&item.CategoryID, &item.CategoryName, &item.TotalAmount, &item.TransactionCount); err != nil {
			return nil, fmt.Errorf("scan category breakdown: %w", err)
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (r *Repository) GetTrends(ctx context.Context, userID uuid.UUID, tz, granularity string, startUTC, endUTC time.Time) ([]domain.TrendPoint, error) {
	// Allowlist for PostgreSQL date_trunc unit
	truncUnit := "day"
	switch granularity {
	case domain.GranularityWeekly:
		truncUnit = "week"
	case domain.GranularityMonthly:
		truncUnit = "month"
	}

	query := fmt.Sprintf(`
		SELECT
			to_char(date_trunc('%s', occurred_at AT TIME ZONE $2)::date, 'YYYY-MM-DD') AS bucket_date,
			COALESCE(SUM(CASE WHEN transaction_type = 'income' THEN amount ELSE 0 END), 0) AS total_income,
			COALESCE(SUM(CASE
				WHEN transaction_type = 'expense' THEN amount + admin_fee
				WHEN transaction_type = 'transfer' THEN admin_fee
				ELSE 0
			END), 0) AS total_expenses
		FROM transactions
		WHERE user_id = $1
		  AND occurred_at >= $3
		  AND occurred_at < $4
		  AND status = 'posted'
		  AND deleted_at IS NULL
		GROUP BY bucket_date
		ORDER BY bucket_date ASC
	`, truncUnit)

	rows, err := r.db.Query(ctx, query, userID, tz, startUTC.UTC(), endUTC.UTC())
	if err != nil {
		return nil, fmt.Errorf("get trends: %w", err)
	}
	defer rows.Close()

	points := make([]domain.TrendPoint, 0)
	for rows.Next() {
		var pt domain.TrendPoint
		if err := rows.Scan(&pt.BucketDate, &pt.TotalIncome, &pt.TotalExpenses); err != nil {
			return nil, fmt.Errorf("scan trend point: %w", err)
		}
		pt.NetCashFlow = pt.TotalIncome - pt.TotalExpenses
		points = append(points, pt)
	}
	return points, rows.Err()
}
