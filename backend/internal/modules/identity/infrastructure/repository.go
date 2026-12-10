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

	"fintrack/backend/internal/modules/identity/domain"
)

type Repository struct {
	db *pgxpool.Pool
}

func NewRepository(db *pgxpool.Pool) *Repository {
	return &Repository{db: db}
}

// CreateUserWithProfile creates the user and their default financial_profiles row atomically.
func (r *Repository) CreateUserWithProfile(ctx context.Context, email, passwordHash, displayName, defaultTimezone string) (domain.User, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return domain.User{}, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var user domain.User
	err = tx.QueryRow(ctx, `
		INSERT INTO users (email, password_hash, display_name)
		VALUES ($1, $2, $3)
		RETURNING id, email, password_hash, display_name, email_verified_at, created_at, updated_at
	`, email, passwordHash, displayName).Scan(
		&user.ID,
		&user.Email,
		&user.PasswordHash,
		&user.DisplayName,
		&user.EmailVerifiedAt,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return domain.User{}, domain.ErrEmailAlreadyExists
		}
		return domain.User{}, fmt.Errorf("insert user: %w", err)
	}

	if defaultTimezone == "" {
		defaultTimezone = "Asia/Jakarta"
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO financial_profiles (user_id, currency_code, timezone, opening_balance)
		VALUES ($1, 'IDR', $2, 0)
	`, user.ID, defaultTimezone)
	if err != nil {
		return domain.User{}, fmt.Errorf("insert default financial profile: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.User{}, fmt.Errorf("commit tx: %w", err)
	}

	return user, nil
}

func (r *Repository) FindUserByEmail(ctx context.Context, email string) (domain.User, error) {
	var user domain.User
	err := r.db.QueryRow(ctx, `
		SELECT id, email, password_hash, display_name, email_verified_at, created_at, updated_at
		FROM users
		WHERE lower(email) = lower($1)
	`, email).Scan(
		&user.ID,
		&user.Email,
		&user.PasswordHash,
		&user.DisplayName,
		&user.EmailVerifiedAt,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.User{}, domain.ErrUserNotFound
		}
		return domain.User{}, fmt.Errorf("find user by email: %w", err)
	}
	return user, nil
}

func (r *Repository) FindUserByID(ctx context.Context, userID uuid.UUID) (domain.User, error) {
	var user domain.User
	err := r.db.QueryRow(ctx, `
		SELECT id, email, password_hash, display_name, email_verified_at, created_at, updated_at
		FROM users
		WHERE id = $1
	`, userID).Scan(
		&user.ID,
		&user.Email,
		&user.PasswordHash,
		&user.DisplayName,
		&user.EmailVerifiedAt,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.User{}, domain.ErrUserNotFound
		}
		return domain.User{}, fmt.Errorf("find user by id: %w", err)
	}
	return user, nil
}

func (r *Repository) UpdateUser(ctx context.Context, userID uuid.UUID, email, displayName string, newPasswordHash *string) (domain.User, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return domain.User{}, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var user domain.User
	if newPasswordHash != nil {
		err = tx.QueryRow(ctx, `
			UPDATE users
			SET email = $2, display_name = $3, password_hash = $4, updated_at = now()
			WHERE id = $1
			RETURNING id, email, password_hash, display_name, email_verified_at, created_at, updated_at
		`, userID, email, displayName, *newPasswordHash).Scan(
			&user.ID, &user.Email, &user.PasswordHash, &user.DisplayName, &user.EmailVerifiedAt, &user.CreatedAt, &user.UpdatedAt,
		)
	} else {
		err = tx.QueryRow(ctx, `
			UPDATE users
			SET email = $2, display_name = $3, updated_at = now()
			WHERE id = $1
			RETURNING id, email, password_hash, display_name, email_verified_at, created_at, updated_at
		`, userID, email, displayName).Scan(
			&user.ID, &user.Email, &user.PasswordHash, &user.DisplayName, &user.EmailVerifiedAt, &user.CreatedAt, &user.UpdatedAt,
		)
	}
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return domain.User{}, domain.ErrEmailAlreadyExists
		}
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.User{}, domain.ErrUserNotFound
		}
		return domain.User{}, fmt.Errorf("update user: %w", err)
	}

	// Revoke all active refresh tokens when password changes (security doc Section 3.3).
	if newPasswordHash != nil {
		if _, err := tx.Exec(ctx, `
			UPDATE refresh_tokens
			SET revoked_at = now()
			WHERE user_id = $1 AND revoked_at IS NULL
		`, userID); err != nil {
			return domain.User{}, fmt.Errorf("revoke refresh tokens on password change: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.User{}, fmt.Errorf("commit tx: %w", err)
	}
	return user, nil
}

func (r *Repository) StoreRefreshToken(ctx context.Context, userID, familyID uuid.UUID, tokenHash string, expiresAt time.Time) (uuid.UUID, error) {
	var id uuid.UUID
	err := r.db.QueryRow(ctx, `
		INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at)
		VALUES ($1, $2, $3, $4)
		RETURNING id
	`, userID, tokenHash, familyID, expiresAt).Scan(&id)
	if err != nil {
		return uuid.Nil, fmt.Errorf("store refresh token: %w", err)
	}
	return id, nil
}

func (r *Repository) FindRefreshTokenByHash(ctx context.Context, tokenHash string) (domain.RefreshToken, error) {
	var rt domain.RefreshToken
	err := r.db.QueryRow(ctx, `
		SELECT id, user_id, token_hash, family_id, expires_at, revoked_at, replaced_by_id, created_at
		FROM refresh_tokens
		WHERE token_hash = $1
	`, tokenHash).Scan(
		&rt.ID,
		&rt.UserID,
		&rt.TokenHash,
		&rt.FamilyID,
		&rt.ExpiresAt,
		&rt.RevokedAt,
		&rt.ReplacedByID,
		&rt.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.RefreshToken{}, domain.ErrInvalidToken
		}
		return domain.RefreshToken{}, fmt.Errorf("find refresh token: %w", err)
	}
	return rt, nil
}

func (r *Repository) RotateRefreshToken(ctx context.Context, oldTokenID, userID, familyID uuid.UUID, newTokenHash string, newExpiresAt time.Time) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var newID uuid.UUID
	err = tx.QueryRow(ctx, `
		INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at)
		VALUES ($1, $2, $3, $4)
		RETURNING id
	`, userID, newTokenHash, familyID, newExpiresAt).Scan(&newID)
	if err != nil {
		return fmt.Errorf("insert rotated refresh token: %w", err)
	}

	tag, err := tx.Exec(ctx, `
		UPDATE refresh_tokens
		SET revoked_at = now(), replaced_by_id = $2
		WHERE id = $1 AND revoked_at IS NULL
	`, oldTokenID, newID)
	if err != nil {
		return fmt.Errorf("revoke old refresh token: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrTokenReused
	}

	return tx.Commit(ctx)
}

func (r *Repository) RevokeTokenFamily(ctx context.Context, familyID uuid.UUID) error {
	_, err := r.db.Exec(ctx, `
		UPDATE refresh_tokens
		SET revoked_at = now()
		WHERE family_id = $1 AND revoked_at IS NULL
	`, familyID)
	return err
}

func (r *Repository) RevokeRefreshTokenByHash(ctx context.Context, tokenHash string) error {
	_, err := r.db.Exec(ctx, `
		UPDATE refresh_tokens
		SET revoked_at = now()
		WHERE token_hash = $1 AND revoked_at IS NULL
	`, tokenHash)
	return err
}
