package infrastructure

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"fintrack/backend/internal/modules/recurring/domain"
)

type Repository struct {
	db *pgxpool.Pool
}

func NewRepository(db *pgxpool.Pool) *Repository {
	return &Repository{db: db}
}

type CreateTemplateParams struct {
	UserID                     uuid.UUID
	CategoryID                 *uuid.UUID
	TransactionType            string
	Amount                     int64
	Description                string
	PaymentMethod              *string
	CountsTowardVariableBudget bool
	Frequency                  string
	DayOfMonth                 *int16
	NextRunDate                time.Time
}

type UpdateTemplateParams struct {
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
	NextRunDate                *time.Time
	IsActive                   *bool
}

func (r *Repository) GetUserTimezone(ctx context.Context, userID uuid.UUID) (string, error) {
	var tz string
	err := r.db.QueryRow(ctx, `
		SELECT timezone FROM financial_profiles WHERE user_id = $1
	`, userID).Scan(&tz)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "Asia/Jakarta", nil
		}
		return "", fmt.Errorf("get user timezone: %w", err)
	}
	if tz == "" {
		return "Asia/Jakarta", nil
	}
	return tz, nil
}

func (r *Repository) ListTemplates(ctx context.Context, userID uuid.UUID) ([]domain.RecurringTemplate, error) {
	rows, err := r.db.Query(ctx, `
		SELECT
			rt.id,
			rt.category_id,
			c.name,
			rt.transaction_type,
			rt.amount,
			rt.description,
			rt.payment_method,
			rt.counts_toward_variable_budget,
			rt.frequency,
			rt.day_of_month,
			rt.next_run_date,
			rt.is_active,
			occ.last_date,
			COALESCE(occ.gen_count, 0),
			rt.created_at,
			rt.updated_at
		FROM recurring_templates rt
		LEFT JOIN categories c ON c.id = rt.category_id
		LEFT JOIN (
			SELECT template_id, MAX(scheduled_date) AS last_date, COUNT(*) AS gen_count
			FROM recurring_occurrences
			WHERE user_id = $1 AND status = 'generated'
			GROUP BY template_id
		) occ ON occ.template_id = rt.id
		WHERE rt.user_id = $1
		ORDER BY rt.is_active DESC, rt.next_run_date ASC, rt.created_at DESC
	`, userID)
	if err != nil {
		return nil, fmt.Errorf("list recurring templates: %w", err)
	}
	defer rows.Close()

	items := make([]domain.RecurringTemplate, 0)
	for rows.Next() {
		item, err := scanTemplate(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (r *Repository) FindTemplateByID(ctx context.Context, userID, templateID uuid.UUID) (domain.RecurringTemplate, error) {
	row := r.db.QueryRow(ctx, `
		SELECT
			rt.id,
			rt.category_id,
			c.name,
			rt.transaction_type,
			rt.amount,
			rt.description,
			rt.payment_method,
			rt.counts_toward_variable_budget,
			rt.frequency,
			rt.day_of_month,
			rt.next_run_date,
			rt.is_active,
			occ.last_date,
			COALESCE(occ.gen_count, 0),
			rt.created_at,
			rt.updated_at
		FROM recurring_templates rt
		LEFT JOIN categories c ON c.id = rt.category_id
		LEFT JOIN (
			SELECT template_id, MAX(scheduled_date) AS last_date, COUNT(*) AS gen_count
			FROM recurring_occurrences
			WHERE user_id = $1 AND template_id = $2 AND status = 'generated'
			GROUP BY template_id
		) occ ON occ.template_id = rt.id
		WHERE rt.user_id = $1 AND rt.id = $2
	`, userID, templateID)

	item, err := scanTemplate(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.RecurringTemplate{}, domain.ErrTemplateNotFound
		}
		return domain.RecurringTemplate{}, err
	}
	return item, nil
}

func (r *Repository) validateCategory(ctx context.Context, userID uuid.UUID, categoryID *uuid.UUID, txType string) error {
	if categoryID == nil {
		return nil
	}
	var exists bool
	err := r.db.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM categories
			WHERE id = $1
			  AND (user_id IS NULL OR user_id = $2)
			  AND category_type = $3
			  AND is_archived = false
		)
	`, *categoryID, userID, txType).Scan(&exists)
	if err != nil {
		return fmt.Errorf("validate category: %w", err)
	}
	if !exists {
		return domain.ErrInvalidCategory
	}
	return nil
}

func (r *Repository) CreateTemplate(ctx context.Context, p CreateTemplateParams) (domain.RecurringTemplate, error) {
	if err := r.validateCategory(ctx, p.UserID, p.CategoryID, p.TransactionType); err != nil {
		return domain.RecurringTemplate{}, err
	}

	var id uuid.UUID
	err := r.db.QueryRow(ctx, `
		INSERT INTO recurring_templates (
			user_id, category_id, transaction_type, amount, description,
			payment_method, counts_toward_variable_budget, frequency, day_of_month, next_run_date
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date)
		RETURNING id
	`,
		p.UserID, p.CategoryID, p.TransactionType, p.Amount, p.Description,
		p.PaymentMethod, p.CountsTowardVariableBudget, p.Frequency, p.DayOfMonth, p.NextRunDate.Format("2006-01-02"),
	).Scan(&id)
	if err != nil {
		return domain.RecurringTemplate{}, fmt.Errorf("create recurring template: %w", err)
	}

	return r.FindTemplateByID(ctx, p.UserID, id)
}

func (r *Repository) UpdateTemplate(ctx context.Context, p UpdateTemplateParams) (domain.RecurringTemplate, error) {
	current, err := r.FindTemplateByID(ctx, p.UserID, p.TemplateID)
	if err != nil {
		return domain.RecurringTemplate{}, err
	}

	catID := current.CategoryID
	if p.CategoryProvided {
		catID = p.CategoryID
		if err := r.validateCategory(ctx, p.UserID, catID, current.TransactionType); err != nil {
			return domain.RecurringTemplate{}, err
		}
	}

	amount := current.Amount
	if p.Amount != nil {
		amount = *p.Amount
	}

	desc := current.Description
	if p.Description != nil {
		desc = *p.Description
	}

	pm := current.PaymentMethod
	if p.PaymentMethodProvided {
		pm = p.PaymentMethod
	}

	countsVar := current.CountsTowardVariableBudget
	if p.CountsTowardVariableBudget != nil {
		countsVar = *p.CountsTowardVariableBudget
	}
	if current.TransactionType == domain.TypeIncome {
		countsVar = false
	}

	freq := current.Frequency
	if p.Frequency != nil {
		freq = *p.Frequency
	}

	dayOfMonth := current.DayOfMonth
	if p.DayOfMonthProvided {
		dayOfMonth = p.DayOfMonth
	}
	if freq != domain.FreqMonthly {
		dayOfMonth = nil
	}

	nextRun := current.NextRunDate
	if p.NextRunDate != nil {
		nextRun = p.NextRunDate.Format("2006-01-02")
	}

	isActive := current.IsActive
	if p.IsActive != nil {
		isActive = *p.IsActive
	}

	_, err = r.db.Exec(ctx, `
		UPDATE recurring_templates
		SET category_id = $3,
		    amount = $4,
		    description = $5,
		    payment_method = $6,
		    counts_toward_variable_budget = $7,
		    frequency = $8,
		    day_of_month = $9,
		    next_run_date = $10::date,
		    is_active = $11,
		    updated_at = now()
		WHERE id = $1 AND user_id = $2
	`, p.TemplateID, p.UserID, catID, amount, desc, pm, countsVar, freq, dayOfMonth, nextRun, isActive)
	if err != nil {
		return domain.RecurringTemplate{}, fmt.Errorf("update recurring template: %w", err)
	}

	return r.FindTemplateByID(ctx, p.UserID, p.TemplateID)
}

func (r *Repository) DeleteTemplate(ctx context.Context, userID, templateID uuid.UUID) error {
	tag, err := r.db.Exec(ctx, `
		DELETE FROM recurring_templates
		WHERE id = $1 AND user_id = $2
	`, templateID, userID)
	if err != nil {
		return fmt.Errorf("delete recurring template: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrTemplateNotFound
	}
	return nil
}

// GenerateForTemplate atomically creates the transaction for next_run_date, records recurring_occurrences
// guarded by UNIQUE(template_id, scheduled_date), and advances next_run_date by one cycle.
func (r *Repository) GenerateForTemplate(ctx context.Context, userID, templateID uuid.UUID, tz string) (domain.GeneratedResult, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return domain.GeneratedResult{}, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var (
		categoryID    *uuid.UUID
		txType        string
		amount        int64
		description   string
		paymentMethod *string
		countsVar     bool
		frequency     string
		dayOfMonth    *int16
		scheduledDate time.Time
		isActive      bool
	)

	err = tx.QueryRow(ctx, `
		SELECT category_id, transaction_type, amount, description, payment_method,
		       counts_toward_variable_budget, frequency, day_of_month, next_run_date, is_active
		FROM recurring_templates
		WHERE id = $1 AND user_id = $2
		FOR UPDATE
	`, templateID, userID).Scan(
		&categoryID, &txType, &amount, &description, &paymentMethod,
		&countsVar, &frequency, &dayOfMonth, &scheduledDate, &isActive,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.GeneratedResult{}, domain.ErrTemplateNotFound
		}
		return domain.GeneratedResult{}, fmt.Errorf("lock recurring template: %w", err)
	}
	if !isActive {
		return domain.GeneratedResult{}, domain.ErrTemplateInactive
	}

	schedStr := scheduledDate.Format("2006-01-02")
	nextDate := domain.ComputeNextRunDate(scheduledDate, frequency, dayOfMonth)

	// Check anti-duplicate occurrence constraint
	var existingTxID *uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT transaction_id
		FROM recurring_occurrences
		WHERE template_id = $1 AND scheduled_date = $2::date
	`, templateID, schedStr).Scan(&existingTxID)
	if err == nil {
		// Already generated for this scheduled_date -> advance next_run_date safely without duplicating
		if _, err := tx.Exec(ctx, `
			UPDATE recurring_templates
			SET next_run_date = $3::date, updated_at = now()
			WHERE id = $1 AND user_id = $2
		`, templateID, userID, nextDate.Format("2006-01-02")); err != nil {
			return domain.GeneratedResult{}, fmt.Errorf("advance next_run_date: %w", err)
		}
		if err := tx.Commit(ctx); err != nil {
			return domain.GeneratedResult{}, fmt.Errorf("commit duplicate-guarded advance: %w", err)
		}
		tpl, findErr := r.FindTemplateByID(ctx, userID, templateID)
		if findErr != nil {
			return domain.GeneratedResult{}, findErr
		}
		return domain.GeneratedResult{
			Template:      tpl,
			TransactionID: existingTxID,
			ScheduledDate: schedStr,
			AlreadyExists: true,
		}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return domain.GeneratedResult{}, fmt.Errorf("check existing occurrence: %w", err)
	}

	// Find matching budget period if one exists for scheduled_date
	var periodID *uuid.UUID
	var pid uuid.UUID
	if err := tx.QueryRow(ctx, `
		SELECT id FROM budget_periods
		WHERE user_id = $1 AND period_start <= $2::date AND period_end > $2::date
		ORDER BY period_start DESC
		LIMIT 1
	`, userID, schedStr).Scan(&pid); err == nil {
		periodID = &pid
	}

	loc, err := time.LoadLocation(tz)
	if err != nil {
		loc = time.UTC
	}
	occurredAt := time.Date(scheduledDate.Year(), scheduledDate.Month(), scheduledDate.Day(), 12, 0, 0, 0, loc).UTC()

	var createdTxID uuid.UUID
	err = tx.QueryRow(ctx, `
		INSERT INTO transactions (
			user_id, budget_period_id, category_id, transaction_type, amount,
			description, occurred_at, payment_method, counts_toward_variable_budget
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		RETURNING id
	`,
		userID, periodID, categoryID, txType, amount,
		description, occurredAt, paymentMethod, countsVar,
	).Scan(&createdTxID)
	if err != nil {
		return domain.GeneratedResult{}, fmt.Errorf("insert recurring transaction: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO recurring_occurrences (template_id, user_id, transaction_id, scheduled_date, status)
		VALUES ($1, $2, $3, $4::date, $5)
	`, templateID, userID, createdTxID, schedStr, domain.OccurrenceGenerated); err != nil {
		return domain.GeneratedResult{}, fmt.Errorf("insert recurring occurrence: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		UPDATE recurring_templates
		SET next_run_date = $3::date, updated_at = now()
		WHERE id = $1 AND user_id = $2
	`, templateID, userID, nextDate.Format("2006-01-02")); err != nil {
		return domain.GeneratedResult{}, fmt.Errorf("advance template next_run_date: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.GeneratedResult{}, fmt.Errorf("commit recurring generation: %w", err)
	}

	tpl, err := r.FindTemplateByID(ctx, userID, templateID)
	if err != nil {
		return domain.GeneratedResult{}, err
	}

	return domain.GeneratedResult{
		Template:      tpl,
		TransactionID: &createdTxID,
		ScheduledDate: schedStr,
		AlreadyExists: false,
	}, nil
}

func (r *Repository) ListDueTemplateIDs(ctx context.Context, userID uuid.UUID, todayLocal time.Time) ([]uuid.UUID, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id
		FROM recurring_templates
		WHERE user_id = $1 AND is_active = true AND next_run_date <= $2::date
		ORDER BY next_run_date ASC
	`, userID, todayLocal.Format("2006-01-02"))
	if err != nil {
		return nil, fmt.Errorf("list due recurring templates: %w", err)
	}
	defer rows.Close()

	ids := make([]uuid.UUID, 0)
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanTemplate(row rowScanner) (domain.RecurringTemplate, error) {
	var t domain.RecurringTemplate
	var nextRun time.Time
	var lastGen *time.Time

	if err := row.Scan(
		&t.ID,
		&t.CategoryID,
		&t.CategoryName,
		&t.TransactionType,
		&t.Amount,
		&t.Description,
		&t.PaymentMethod,
		&t.CountsTowardVariableBudget,
		&t.Frequency,
		&t.DayOfMonth,
		&nextRun,
		&t.IsActive,
		&lastGen,
		&t.GeneratedCount,
		&t.CreatedAt,
		&t.UpdatedAt,
	); err != nil {
		return domain.RecurringTemplate{}, err
	}

	t.NextRunDate = nextRun.Format("2006-01-02")
	if lastGen != nil {
		s := lastGen.Format("2006-01-02")
		t.LastGeneratedDate = &s
	}
	return t, nil
}
