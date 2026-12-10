package application

import (
	"context"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/profile/domain"
	"fintrack/backend/internal/modules/profile/infrastructure"
	"fintrack/backend/internal/platform/clock"
)

type Repository interface {
	FindByUserID(ctx context.Context, userID uuid.UUID) (domain.FinancialProfile, error)
	UpdateByUserID(ctx context.Context, params infrastructure.UpdateParams) (domain.FinancialProfile, error)
}

type Service struct {
	repo  Repository
	clock clock.Clock
}

func NewService(repo Repository, clk clock.Clock) *Service {
	return &Service{
		repo:  repo,
		clock: clk,
	}
}

func (s *Service) GetProfile(ctx context.Context, userID uuid.UUID) (domain.FinancialProfile, error) {
	return s.repo.FindByUserID(ctx, userID)
}

type UpdateProfileInput struct {
	CurrencyCode       string
	Timezone           string
	PaydayDay          *int16
	NextPaydayOverride *string
	OpeningBalance     int64
}

func (s *Service) UpdateProfile(ctx context.Context, userID uuid.UUID, input UpdateProfileInput) (domain.FinancialProfile, error) {
	currency, err := domain.ValidateCurrency(input.CurrencyCode)
	if err != nil {
		return domain.FinancialProfile{}, err
	}

	tz, err := domain.ValidateTimezone(input.Timezone)
	if err != nil {
		return domain.FinancialProfile{}, err
	}

	parsedOverride, err := domain.ValidatePayday(input.PaydayDay, input.NextPaydayOverride)
	if err != nil {
		return domain.FinancialProfile{}, err
	}

	if err := domain.ValidateOpeningBalance(input.OpeningBalance); err != nil {
		return domain.FinancialProfile{}, err
	}

	loc, _ := time.LoadLocation(tz)
	todayLocal := s.clock.Now().In(loc)
	setupDate := time.Date(todayLocal.Year(), todayLocal.Month(), todayLocal.Day(), 0, 0, 0, 0, time.UTC)

	return s.repo.UpdateByUserID(ctx, infrastructure.UpdateParams{
		UserID:             userID,
		CurrencyCode:       currency,
		Timezone:           tz,
		PaydayDay:          input.PaydayDay,
		NextPaydayOverride: parsedOverride,
		OpeningBalance:     input.OpeningBalance,
		SetupCompletedAt:   &setupDate,
	})
}
