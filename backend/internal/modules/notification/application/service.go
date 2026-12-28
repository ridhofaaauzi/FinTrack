package application

import (
	"context"
	"sync"
	"time"

	"github.com/google/uuid"

	"fintrack/backend/internal/modules/notification/domain"
	"fintrack/backend/internal/platform/clock"
)

const alertSyncCooldown = 2 * time.Minute

type Repository interface {
	SyncLiveAlerts(ctx context.Context, userID uuid.UUID, now time.Time) error
	List(ctx context.Context, userID uuid.UUID, unreadOnly bool, limit int) (domain.NotificationList, error)
	MarkRead(ctx context.Context, userID, notifID uuid.UUID) error
	MarkAllRead(ctx context.Context, userID uuid.UUID) (int64, error)
}

type Service struct {
	repo       Repository
	clock      clock.Clock
	mu         sync.Mutex
	lastSynced map[uuid.UUID]time.Time
}

func NewService(repo Repository, clk clock.Clock) *Service {
	return &Service{
		repo:       repo,
		clock:      clk,
		lastSynced: make(map[uuid.UUID]time.Time),
	}
}

func (s *Service) shouldSync(userID uuid.UUID, now time.Time) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if prev, ok := s.lastSynced[userID]; ok && now.Sub(prev) < alertSyncCooldown {
		return false
	}
	// Evict stale entries occasionally to bound memory usage
	if len(s.lastSynced) > 2000 {
		for k, ts := range s.lastSynced {
			if now.Sub(ts) >= alertSyncCooldown {
				delete(s.lastSynced, k)
			}
		}
	}
	s.lastSynced[userID] = now
	return true
}

func (s *Service) List(ctx context.Context, userID uuid.UUID, unreadOnly bool, limit int) (domain.NotificationList, error) {
	now := s.clock.Now()
	if s.shouldSync(userID, now) {
		if err := s.repo.SyncLiveAlerts(ctx, userID, now); err != nil {
			// Reset timestamp so the next call retries
			s.mu.Lock()
			delete(s.lastSynced, userID)
			s.mu.Unlock()
			return domain.NotificationList{}, err
		}
	}
	return s.repo.List(ctx, userID, unreadOnly, limit)
}

func (s *Service) MarkRead(ctx context.Context, userID, notifID uuid.UUID) error {
	return s.repo.MarkRead(ctx, userID, notifID)
}

func (s *Service) MarkAllRead(ctx context.Context, userID uuid.UUID) (int64, error) {
	return s.repo.MarkAllRead(ctx, userID)
}
