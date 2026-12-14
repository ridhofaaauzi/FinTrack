package application

import (
	"context"
	"sort"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/savings/domain"
	"fintrack/backend/internal/modules/savings/infrastructure"
)

type Repository interface {
	ListGoalsWithTotals(ctx context.Context, userID uuid.UUID, includeArchived bool) ([]domain.SavingsGoal, error)
	FindGoalByID(ctx context.Context, userID, goalID uuid.UUID) (domain.SavingsGoal, error)
	ListContributions(ctx context.Context, userID, goalID uuid.UUID) ([]domain.SavingsContribution, error)
	CreateGoal(ctx context.Context, p infrastructure.CreateGoalParams) (domain.SavingsGoal, error)
	UpdateGoal(ctx context.Context, p infrastructure.UpdateGoalParams) (domain.SavingsGoal, error)
	AddContribution(ctx context.Context, p infrastructure.AddContributionParams) (domain.SavingsContribution, domain.SavingsGoal, error)
	DeleteContribution(ctx context.Context, userID, goalID, contribID uuid.UUID) (domain.SavingsGoal, error)
}

type Service struct {
	repo Repository
}

func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

func (s *Service) ListGoals(ctx context.Context, userID uuid.UUID, includeArchived bool) (domain.SavingsOverview, error) {
	goals, err := s.repo.ListGoalsWithTotals(ctx, userID, includeArchived)
	if err != nil {
		return domain.SavingsOverview{}, err
	}

	byInstrument := make(map[string]*domain.InstrumentSummary)
	var totalCollected, totalTarget int64

	for _, g := range goals {
		if g.Status == domain.StatusArchived {
			continue
		}
		totalCollected += g.CollectedAmount
		totalTarget += g.TargetAmount

		sum, ok := byInstrument[g.InstrumentType]
		if !ok {
			sum = &domain.InstrumentSummary{InstrumentType: g.InstrumentType}
			byInstrument[g.InstrumentType] = sum
		}
		sum.GoalCount++
		sum.CollectedAmount += g.CollectedAmount
		sum.TargetAmount += g.TargetAmount
	}

	summaryList := make([]domain.InstrumentSummary, 0, len(byInstrument))
	for _, v := range byInstrument {
		summaryList = append(summaryList, *v)
	}
	sort.Slice(summaryList, func(i, j int) bool {
		if summaryList[i].CollectedAmount != summaryList[j].CollectedAmount {
			return summaryList[i].CollectedAmount > summaryList[j].CollectedAmount
		}
		return summaryList[i].InstrumentType < summaryList[j].InstrumentType
	})

	return domain.SavingsOverview{
		Goals:               goals,
		SummaryByInstrument: summaryList,
		TotalCollected:      totalCollected,
		TotalTarget:         totalTarget,
		Currency:            "IDR",
	}, nil
}

func (s *Service) GetGoalDetail(ctx context.Context, userID, goalID uuid.UUID) (domain.GoalDetail, error) {
	goal, err := s.repo.FindGoalByID(ctx, userID, goalID)
	if err != nil {
		return domain.GoalDetail{}, err
	}
	contribs, err := s.repo.ListContributions(ctx, userID, goalID)
	if err != nil {
		return domain.GoalDetail{}, err
	}
	return domain.GoalDetail{
		Goal:          goal,
		Contributions: contribs,
	}, nil
}

type CreateGoalInput struct {
	UserID                uuid.UUID
	Name                  string
	InstrumentType        string
	PlatformName          *string
	TargetAmount          int64
	CurrentEstimatedValue *int64
	TargetDate            *string
}

func (s *Service) CreateGoal(ctx context.Context, in CreateGoalInput) (domain.SavingsGoal, error) {
	name, err := domain.NormalizeGoalName(in.Name)
	if err != nil {
		return domain.SavingsGoal{}, err
	}
	inst, err := domain.ValidateInstrument(in.InstrumentType)
	if err != nil {
		return domain.SavingsGoal{}, err
	}
	platform, err := domain.NormalizePlatformName(in.PlatformName)
	if err != nil {
		return domain.SavingsGoal{}, err
	}
	if err := domain.ValidateTargetAmount(in.TargetAmount); err != nil {
		return domain.SavingsGoal{}, err
	}
	if err := domain.ValidateEstimatedValue(in.CurrentEstimatedValue); err != nil {
		return domain.SavingsGoal{}, err
	}
	targetDate, err := domain.ParseOptionalDate(in.TargetDate, domain.ErrInvalidTargetDate)
	if err != nil {
		return domain.SavingsGoal{}, err
	}

	return s.repo.CreateGoal(ctx, infrastructure.CreateGoalParams{
		UserID:                in.UserID,
		Name:                  name,
		InstrumentType:        inst,
		PlatformName:          platform,
		TargetAmount:          in.TargetAmount,
		CurrentEstimatedValue: in.CurrentEstimatedValue,
		TargetDate:            targetDate,
	})
}

type UpdateGoalInput struct {
	UserID                uuid.UUID
	GoalID                uuid.UUID
	Name                  *string
	InstrumentType        *string
	PlatformName          *string
	TargetAmount          *int64
	CurrentEstimatedValue *int64
	TargetDate            *string
	Status                *string
}

func (s *Service) UpdateGoal(ctx context.Context, in UpdateGoalInput) (domain.SavingsGoal, error) {
	existing, err := s.repo.FindGoalByID(ctx, in.UserID, in.GoalID)
	if err != nil {
		return domain.SavingsGoal{}, err
	}

	name := existing.Name
	if in.Name != nil {
		n, err := domain.NormalizeGoalName(*in.Name)
		if err != nil {
			return domain.SavingsGoal{}, err
		}
		name = n
	}

	inst := existing.InstrumentType
	if in.InstrumentType != nil {
		v, err := domain.ValidateInstrument(*in.InstrumentType)
		if err != nil {
			return domain.SavingsGoal{}, err
		}
		inst = v
	}

	platform := existing.PlatformName
	if in.PlatformName != nil {
		p, err := domain.NormalizePlatformName(in.PlatformName)
		if err != nil {
			return domain.SavingsGoal{}, err
		}
		platform = p
	}

	targetAmount := existing.TargetAmount
	if in.TargetAmount != nil {
		if err := domain.ValidateTargetAmount(*in.TargetAmount); err != nil {
			return domain.SavingsGoal{}, err
		}
		targetAmount = *in.TargetAmount
	}

	estimated := existing.CurrentEstimatedValue
	if in.CurrentEstimatedValue != nil {
		if err := domain.ValidateEstimatedValue(in.CurrentEstimatedValue); err != nil {
			return domain.SavingsGoal{}, err
		}
		estimated = in.CurrentEstimatedValue
	}

	var targetDate *time.Time
	if existing.TargetDate != nil {
		t, _ := time.Parse("2006-01-02", *existing.TargetDate)
		targetDate = &t
	}
	if in.TargetDate != nil {
		td, err := domain.ParseOptionalDate(in.TargetDate, domain.ErrInvalidTargetDate)
		if err != nil {
			return domain.SavingsGoal{}, err
		}
		targetDate = td
	}

	status := existing.Status
	if in.Status != nil {
		st, err := domain.ValidateStatus(*in.Status)
		if err != nil {
			return domain.SavingsGoal{}, err
		}
		status = st
	} else if status != domain.StatusArchived {
		if existing.CollectedAmount >= targetAmount {
			status = domain.StatusCompleted
		} else {
			status = domain.StatusActive
		}
	}

	return s.repo.UpdateGoal(ctx, infrastructure.UpdateGoalParams{
		ID:                    existing.ID,
		UserID:                in.UserID,
		Name:                  name,
		InstrumentType:        inst,
		PlatformName:          platform,
		TargetAmount:          targetAmount,
		CurrentEstimatedValue: estimated,
		TargetDate:            targetDate,
		Status:                status,
	})
}

type AddContributionInput struct {
	UserID           uuid.UUID
	GoalID           uuid.UUID
	ContributionType string
	Amount           int64
	ContributionDate string
	Note             *string
}

func (s *Service) AddContribution(ctx context.Context, in AddContributionInput) (domain.SavingsContribution, domain.SavingsGoal, error) {
	cType, err := domain.ValidateContributionType(in.ContributionType)
	if err != nil {
		return domain.SavingsContribution{}, domain.SavingsGoal{}, err
	}
	if in.Amount <= 0 {
		return domain.SavingsContribution{}, domain.SavingsGoal{}, domain.ErrInvalidAmount
	}
	dateStr := in.ContributionDate
	if dateStr == "" {
		dateStr = time.Now().UTC().Format("2006-01-02")
	}
	parsedDate, err := time.Parse("2006-01-02", dateStr)
	if err != nil {
		return domain.SavingsContribution{}, domain.SavingsGoal{}, domain.ErrInvalidContribDate
	}
	note, err := domain.NormalizeNote(in.Note)
	if err != nil {
		return domain.SavingsContribution{}, domain.SavingsGoal{}, err
	}

	return s.repo.AddContribution(ctx, infrastructure.AddContributionParams{
		UserID:           in.UserID,
		GoalID:           in.GoalID,
		ContributionType: cType,
		Amount:           in.Amount,
		ContributionDate: parsedDate,
		Note:             note,
	})
}

func (s *Service) DeleteContribution(ctx context.Context, userID, goalID, contribID uuid.UUID) (domain.SavingsGoal, error) {
	return s.repo.DeleteContribution(ctx, userID, goalID, contribID)
}
