package domain

import (
	"errors"
	"time"

	"github.com/google/uuid"
)

const (
	TypeDailyLimitWarning      = "daily_limit_warning"
	TypeDailyLimitExceeded     = "daily_limit_exceeded"
	TypeCategoryBudgetWarning  = "category_budget_warning"
	TypeCategoryBudgetExceeded = "category_budget_exceeded"
	TypeRecurringDueSoon       = "recurring_due_soon"
	TypeSavingsGoalCompleted   = "savings_goal_completed"
	TypeSystem                 = "system"
)

var (
	ErrNotificationNotFound = errors.New("notification not found")
)

type Notification struct {
	ID               uuid.UUID `json:"id"`
	NotificationType string    `json:"notification_type"`
	Title            string    `json:"title"`
	Message          string    `json:"message"`
	IsRead           bool      `json:"is_read"`
	CreatedAt        time.Time `json:"created_at"`
}

type NotificationList struct {
	Notifications []Notification `json:"notifications"`
	UnreadCount   int            `json:"unread_count"`
}
