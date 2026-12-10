package application

import (
	"context"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/category/domain"
)

type Repository interface {
	ListForUser(ctx context.Context, userID uuid.UUID, categoryType string, includeArchived bool) ([]domain.Category, error)
	FindAccessibleByID(ctx context.Context, userID, categoryID uuid.UUID) (domain.Category, error)
	Create(ctx context.Context, userID uuid.UUID, name, categoryType string) (domain.Category, error)
	UpdateName(ctx context.Context, userID, categoryID uuid.UUID, name string) (domain.Category, error)
	Archive(ctx context.Context, userID, categoryID uuid.UUID) (domain.Category, error)
}

type Service struct {
	repo Repository
}

func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

func (s *Service) List(ctx context.Context, userID uuid.UUID, categoryType string, includeArchived bool) ([]domain.Category, error) {
	if categoryType != "" {
		validated, err := domain.ValidateType(categoryType)
		if err != nil {
			return nil, err
		}
		categoryType = validated
	}
	return s.repo.ListForUser(ctx, userID, categoryType, includeArchived)
}

func (s *Service) Create(ctx context.Context, userID uuid.UUID, rawName, rawType string) (domain.Category, error) {
	name, err := domain.NormalizeName(rawName)
	if err != nil {
		return domain.Category{}, err
	}
	catType, err := domain.ValidateType(rawType)
	if err != nil {
		return domain.Category{}, err
	}
	return s.repo.Create(ctx, userID, name, catType)
}

func (s *Service) Update(ctx context.Context, userID, categoryID uuid.UUID, rawName string) (domain.Category, error) {
	name, err := domain.NormalizeName(rawName)
	if err != nil {
		return domain.Category{}, err
	}

	existing, err := s.repo.FindAccessibleByID(ctx, userID, categoryID)
	if err != nil {
		return domain.Category{}, err
	}
	if existing.IsDefault || existing.UserID == nil {
		return domain.Category{}, domain.ErrCannotModifyDefault
	}

	return s.repo.UpdateName(ctx, userID, categoryID, name)
}

func (s *Service) Archive(ctx context.Context, userID, categoryID uuid.UUID) (domain.Category, error) {
	existing, err := s.repo.FindAccessibleByID(ctx, userID, categoryID)
	if err != nil {
		return domain.Category{}, err
	}
	if existing.IsDefault || existing.UserID == nil {
		return domain.Category{}, domain.ErrCannotModifyDefault
	}

	return s.repo.Archive(ctx, userID, categoryID)
}
