package infrastructure

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"fintrack/backend/internal/modules/category/domain"
)

type Repository struct {
	db *pgxpool.Pool
}

func NewRepository(db *pgxpool.Pool) *Repository {
	return &Repository{db: db}
}

func (r *Repository) ListForUser(ctx context.Context, userID uuid.UUID, categoryType string, includeArchived bool) ([]domain.Category, error) {
	query := `
		SELECT id, user_id, name, category_type, is_default, is_archived, created_at, updated_at
		FROM categories
		WHERE (user_id IS NULL OR user_id = $1)
		  AND ($2 = '' OR category_type = $2)
		  AND ($3 = true OR is_archived = false)
		ORDER BY category_type ASC, is_default DESC, lower(name) ASC
	`
	rows, err := r.db.Query(ctx, query, userID, categoryType, includeArchived)
	if err != nil {
		return nil, fmt.Errorf("list categories: %w", err)
	}
	defer rows.Close()

	categories := make([]domain.Category, 0)
	for rows.Next() {
		var c domain.Category
		if err := rows.Scan(
			&c.ID,
			&c.UserID,
			&c.Name,
			&c.CategoryType,
			&c.IsDefault,
			&c.IsArchived,
			&c.CreatedAt,
			&c.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan category: %w", err)
		}
		categories = append(categories, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate categories: %w", err)
	}
	return categories, nil
}

func (r *Repository) FindAccessibleByID(ctx context.Context, userID, categoryID uuid.UUID) (domain.Category, error) {
	var c domain.Category
	err := r.db.QueryRow(ctx, `
		SELECT id, user_id, name, category_type, is_default, is_archived, created_at, updated_at
		FROM categories
		WHERE id = $1 AND (user_id IS NULL OR user_id = $2)
	`, categoryID, userID).Scan(
		&c.ID,
		&c.UserID,
		&c.Name,
		&c.CategoryType,
		&c.IsDefault,
		&c.IsArchived,
		&c.CreatedAt,
		&c.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Category{}, domain.ErrCategoryNotFound
		}
		return domain.Category{}, fmt.Errorf("find category: %w", err)
	}
	return c, nil
}

func (r *Repository) Create(ctx context.Context, userID uuid.UUID, name, categoryType string) (domain.Category, error) {
	var c domain.Category
	err := r.db.QueryRow(ctx, `
		INSERT INTO categories (user_id, name, category_type, is_default, is_archived)
		VALUES ($1, $2, $3, false, false)
		RETURNING id, user_id, name, category_type, is_default, is_archived, created_at, updated_at
	`, userID, name, categoryType).Scan(
		&c.ID,
		&c.UserID,
		&c.Name,
		&c.CategoryType,
		&c.IsDefault,
		&c.IsArchived,
		&c.CreatedAt,
		&c.UpdatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return domain.Category{}, domain.ErrCategoryDuplicate
		}
		return domain.Category{}, fmt.Errorf("insert category: %w", err)
	}
	return c, nil
}

func (r *Repository) UpdateName(ctx context.Context, userID, categoryID uuid.UUID, name string) (domain.Category, error) {
	var c domain.Category
	err := r.db.QueryRow(ctx, `
		UPDATE categories
		SET name = $3, updated_at = now()
		WHERE id = $1 AND user_id = $2 AND is_default = false
		RETURNING id, user_id, name, category_type, is_default, is_archived, created_at, updated_at
	`, categoryID, userID, name).Scan(
		&c.ID,
		&c.UserID,
		&c.Name,
		&c.CategoryType,
		&c.IsDefault,
		&c.IsArchived,
		&c.CreatedAt,
		&c.UpdatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return domain.Category{}, domain.ErrCategoryDuplicate
		}
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Category{}, domain.ErrCategoryNotFound
		}
		return domain.Category{}, fmt.Errorf("update category: %w", err)
	}
	return c, nil
}

func (r *Repository) Archive(ctx context.Context, userID, categoryID uuid.UUID) (domain.Category, error) {
	var c domain.Category
	err := r.db.QueryRow(ctx, `
		UPDATE categories
		SET is_archived = true, updated_at = now()
		WHERE id = $1 AND user_id = $2 AND is_default = false
		RETURNING id, user_id, name, category_type, is_default, is_archived, created_at, updated_at
	`, categoryID, userID).Scan(
		&c.ID,
		&c.UserID,
		&c.Name,
		&c.CategoryType,
		&c.IsDefault,
		&c.IsArchived,
		&c.CreatedAt,
		&c.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.Category{}, domain.ErrCategoryNotFound
		}
		return domain.Category{}, fmt.Errorf("archive category: %w", err)
	}
	return c, nil
}
