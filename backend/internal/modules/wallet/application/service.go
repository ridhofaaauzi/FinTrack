package application

import (
	"context"
	"strings"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/wallet/domain"
	"fintrack/backend/internal/modules/wallet/infrastructure"
)

type Repository interface {
	ListWithBalances(ctx context.Context, userID uuid.UUID, includeArchived bool) ([]domain.Wallet, error)
	FindByID(ctx context.Context, userID, id uuid.UUID) (domain.Wallet, error)
	Create(ctx context.Context, p infrastructure.CreateParams) (domain.Wallet, error)
	Update(ctx context.Context, p infrastructure.UpdateParams) (domain.Wallet, error)
	Archive(ctx context.Context, userID, id uuid.UUID) (domain.Wallet, error)
	Reconcile(ctx context.Context, p infrastructure.ReconcileParams) (domain.ReconcileResult, error)
}

type Service struct {
	repo Repository
}

func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

func (s *Service) ListOverview(ctx context.Context, userID uuid.UUID, includeArchived bool) (domain.WalletsOverview, error) {
	wallets, err := s.repo.ListWithBalances(ctx, userID, includeArchived)
	if err != nil {
		return domain.WalletsOverview{}, err
	}
	var total int64
	activeCount := 0
	for _, w := range wallets {
		if !w.IsArchived {
			total += w.CurrentBalance
			activeCount++
		}
	}
	return domain.WalletsOverview{
		Wallets:      wallets,
		TotalBalance: total,
		ActiveCount:  activeCount,
	}, nil
}

type CreateInput struct {
	Name           string
	WalletType     string
	OpeningBalance int64
	Color          string
}

func (s *Service) Create(ctx context.Context, userID uuid.UUID, in CreateInput) (domain.Wallet, error) {
	name, err := domain.NormalizeName(in.Name)
	if err != nil {
		return domain.Wallet{}, err
	}
	wt, err := domain.ValidateWalletType(in.WalletType)
	if err != nil {
		return domain.Wallet{}, err
	}
	color, err := domain.ValidateColor(in.Color)
	if err != nil {
		return domain.Wallet{}, err
	}
	return s.repo.Create(ctx, infrastructure.CreateParams{
		UserID:         userID,
		Name:           name,
		WalletType:     wt,
		OpeningBalance: in.OpeningBalance,
		Color:          color,
	})
}

type UpdateInput struct {
	Name           *string
	WalletType     *string
	OpeningBalance *int64
	Color          *string
	IsArchived     *bool
}

func (s *Service) Update(ctx context.Context, userID, id uuid.UUID, in UpdateInput) (domain.Wallet, error) {
	existing, err := s.repo.FindByID(ctx, userID, id)
	if err != nil {
		return domain.Wallet{}, err
	}

	name := existing.Name
	if in.Name != nil {
		n, err := domain.NormalizeName(*in.Name)
		if err != nil {
			return domain.Wallet{}, err
		}
		name = n
	}

	wt := existing.WalletType
	if in.WalletType != nil {
		v, err := domain.ValidateWalletType(*in.WalletType)
		if err != nil {
			return domain.Wallet{}, err
		}
		wt = v
	}

	opening := existing.OpeningBalance
	if in.OpeningBalance != nil {
		opening = *in.OpeningBalance
	}

	color := existing.Color
	if in.Color != nil {
		v, err := domain.ValidateColor(*in.Color)
		if err != nil {
			return domain.Wallet{}, err
		}
		color = v
	}

	archived := existing.IsArchived
	if in.IsArchived != nil {
		archived = *in.IsArchived
	}

	return s.repo.Update(ctx, infrastructure.UpdateParams{
		ID:             id,
		UserID:         userID,
		Name:           name,
		WalletType:     wt,
		OpeningBalance: opening,
		Color:          color,
		IsArchived:     archived,
	})
}

func (s *Service) Archive(ctx context.Context, userID, id uuid.UUID) (domain.Wallet, error) {
	return s.repo.Archive(ctx, userID, id)
}

type ReconcileInput struct {
	ActualBalance int64
	Note          string
}

func (s *Service) Reconcile(ctx context.Context, userID, id uuid.UUID, in ReconcileInput) (domain.ReconcileResult, error) {
	note := strings.TrimSpace(in.Note)
	if len(note) > 200 {
		note = note[:200]
	}
	return s.repo.Reconcile(ctx, infrastructure.ReconcileParams{
		UserID:        userID,
		WalletID:      id,
		ActualBalance: in.ActualBalance,
		Note:          note,
		OccurredAt:    time.Now().UTC(),
	})
}
