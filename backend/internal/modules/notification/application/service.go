package application

import (
	"context"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/notification/domain"
	"fintrack/backend/internal/platform/clock"
)

type Repository interface {
	SyncLiveAlerts(ctx context.Context, userID uuid.UUID, now time.Time) error
	List(ctx context.Context, userID uuid.UUID, unreadOnly bool, limit int) (domain.NotificationList, error)
	MarkRead(ctx context.Context, userID, notifID uuid.UUID) error
	MarkAllRead(ctx context.Context, userID uuid.UUID) (int64, error)
}

type Service struct {
	repo  Repository
	clock clock.Clock
}

func NewService(repo Repository, clk clock.Clock) *Service {
	return &Service{repo: repo, clock: clk}
}

func (s *Service) List(ctx context.Context, userID uuid.UUID, unreadOnly bool, limit int) (domain.NotificationList, error) {
	if err := s.repo.SyncLiveAlerts(ctx, userID, s.clock.Now()); err != nil {
		return domain.NotificationList{}, err
	}
	return s.repo.List(ctx, userID, unreadOnly, limit)
}

func (s *Service) MarkRead(ctx context.Context, userID, notifID uuid.UUID) error {
	return s.repo.MarkRead(ctx, userID, notifID)
}

func (s *Service) MarkAllRead(ctx context.Context, userID uuid.UUID) (int64, error) {
	return s.repo.MarkAllRead(ctx, userID)
}
