package application

import (
	"context"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/recurring/domain"
	"fintrack/backend/internal/modules/recurring/infrastructure"
	"fintrack/backend/internal/platform/clock"
)

type Repository interface {
	GetUserTimezone(ctx context.Context, userID uuid.UUID) (string, error)
	ListTemplates(ctx context.Context, userID uuid.UUID) ([]domain.RecurringTemplate, error)
	FindTemplateByID(ctx context.Context, userID, templateID uuid.UUID) (domain.RecurringTemplate, error)
	CreateTemplate(ctx context.Context, p infrastructure.CreateTemplateParams) (domain.RecurringTemplate, error)
	UpdateTemplate(ctx context.Context, p infrastructure.UpdateTemplateParams) (domain.RecurringTemplate, error)
	DeleteTemplate(ctx context.Context, userID, templateID uuid.UUID) error
	GenerateForTemplate(ctx context.Context, userID, templateID uuid.UUID, tz string) (domain.GeneratedResult, error)
	ListDueTemplateIDs(ctx context.Context, userID uuid.UUID, todayLocal time.Time) ([]uuid.UUID, error)
}

type Service struct {
	repo  Repository
	clock clock.Clock
}

func NewService(repo Repository, clk clock.Clock) *Service {
	return &Service{repo: repo, clock: clk}
}

type CreateTemplateInput struct {
	UserID                     uuid.UUID
	CategoryID                 *uuid.UUID
	TransactionType            string
	Amount                     int64
	Description                string
	PaymentMethod              *string
	CountsTowardVariableBudget bool
	Frequency                  string
	DayOfMonth                 *int16
	NextRunDate                string
}

type UpdateTemplateInput struct {
	UserID                     uuid.UUID
	TemplateID                 uuid.UUID
	CategoryID                 *uuid.UUID
	CategoryProvided           bool
	Amount                     *int64
	Description                *string
	PaymentMethod              *string
	PaymentMethodProvided      bool
	CountsTowardVariableBudget *bool
	Frequency                  *string
	DayOfMonth                 *int16
	DayOfMonthProvided         bool
	NextRunDate                *string
	IsActive                   *bool
}

func (s *Service) ListTemplates(ctx context.Context, userID uuid.UUID) ([]domain.RecurringTemplate, error) {
	return s.repo.ListTemplates(ctx, userID)
}

func (s *Service) CreateTemplate(ctx context.Context, in CreateTemplateInput) (domain.RecurringTemplate, error) {
	txType, err := domain.ValidateTransactionType(in.TransactionType)
	if err != nil {
		return domain.RecurringTemplate{}, err
	}
	if err := domain.ValidateAmount(in.Amount); err != nil {
		return domain.RecurringTemplate{}, err
	}
	desc, err := domain.NormalizeDescription(in.Description)
	if err != nil {
		return domain.RecurringTemplate{}, err
	}
	pm, err := domain.ValidatePaymentMethod(in.PaymentMethod)
	if err != nil {
		return domain.RecurringTemplate{}, err
	}
	freq, err := domain.ValidateFrequency(in.Frequency)
	if err != nil {
		return domain.RecurringTemplate{}, err
	}
	if err := domain.ValidateDayOfMonth(in.DayOfMonth); err != nil {
		return domain.RecurringTemplate{}, err
	}
	nextRun, err := domain.ParseDate(in.NextRunDate)
	if err != nil {
		return domain.RecurringTemplate{}, err
	}

	dayOfMonth := in.DayOfMonth
	if freq == domain.FreqMonthly && dayOfMonth == nil {
		d := int16(nextRun.Day())
		dayOfMonth = &d
	}
	if freq != domain.FreqMonthly {
		dayOfMonth = nil
	}

	countsVar := in.CountsTowardVariableBudget
	if txType == domain.TypeIncome {
		countsVar = false
		pm = nil
	}

	return s.repo.CreateTemplate(ctx, infrastructure.CreateTemplateParams{
		UserID:                     in.UserID,
		CategoryID:                 in.CategoryID,
		TransactionType:            txType,
		Amount:                     in.Amount,
		Description:                desc,
		PaymentMethod:              pm,
		CountsTowardVariableBudget: countsVar,
		Frequency:                  freq,
		DayOfMonth:                 dayOfMonth,
		NextRunDate:                nextRun,
	})
}

func (s *Service) UpdateTemplate(ctx context.Context, in UpdateTemplateInput) (domain.RecurringTemplate, error) {
	p := infrastructure.UpdateTemplateParams{
		UserID:                     in.UserID,
		TemplateID:                 in.TemplateID,
		CategoryID:                 in.CategoryID,
		CategoryProvided:           in.CategoryProvided,
		CountsTowardVariableBudget: in.CountsTowardVariableBudget,
		DayOfMonthProvided:         in.DayOfMonthProvided,
		IsActive:                   in.IsActive,
	}

	if in.Amount != nil {
		if err := domain.ValidateAmount(*in.Amount); err != nil {
			return domain.RecurringTemplate{}, err
		}
		p.Amount = in.Amount
	}
	if in.Description != nil {
		d, err := domain.NormalizeDescription(*in.Description)
		if err != nil {
			return domain.RecurringTemplate{}, err
		}
		p.Description = &d
	}
	if in.PaymentMethodProvided {
		pm, err := domain.ValidatePaymentMethod(in.PaymentMethod)
		if err != nil {
			return domain.RecurringTemplate{}, err
		}
		p.PaymentMethod = pm
		p.PaymentMethodProvided = true
	}
	if in.Frequency != nil {
		f, err := domain.ValidateFrequency(*in.Frequency)
		if err != nil {
			return domain.RecurringTemplate{}, err
		}
		p.Frequency = &f
	}
	if in.DayOfMonthProvided {
		if err := domain.ValidateDayOfMonth(in.DayOfMonth); err != nil {
			return domain.RecurringTemplate{}, err
		}
		p.DayOfMonth = in.DayOfMonth
	}
	if in.NextRunDate != nil {
		dt, err := domain.ParseDate(*in.NextRunDate)
		if err != nil {
			return domain.RecurringTemplate{}, err
		}
		p.NextRunDate = &dt
	}

	return s.repo.UpdateTemplate(ctx, p)
}

func (s *Service) DeleteTemplate(ctx context.Context, userID, templateID uuid.UUID) error {
	return s.repo.DeleteTemplate(ctx, userID, templateID)
}

func (s *Service) GenerateNow(ctx context.Context, userID, templateID uuid.UUID) (domain.GeneratedResult, error) {
	tz, err := s.repo.GetUserTimezone(ctx, userID)
	if err != nil {
		return domain.GeneratedResult{}, err
	}
	return s.repo.GenerateForTemplate(ctx, userID, templateID, tz)
}

// ProcessDue generates all due occurrences (next_run_date <= today in user's local timezone), capped safely at 50 per call.
func (s *Service) ProcessDue(ctx context.Context, userID uuid.UUID) (domain.ProcessDueResult, error) {
	tz, err := s.repo.GetUserTimezone(ctx, userID)
	if err != nil {
		return domain.ProcessDueResult{}, err
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		loc = time.UTC
	}
	nowLocal := s.clock.Now().In(loc)
	todayLocal := time.Date(nowLocal.Year(), nowLocal.Month(), nowLocal.Day(), 0, 0, 0, 0, time.UTC)

	const maxGenerations = 50
	results := make([]domain.GeneratedResult, 0)

	for len(results) < maxGenerations {
		dueIDs, err := s.repo.ListDueTemplateIDs(ctx, userID, todayLocal)
		if err != nil {
			return domain.ProcessDueResult{}, err
		}
		if len(dueIDs) == 0 {
			break
		}
		for _, id := range dueIDs {
			if len(results) >= maxGenerations {
				break
			}
			res, err := s.repo.GenerateForTemplate(ctx, userID, id, tz)
			if err != nil {
				return domain.ProcessDueResult{}, err
			}
			results = append(results, res)
		}
	}

	return domain.ProcessDueResult{
		ProcessedCount: len(results),
		Results:        results,
	}, nil
}
