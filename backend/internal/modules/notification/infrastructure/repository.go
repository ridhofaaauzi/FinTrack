package infrastructure

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"fintrack/backend/internal/modules/notification/domain"
)

type Repository struct {
	db *pgxpool.Pool
}

func NewRepository(db *pgxpool.Pool) *Repository {
	return &Repository{db: db}
}

// SyncLiveAlerts inspects active user state (category budgets, recurring templates due within 3 days,
// and completed savings goals) and idempotently inserts notifications guarded by ux_notifications_user_dedup.
func (r *Repository) SyncLiveAlerts(ctx context.Context, userID uuid.UUID, now time.Time) error {
	tz := "Asia/Jakarta"
	_ = r.db.QueryRow(ctx, `SELECT COALESCE(NULLIF(timezone, ''), 'Asia/Jakarta') FROM financial_profiles WHERE user_id = $1`, userID).Scan(&tz)
	loc, err := time.LoadLocation(tz)
	if err != nil {
		loc = time.UTC
	}
	nowLocal := now.In(loc)
	todayStr := nowLocal.Format("2006-01-02")
	soonStr := nowLocal.AddDate(0, 0, 3).Format("2006-01-02")

	// 1. Recurring templates due within 3 days
	_, err = r.db.Exec(ctx, `
		INSERT INTO notifications (user_id, notification_type, dedup_key, title, message)
		SELECT
			rt.user_id,
			'recurring_due_soon',
			'recurring_due:' || rt.id::text || ':' || to_char(rt.next_run_date, 'YYYY-MM-DD'),
			'Jadwal Transaksi Rutin Mendekati Jatuh Tempo',
			rt.description || ' (Rp ' || replace(trim(to_char(rt.amount, '999,999,999,999')), ',', '.') || ') dijadwalkan pada ' || to_char(rt.next_run_date, 'YYYY-MM-DD') || '.'
		FROM recurring_templates rt
		WHERE rt.user_id = $1
		  AND rt.is_active = true
		  AND rt.next_run_date <= $2::date
		ON CONFLICT (user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
	`, userID, soonStr)
	if err != nil {
		return fmt.Errorf("sync recurring alerts: %w", err)
	}

	// 2. Category budgets reaching warning threshold or exceeding limit in active period
	_, err = r.db.Exec(ctx, `
		WITH active_cb AS (
			SELECT
				cb.user_id,
				cb.budget_period_id,
				cb.category_id,
				c.name AS category_name,
				cb.limit_amount,
				cb.warning_threshold_percent,
				COALESCE(SUM(t.amount + t.admin_fee), 0) AS actual_spend
			FROM category_budgets cb
			INNER JOIN budget_periods bp ON bp.id = cb.budget_period_id AND bp.user_id = cb.user_id AND bp.status = 'active'
			INNER JOIN categories c ON c.id = cb.category_id
			LEFT JOIN transactions t ON t.user_id = cb.user_id
				AND t.budget_period_id = cb.budget_period_id
				AND t.category_id = cb.category_id
				AND t.transaction_type = 'expense'
				AND t.deleted_at IS NULL
			WHERE cb.user_id = $1
			GROUP BY cb.user_id, cb.budget_period_id, cb.category_id, c.name, cb.limit_amount, cb.warning_threshold_percent
		)
		INSERT INTO notifications (user_id, notification_type, dedup_key, title, message)
		SELECT
			user_id,
			CASE WHEN actual_spend > limit_amount THEN 'category_budget_exceeded' ELSE 'category_budget_warning' END,
			'cat_budget:' || budget_period_id::text || ':' || category_id::text || ':' ||
				CASE WHEN actual_spend > limit_amount THEN 'exceeded' ELSE 'warning' END,
			CASE WHEN actual_spend > limit_amount
				THEN 'Batas Kategori Terlewati: ' || category_name
				ELSE 'Batas Kategori Mendekati Limit: ' || category_name
			END,
			'Pengeluaran kategori ' || category_name || ' mencapai Rp ' || replace(trim(to_char(actual_spend, '999,999,999,999')), ',', '.') ||
				' dari batas Rp ' || replace(trim(to_char(limit_amount, '999,999,999,999')), ',', '.') || ' (' || ((actual_spend * 100) / limit_amount)::text || '%).'
		FROM active_cb
		WHERE limit_amount > 0
		  AND (actual_spend * 100) >= (limit_amount * warning_threshold_percent)
		ON CONFLICT (user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
	`, userID)
	if err != nil {
		return fmt.Errorf("sync category budget alerts: %w", err)
	}

	// 3. Completed savings goals
	_, err = r.db.Exec(ctx, `
		INSERT INTO notifications (user_id, notification_type, dedup_key, title, message)
		SELECT
			sg.user_id,
			'savings_goal_completed',
			'savings_done:' || sg.id::text,
			'Target Tabungan Tercapai!',
			'Selamat! Target "' || sg.name || '" sebesar Rp ' || replace(trim(to_char(sg.target_amount, '999,999,999,999')), ',', '.') || ' telah tercapai.'
		FROM savings_goals sg
		WHERE sg.user_id = $1
		  AND sg.status = 'completed'
		ON CONFLICT (user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
	`, userID)
	if err != nil {
		return fmt.Errorf("sync savings alerts: %w", err)
	}

	_ = todayStr
	return nil
}

func (r *Repository) List(ctx context.Context, userID uuid.UUID, unreadOnly bool, limit int) (domain.NotificationList, error) {
	if limit <= 0 || limit > 100 {
		limit = 30
	}

	var unreadCount int
	if err := r.db.QueryRow(ctx, `
		SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND is_read = false
	`, userID).Scan(&unreadCount); err != nil {
		return domain.NotificationList{}, fmt.Errorf("count unread notifications: %w", err)
	}

	query := `
		SELECT id, notification_type, title, message, is_read, created_at
		FROM notifications
		WHERE user_id = $1
	`
	if unreadOnly {
		query += " AND is_read = false"
	}
	query += " ORDER BY is_read ASC, created_at DESC LIMIT $2"

	rows, err := r.db.Query(ctx, query, userID, limit)
	if err != nil {
		return domain.NotificationList{}, fmt.Errorf("list notifications: %w", err)
	}
	defer rows.Close()

	items := make([]domain.Notification, 0)
	for rows.Next() {
		var n domain.Notification
		if err := rows.Scan(&n.ID, &n.NotificationType, &n.Title, &n.Message, &n.IsRead, &n.CreatedAt); err != nil {
			return domain.NotificationList{}, fmt.Errorf("scan notification: %w", err)
		}
		items = append(items, n)
	}
	if err := rows.Err(); err != nil {
		return domain.NotificationList{}, err
	}

	return domain.NotificationList{
		Notifications: items,
		UnreadCount:   unreadCount,
	}, nil
}

func (r *Repository) MarkRead(ctx context.Context, userID, notifID uuid.UUID) error {
	tag, err := r.db.Exec(ctx, `
		UPDATE notifications
		SET is_read = true
		WHERE id = $1 AND user_id = $2
	`, notifID, userID)
	if err != nil {
		return fmt.Errorf("mark notification read: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotificationNotFound
	}
	return nil
}

func (r *Repository) MarkAllRead(ctx context.Context, userID uuid.UUID) (int64, error) {
	tag, err := r.db.Exec(ctx, `
		UPDATE notifications
		SET is_read = true
		WHERE user_id = $1 AND is_read = false
	`, userID)
	if err != nil {
		return 0, fmt.Errorf("mark all notifications read: %w", err)
	}
	return tag.RowsAffected(), nil
}
