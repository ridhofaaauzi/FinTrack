package infrastructure

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"fintrack/backend/internal/modules/wallet/domain"
)

type Repository struct {
	db *pgxpool.Pool
}

func NewRepository(db *pgxpool.Pool) *Repository {
	return &Repository{db: db}
}

type CreateParams struct {
	UserID         uuid.UUID
	Name           string
	WalletType     string
	OpeningBalance int64
	Color          string
}

type UpdateParams struct {
	ID             uuid.UUID
	UserID         uuid.UUID
	Name           string
	WalletType     string
	OpeningBalance int64
	Color          string
	IsArchived     bool
}

// ListWithBalances computes each wallet's live balance from posted transactions in a single query.
func (r *Repository) ListWithBalances(ctx context.Context, userID uuid.UUID, includeArchived bool) ([]domain.Wallet, error) {
	rows, err := r.db.Query(ctx, `
		WITH wallet_flows AS (
			SELECT
				wallet_id AS wid,
				SUM(CASE
					WHEN transaction_type = 'income' THEN amount
					WHEN transaction_type IN ('expense', 'transfer') THEN -(amount + admin_fee)
					WHEN transaction_type = 'adjustment' AND adjustment_direction = 'in' THEN amount
					WHEN transaction_type = 'adjustment' AND adjustment_direction = 'out' THEN -amount
					ELSE 0
				END) AS delta
			FROM transactions
			WHERE user_id = $1
			  AND deleted_at IS NULL
			  AND status = 'posted'
			  AND wallet_id IS NOT NULL
			GROUP BY wallet_id
		),
		dest_flows AS (
			SELECT
				destination_wallet_id AS wid,
				SUM(amount) AS delta
			FROM transactions
			WHERE user_id = $1
			  AND deleted_at IS NULL
			  AND status = 'posted'
			  AND transaction_type = 'transfer'
			  AND destination_wallet_id IS NOT NULL
			GROUP BY destination_wallet_id
		)
		SELECT
			w.id,
			w.user_id,
			w.name,
			w.wallet_type,
			w.opening_balance,
			(w.opening_balance + COALESCE(wf.delta, 0) + COALESCE(df.delta, 0))::BIGINT AS current_balance,
			w.color,
			w.is_archived,
			w.created_at,
			w.updated_at
		FROM wallets w
		LEFT JOIN wallet_flows wf ON wf.wid = w.id
		LEFT JOIN dest_flows df ON df.wid = w.id
		WHERE w.user_id = $1
		  AND ($2::BOOLEAN OR w.is_archived = false)
		ORDER BY w.is_archived ASC, w.created_at ASC
	`, userID, includeArchived)
	if err != nil {
		return nil, fmt.Errorf("list wallets with balances: %w", err)
	}
	defer rows.Close()

	res := make([]domain.Wallet, 0)
	for rows.Next() {
		var w domain.Wallet
		if err := rows.Scan(
			&w.ID, &w.UserID, &w.Name, &w.WalletType,
			&w.OpeningBalance, &w.CurrentBalance,
			&w.Color, &w.IsArchived, &w.CreatedAt, &w.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan wallet: %w", err)
		}
		res = append(res, w)
	}
	return res, rows.Err()
}

func (r *Repository) FindByID(ctx context.Context, userID, id uuid.UUID) (domain.Wallet, error) {
	var w domain.Wallet
	err := r.db.QueryRow(ctx, `
		SELECT id, user_id, name, wallet_type, opening_balance, opening_balance, color, is_archived, created_at, updated_at
		FROM wallets
		WHERE id = $1 AND user_id = $2
	`, id, userID).Scan(
		&w.ID, &w.UserID, &w.Name, &w.WalletType,
		&w.OpeningBalance, &w.CurrentBalance,
		&w.Color, &w.IsArchived, &w.CreatedAt, &w.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Wallet{}, domain.ErrWalletNotFound
		}
		return domain.Wallet{}, fmt.Errorf("find wallet: %w", err)
	}
	return w, nil
}

func (r *Repository) Create(ctx context.Context, p CreateParams) (domain.Wallet, error) {
	var w domain.Wallet
	err := r.db.QueryRow(ctx, `
		INSERT INTO wallets (user_id, name, wallet_type, opening_balance, color)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, user_id, name, wallet_type, opening_balance, opening_balance, color, is_archived, created_at, updated_at
	`, p.UserID, p.Name, p.WalletType, p.OpeningBalance, p.Color).Scan(
		&w.ID, &w.UserID, &w.Name, &w.WalletType,
		&w.OpeningBalance, &w.CurrentBalance,
		&w.Color, &w.IsArchived, &w.CreatedAt, &w.UpdatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return domain.Wallet{}, domain.ErrDuplicateWallet
		}
		return domain.Wallet{}, fmt.Errorf("create wallet: %w", err)
	}
	return w, nil
}

func (r *Repository) Update(ctx context.Context, p UpdateParams) (domain.Wallet, error) {
	var w domain.Wallet
	err := r.db.QueryRow(ctx, `
		UPDATE wallets
		SET name = $3,
		    wallet_type = $4,
		    opening_balance = $5,
		    color = $6,
		    is_archived = $7,
		    updated_at = now()
		WHERE id = $1 AND user_id = $2
		RETURNING id, user_id, name, wallet_type, opening_balance, opening_balance, color, is_archived, created_at, updated_at
	`, p.ID, p.UserID, p.Name, p.WalletType, p.OpeningBalance, p.Color, p.IsArchived).Scan(
		&w.ID, &w.UserID, &w.Name, &w.WalletType,
		&w.OpeningBalance, &w.CurrentBalance,
		&w.Color, &w.IsArchived, &w.CreatedAt, &w.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Wallet{}, domain.ErrWalletNotFound
		}
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return domain.Wallet{}, domain.ErrDuplicateWallet
		}
		return domain.Wallet{}, fmt.Errorf("update wallet: %w", err)
	}
	return w, nil
}

func (r *Repository) Archive(ctx context.Context, userID, id uuid.UUID) (domain.Wallet, error) {
	var w domain.Wallet
	err := r.db.QueryRow(ctx, `
		UPDATE wallets
		SET is_archived = true, updated_at = now()
		WHERE id = $1 AND user_id = $2
		RETURNING id, user_id, name, wallet_type, opening_balance, opening_balance, color, is_archived, created_at, updated_at
	`, id, userID).Scan(
		&w.ID, &w.UserID, &w.Name, &w.WalletType,
		&w.OpeningBalance, &w.CurrentBalance,
		&w.Color, &w.IsArchived, &w.CreatedAt, &w.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Wallet{}, domain.ErrWalletNotFound
		}
		return domain.Wallet{}, fmt.Errorf("archive wallet: %w", err)
	}
	return w, nil
}

type ReconcileParams struct {
	UserID        uuid.UUID
	WalletID      uuid.UUID
	ActualBalance int64
	Note          string
	OccurredAt    time.Time
}

// Reconcile compares a wallet's book balance with actualBalance and, when they differ,
// atomically records a posted 'adjustment' transaction so the change has a full audit trail.
func (r *Repository) Reconcile(ctx context.Context, p ReconcileParams) (domain.ReconcileResult, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return domain.ReconcileResult{}, fmt.Errorf("begin reconcile tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var w domain.Wallet
	err = tx.QueryRow(ctx, `
		SELECT id, user_id, name, wallet_type, opening_balance, color, is_archived, created_at, updated_at
		FROM wallets
		WHERE id = $1 AND user_id = $2
		FOR UPDATE
	`, p.WalletID, p.UserID).Scan(
		&w.ID, &w.UserID, &w.Name, &w.WalletType,
		&w.OpeningBalance, &w.Color, &w.IsArchived, &w.CreatedAt, &w.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ReconcileResult{}, domain.ErrWalletNotFound
		}
		return domain.ReconcileResult{}, fmt.Errorf("lock wallet for reconcile: %w", err)
	}

	var delta int64
	err = tx.QueryRow(ctx, `
		SELECT
			COALESCE(SUM(CASE
				WHEN wallet_id = $2 AND transaction_type = 'income' THEN amount
				WHEN wallet_id = $2 AND transaction_type IN ('expense', 'transfer') THEN -(amount + admin_fee)
				WHEN wallet_id = $2 AND transaction_type = 'adjustment' AND adjustment_direction = 'in' THEN amount
				WHEN wallet_id = $2 AND transaction_type = 'adjustment' AND adjustment_direction = 'out' THEN -amount
				ELSE 0
			END), 0)::BIGINT
			+ COALESCE(SUM(CASE
				WHEN destination_wallet_id = $2 AND transaction_type = 'transfer' THEN amount
				ELSE 0
			END), 0)::BIGINT
		FROM transactions
		WHERE user_id = $1
		  AND status = 'posted'
		  AND deleted_at IS NULL
	`, p.UserID, p.WalletID).Scan(&delta)
	if err != nil {
		return domain.ReconcileResult{}, fmt.Errorf("compute book balance: %w", err)
	}

	bookBalance := w.OpeningBalance + delta
	diff := p.ActualBalance - bookBalance
	w.CurrentBalance = p.ActualBalance

	var txID *uuid.UUID
	if diff != 0 {
		dir := "in"
		absDiff := diff
		if diff < 0 {
			dir = "out"
			absDiff = -diff
		}
		desc := p.Note
		if desc == "" {
			desc = "Rekonsiliasi saldo dompet"
		}

		var createdID uuid.UUID
		err = tx.QueryRow(ctx, `
			INSERT INTO transactions (
				user_id, wallet_id, transaction_type, adjustment_direction,
				amount, admin_fee, description, occurred_at,
				counts_toward_variable_budget, status
			)
			VALUES ($1, $2, 'adjustment', $3, $4, 0, $5, $6, false, 'posted')
			RETURNING id
		`, p.UserID, p.WalletID, dir, absDiff, desc, p.OccurredAt.UTC()).Scan(&createdID)
		if err != nil {
			return domain.ReconcileResult{}, fmt.Errorf("insert adjustment transaction: %w", err)
		}
		txID = &createdID
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.ReconcileResult{}, fmt.Errorf("commit reconcile tx: %w", err)
	}

	return domain.ReconcileResult{
		Wallet:        w,
		BookBalance:   bookBalance,
		ActualBalance: p.ActualBalance,
		Difference:    diff,
		TransactionID: txID,
	}, nil
}
