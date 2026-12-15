package infrastructure

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"fintrack/backend/internal/modules/identity/domain"
)

func (r *Repository) CreatePasswordResetToken(ctx context.Context, userID uuid.UUID, tokenHash string, expiresAt time.Time) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin reset token tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Invalidate any previous unused reset tokens for this user
	if _, err := tx.Exec(ctx, `
		UPDATE password_reset_tokens
		SET used_at = now()
		WHERE user_id = $1 AND used_at IS NULL
	`, userID); err != nil {
		return fmt.Errorf("invalidate old reset tokens: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
		VALUES ($1, $2, $3)
	`, userID, tokenHash, expiresAt); err != nil {
		return fmt.Errorf("insert reset token: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit reset token: %w", err)
	}
	return nil
}

// ConsumePasswordResetToken atomically validates the token hash, updates the user's password,
// marks the token used, and revokes all active refresh tokens for that user.
func (r *Repository) ConsumePasswordResetToken(ctx context.Context, tokenHash, newPasswordHash string, now time.Time) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin consume reset tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var tokenID, userID uuid.UUID
	var expiresAt time.Time
	var usedAt *time.Time
	err = tx.QueryRow(ctx, `
		SELECT id, user_id, expires_at, used_at
		FROM password_reset_tokens
		WHERE token_hash = $1
		FOR UPDATE
	`, tokenHash).Scan(&tokenID, &userID, &expiresAt, &usedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.ErrInvalidToken
		}
		return fmt.Errorf("lookup reset token: %w", err)
	}

	if usedAt != nil || !expiresAt.After(now) {
		return domain.ErrInvalidToken
	}

	if _, err := tx.Exec(ctx, `
		UPDATE users
		SET password_hash = $2, updated_at = now()
		WHERE id = $1
	`, userID, newPasswordHash); err != nil {
		return fmt.Errorf("update password hash: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		UPDATE password_reset_tokens
		SET used_at = $2
		WHERE id = $1
	`, tokenID, now); err != nil {
		return fmt.Errorf("mark reset token used: %w", err)
	}

	// Revoke all active refresh sessions so stolen sessions cannot persist after password reset
	if _, err := tx.Exec(ctx, `
		UPDATE refresh_tokens
		SET revoked_at = $2
		WHERE user_id = $1 AND revoked_at IS NULL
	`, userID, now); err != nil {
		return fmt.Errorf("revoke user refresh tokens: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit password reset: %w", err)
	}
	return nil
}
