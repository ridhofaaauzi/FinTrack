-- Migration 000009: Phase 2 Sprint 2.4 - In-App Notifications & Alerts

CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    notification_type VARCHAR(40) NOT NULL,
    dedup_key VARCHAR(160),
    title VARCHAR(160) NOT NULL,
    message VARCHAR(500) NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_notifications_type CHECK (
        notification_type IN (
            'daily_limit_warning',
            'daily_limit_exceeded',
            'category_budget_warning',
            'category_budget_exceeded',
            'recurring_due_soon',
            'savings_goal_completed',
            'system'
        )
    )
);

CREATE UNIQUE INDEX ux_notifications_user_dedup
    ON notifications (user_id, dedup_key)
    WHERE dedup_key IS NOT NULL;

CREATE INDEX ix_notifications_user_unread_created
    ON notifications (user_id, is_read, created_at DESC);
