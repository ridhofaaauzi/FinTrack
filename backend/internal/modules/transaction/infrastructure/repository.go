package infrastructure

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"fintrack/backend/internal/modules/transaction/domain"
)

type Repository struct {
	db *pgxpool.Pool
}

func NewRepository(db *pgxpool.Pool) *Repository {
	return &Repository{db: db}
}

type CategoryInfo struct {
	ID           uuid.UUID
	CategoryType string
	IsArchived   bool
}

func (r *Repository) FindAccessibleCategory(ctx context.Context, userID, categoryID uuid.UUID) (CategoryInfo, error) {
	var c CategoryInfo
	err := r.db.QueryRow(ctx, `
		SELECT id, category_type, is_archived
		FROM categories
		WHERE id = $1 AND (user_id IS NULL OR user_id = $2)
	`, categoryID, userID).Scan(&c.ID, &c.CategoryType, &c.IsArchived)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return CategoryInfo{}, domain.ErrCategoryNotAccessible
		}
		return CategoryInfo{}, fmt.Errorf("find accessible category: %w", err)
	}
	return c, nil
}

// ResolveBudgetPeriodForTimestamp finds an existing budget_period containing occurredAt in the user's timezone.
func (r *Repository) ResolveBudgetPeriodForTimestamp(ctx context.Context, userID uuid.UUID, occurredAt time.Time) (*uuid.UUID, error) {
	var tz string
	err := r.db.QueryRow(ctx, `
		SELECT timezone FROM financial_profiles WHERE user_id = $1
	`, userID).Scan(&tz)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			tz = "Asia/Jakarta"
		} else {
			return nil, fmt.Errorf("load user timezone: %w", err)
		}
	}

	loc, err := time.LoadLocation(tz)
	if err != nil {
		loc = time.UTC
	}
	localDate := occurredAt.In(loc).Format("2006-01-02")

	var periodID uuid.UUID
	err = r.db.QueryRow(ctx, `
		SELECT id
		FROM budget_periods
		WHERE user_id = $1
		  AND period_start <= $2::date
		  AND period_end > $2::date
		LIMIT 1
	`, userID, localDate).Scan(&periodID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, fmt.Errorf("resolve budget period: %w", err)
	}
	return &periodID, nil
}

func (r *Repository) FindByIdempotencyKey(ctx context.Context, userID uuid.UUID, key string) (domain.Transaction, bool, error) {
	var tx domain.Transaction
	err := r.db.QueryRow(ctx, `
		SELECT t.id, t.user_id, t.budget_period_id, t.category_id, c.name,
		       t.wallet_id, w.name, t.destination_wallet_id, dw.name,
		       t.transaction_type, t.adjustment_direction, t.amount, t.admin_fee, t.description, t.occurred_at,
		       t.payment_method, t.counts_toward_variable_budget, t.status,
		       t.idempotency_key, t.created_at, t.updated_at
		FROM transactions t
		LEFT JOIN categories c ON c.id = t.category_id
		LEFT JOIN wallets w ON w.id = t.wallet_id
		LEFT JOIN wallets dw ON dw.id = t.destination_wallet_id
		WHERE t.user_id = $1 AND t.idempotency_key = $2
	`, userID, key).Scan(
		&tx.ID, &tx.UserID, &tx.BudgetPeriodID, &tx.CategoryID, &tx.CategoryName,
		&tx.WalletID, &tx.WalletName, &tx.DestinationWalletID, &tx.DestinationWalletName,
		&tx.TransactionType, &tx.AdjustmentDirection, &tx.Amount, &tx.AdminFee, &tx.Description, &tx.OccurredAt,
		&tx.PaymentMethod, &tx.CountsTowardVariableBudget, &tx.Status,
		&tx.IdempotencyKey, &tx.CreatedAt, &tx.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Transaction{}, false, nil
		}
		return domain.Transaction{}, false, fmt.Errorf("find by idempotency key: %w", err)
	}
	return tx, true, nil
}

type CreateParams struct {
	UserID                     uuid.UUID
	BudgetPeriodID             *uuid.UUID
	CategoryID                 *uuid.UUID
	WalletID                   *uuid.UUID
	DestinationWalletID        *uuid.UUID
	TransactionType            string
	Amount                     int64
	AdminFee                   int64
	Description                *string
	OccurredAt                 time.Time
	PaymentMethod              *string
	CountsTowardVariableBudget bool
	IdempotencyKey             *string
}

func (r *Repository) Create(ctx context.Context, p CreateParams) (domain.Transaction, error) {
	var id uuid.UUID
	err := r.db.QueryRow(ctx, `
		INSERT INTO transactions (
			user_id, budget_period_id, category_id, wallet_id, destination_wallet_id,
			transaction_type, amount, admin_fee, description, occurred_at, payment_method,
			counts_toward_variable_budget, status, idempotency_key
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'posted', $13)
		RETURNING id
	`,
		p.UserID, p.BudgetPeriodID, p.CategoryID, p.WalletID, p.DestinationWalletID,
		p.TransactionType, p.Amount, p.AdminFee, p.Description, p.OccurredAt.UTC(), p.PaymentMethod,
		p.CountsTowardVariableBudget, p.IdempotencyKey,
	).Scan(&id)
	if err != nil {
		return domain.Transaction{}, fmt.Errorf("insert transaction: %w", err)
	}
	return r.FindByID(ctx, p.UserID, id)
}

func (r *Repository) FindByID(ctx context.Context, userID, txID uuid.UUID) (domain.Transaction, error) {
	var tx domain.Transaction
	err := r.db.QueryRow(ctx, `
		SELECT t.id, t.user_id, t.budget_period_id, t.category_id, c.name,
		       t.wallet_id, w.name, t.destination_wallet_id, dw.name,
		       t.transaction_type, t.adjustment_direction, t.amount, t.admin_fee, t.description, t.occurred_at,
		       t.payment_method, t.counts_toward_variable_budget, t.status,
		       t.idempotency_key, t.created_at, t.updated_at
		FROM transactions t
		LEFT JOIN categories c ON c.id = t.category_id
		LEFT JOIN wallets w ON w.id = t.wallet_id
		LEFT JOIN wallets dw ON dw.id = t.destination_wallet_id
		WHERE t.id = $1 AND t.user_id = $2 AND t.deleted_at IS NULL
	`, txID, userID).Scan(
		&tx.ID, &tx.UserID, &tx.BudgetPeriodID, &tx.CategoryID, &tx.CategoryName,
		&tx.WalletID, &tx.WalletName, &tx.DestinationWalletID, &tx.DestinationWalletName,
		&tx.TransactionType, &tx.AdjustmentDirection, &tx.Amount, &tx.AdminFee, &tx.Description, &tx.OccurredAt,
		&tx.PaymentMethod, &tx.CountsTowardVariableBudget, &tx.Status,
		&tx.IdempotencyKey, &tx.CreatedAt, &tx.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Transaction{}, domain.ErrTransactionNotFound
		}
		return domain.Transaction{}, fmt.Errorf("find transaction by id: %w", err)
	}
	return tx, nil
}

func (r *Repository) List(ctx context.Context, f domain.ListFilter) (domain.ListResult, error) {
	where := []string{"t.user_id = $1", "t.deleted_at IS NULL"}
	args := []any{f.UserID}
	argIdx := 2

	if f.TransactionType != "" {
		where = append(where, fmt.Sprintf("t.transaction_type = $%d", argIdx))
		args = append(args, f.TransactionType)
		argIdx++
	}
	if f.CategoryID != nil {
		where = append(where, fmt.Sprintf("t.category_id = $%d", argIdx))
		args = append(args, *f.CategoryID)
		argIdx++
	}
	if f.WalletID != nil {
		where = append(where, fmt.Sprintf("(t.wallet_id = $%d OR t.destination_wallet_id = $%d)", argIdx, argIdx))
		args = append(args, *f.WalletID)
		argIdx++
	}
	if f.PaymentMethod != "" {
		where = append(where, fmt.Sprintf("t.payment_method = $%d", argIdx))
		args = append(args, f.PaymentMethod)
		argIdx++
	}
	if f.From != nil {
		where = append(where, fmt.Sprintf("t.occurred_at >= $%d", argIdx))
		args = append(args, f.From.UTC())
		argIdx++
	}
	if f.To != nil {
		where = append(where, fmt.Sprintf("t.occurred_at < $%d", argIdx))
		args = append(args, f.To.UTC())
		argIdx++
	}

	whereClause := strings.Join(where, " AND ")

	var totalItems int64
	countQuery := "SELECT COUNT(*) FROM transactions t WHERE " + whereClause
	if err := r.db.QueryRow(ctx, countQuery, args...).Scan(&totalItems); err != nil {
		return domain.ListResult{}, fmt.Errorf("count transactions: %w", err)
	}

	// Strict allowlist for ORDER BY (prevents SQL injection).
	orderBy := "t.occurred_at DESC, t.created_at DESC"
	switch f.Sort {
	case "occurred_at_asc":
		orderBy = "t.occurred_at ASC, t.created_at ASC"
	case "amount_desc":
		orderBy = "(t.amount + t.admin_fee) DESC, t.occurred_at DESC"
	case "amount_asc":
		orderBy = "(t.amount + t.admin_fee) ASC, t.occurred_at DESC"
	}

	offset := (f.Page - 1) * f.PageSize
	listQuery := fmt.Sprintf(`
		SELECT t.id, t.user_id, t.budget_period_id, t.category_id, c.name,
		       t.wallet_id, w.name, t.destination_wallet_id, dw.name,
		       t.transaction_type, t.adjustment_direction, t.amount, t.admin_fee, t.description, t.occurred_at,
		       t.payment_method, t.counts_toward_variable_budget, t.status,
		       t.idempotency_key, t.created_at, t.updated_at
		FROM transactions t
		LEFT JOIN categories c ON c.id = t.category_id
		LEFT JOIN wallets w ON w.id = t.wallet_id
		LEFT JOIN wallets dw ON dw.id = t.destination_wallet_id
		WHERE %s
		ORDER BY %s
		LIMIT $%d OFFSET $%d
	`, whereClause, orderBy, argIdx, argIdx+1)

	args = append(args, f.PageSize, offset)
	rows, err := r.db.Query(ctx, listQuery, args...)
	if err != nil {
		return domain.ListResult{}, fmt.Errorf("list transactions: %w", err)
	}
	defer rows.Close()

	items := make([]domain.Transaction, 0)
	for rows.Next() {
		var tx domain.Transaction
		if err := rows.Scan(
			&tx.ID, &tx.UserID, &tx.BudgetPeriodID, &tx.CategoryID, &tx.CategoryName,
			&tx.WalletID, &tx.WalletName, &tx.DestinationWalletID, &tx.DestinationWalletName,
			&tx.TransactionType, &tx.AdjustmentDirection, &tx.Amount, &tx.AdminFee, &tx.Description, &tx.OccurredAt,
			&tx.PaymentMethod, &tx.CountsTowardVariableBudget, &tx.Status,
			&tx.IdempotencyKey, &tx.CreatedAt, &tx.UpdatedAt,
		); err != nil {
			return domain.ListResult{}, fmt.Errorf("scan transaction: %w", err)
		}
		items = append(items, tx)
	}
	if err := rows.Err(); err != nil {
		return domain.ListResult{}, fmt.Errorf("iterate transactions: %w", err)
	}

	totalPages := int((totalItems + int64(f.PageSize) - 1) / int64(f.PageSize))
	return domain.ListResult{
		Items:      items,
		Page:       f.Page,
		PageSize:   f.PageSize,
		TotalItems: totalItems,
		TotalPages: totalPages,
	}, nil
}

type UpdateParams struct {
	ID                         uuid.UUID
	UserID                     uuid.UUID
	BudgetPeriodID             *uuid.UUID
	CategoryID                 *uuid.UUID
	WalletID                   *uuid.UUID
	DestinationWalletID        *uuid.UUID
	Amount                     int64
	AdminFee                   int64
	Description                *string
	OccurredAt                 time.Time
	PaymentMethod              *string
	CountsTowardVariableBudget bool
}

func (r *Repository) Update(ctx context.Context, p UpdateParams) (domain.Transaction, error) {
	tag, err := r.db.Exec(ctx, `
		UPDATE transactions
		SET budget_period_id = $3,
		    category_id = $4,
		    wallet_id = $5,
		    destination_wallet_id = $6,
		    amount = $7,
		    admin_fee = $8,
		    description = $9,
		    occurred_at = $10,
		    payment_method = $11,
		    counts_toward_variable_budget = $12,
		    updated_at = now()
		WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
	`,
		p.ID, p.UserID, p.BudgetPeriodID, p.CategoryID, p.WalletID, p.DestinationWalletID,
		p.Amount, p.AdminFee, p.Description, p.OccurredAt.UTC(), p.PaymentMethod, p.CountsTowardVariableBudget,
	)
	if err != nil {
		return domain.Transaction{}, fmt.Errorf("update transaction: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.Transaction{}, domain.ErrTransactionNotFound
	}
	return r.FindByID(ctx, p.UserID, p.ID)
}

func (r *Repository) SoftDelete(ctx context.Context, userID, txID uuid.UUID) error {
	tag, err := r.db.Exec(ctx, `
		UPDATE transactions
		SET deleted_at = now(), updated_at = now()
		WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
	`, txID, userID)
	if err != nil {
		return fmt.Errorf("soft delete transaction: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrTransactionNotFound
	}
	return nil
}
