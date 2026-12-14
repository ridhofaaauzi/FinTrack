package infrastructure

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"fintrack/backend/internal/modules/savings/domain"
)

type Repository struct {
	db *pgxpool.Pool
}

func NewRepository(db *pgxpool.Pool) *Repository {
	return &Repository{db: db}
}

// ListGoalsWithTotals fetches all user goals with their net collected amount in a single query (no N+1).
func (r *Repository) ListGoalsWithTotals(ctx context.Context, userID uuid.UUID, includeArchived bool) ([]domain.SavingsGoal, error) {
	rows, err := r.db.Query(ctx, `
		SELECT
			g.id, g.name, g.instrument_type, g.platform_name, g.target_amount,
			COALESCE(SUM(CASE
				WHEN c.contribution_type = 'deposit' THEN c.amount
				WHEN c.contribution_type = 'withdrawal' THEN -c.amount
				ELSE 0
			END), 0) AS collected_amount,
			g.current_estimated_value, g.target_date, g.status, g.created_at, g.updated_at
		FROM savings_goals g
		LEFT JOIN savings_contributions c ON c.savings_goal_id = g.id AND c.user_id = g.user_id
		WHERE g.user_id = $1
		  AND ($2 = true OR g.status <> 'archived')
		GROUP BY g.id
		ORDER BY
			CASE g.status WHEN 'active' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END,
			g.created_at DESC
	`, userID, includeArchived)
	if err != nil {
		return nil, fmt.Errorf("list savings goals: %w", err)
	}
	defer rows.Close()

	goals := make([]domain.SavingsGoal, 0)
	for rows.Next() {
		var g domain.SavingsGoal
		var targetDate *time.Time
		if err := rows.Scan(
			&g.ID, &g.Name, &g.InstrumentType, &g.PlatformName, &g.TargetAmount,
			&g.CollectedAmount, &g.CurrentEstimatedValue, &targetDate, &g.Status,
			&g.CreatedAt, &g.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan savings goal: %w", err)
		}
		if targetDate != nil {
			s := targetDate.Format("2006-01-02")
			g.TargetDate = &s
		}
		g.ProgressPercent = domain.ComputeProgressPercent(g.CollectedAmount, g.TargetAmount)
		goals = append(goals, g)
	}
	return goals, rows.Err()
}

func (r *Repository) FindGoalByID(ctx context.Context, userID, goalID uuid.UUID) (domain.SavingsGoal, error) {
	var g domain.SavingsGoal
	var targetDate *time.Time
	err := r.db.QueryRow(ctx, `
		SELECT
			g.id, g.name, g.instrument_type, g.platform_name, g.target_amount,
			COALESCE(SUM(CASE
				WHEN c.contribution_type = 'deposit' THEN c.amount
				WHEN c.contribution_type = 'withdrawal' THEN -c.amount
				ELSE 0
			END), 0) AS collected_amount,
			g.current_estimated_value, g.target_date, g.status, g.created_at, g.updated_at
		FROM savings_goals g
		LEFT JOIN savings_contributions c ON c.savings_goal_id = g.id AND c.user_id = g.user_id
		WHERE g.id = $1 AND g.user_id = $2
		GROUP BY g.id
	`, goalID, userID).Scan(
		&g.ID, &g.Name, &g.InstrumentType, &g.PlatformName, &g.TargetAmount,
		&g.CollectedAmount, &g.CurrentEstimatedValue, &targetDate, &g.Status,
		&g.CreatedAt, &g.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.SavingsGoal{}, domain.ErrGoalNotFound
		}
		return domain.SavingsGoal{}, fmt.Errorf("find savings goal: %w", err)
	}
	if targetDate != nil {
		s := targetDate.Format("2006-01-02")
		g.TargetDate = &s
	}
	g.ProgressPercent = domain.ComputeProgressPercent(g.CollectedAmount, g.TargetAmount)
	return g, nil
}

func (r *Repository) ListContributions(ctx context.Context, userID, goalID uuid.UUID) ([]domain.SavingsContribution, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id, savings_goal_id, contribution_type, amount, contribution_date, note, created_at
		FROM savings_contributions
		WHERE savings_goal_id = $1 AND user_id = $2
		ORDER BY contribution_date DESC, created_at DESC
		LIMIT 100
	`, goalID, userID)
	if err != nil {
		return nil, fmt.Errorf("list savings contributions: %w", err)
	}
	defer rows.Close()

	items := make([]domain.SavingsContribution, 0)
	for rows.Next() {
		var c domain.SavingsContribution
		var dt time.Time
		if err := rows.Scan(&c.ID, &c.SavingsGoalID, &c.ContributionType, &c.Amount, &dt, &c.Note, &c.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan savings contribution: %w", err)
		}
		c.ContributionDate = dt.Format("2006-01-02")
		items = append(items, c)
	}
	return items, rows.Err()
}

type CreateGoalParams struct {
	UserID                uuid.UUID
	Name                  string
	InstrumentType        string
	PlatformName          *string
	TargetAmount          int64
	CurrentEstimatedValue *int64
	TargetDate            *time.Time
}

func (r *Repository) CreateGoal(ctx context.Context, p CreateGoalParams) (domain.SavingsGoal, error) {
	var id uuid.UUID
	err := r.db.QueryRow(ctx, `
		INSERT INTO savings_goals (
			user_id, name, instrument_type, platform_name, target_amount, current_estimated_value, target_date, status
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, 'active')
		RETURNING id
	`, p.UserID, p.Name, p.InstrumentType, p.PlatformName, p.TargetAmount, p.CurrentEstimatedValue, p.TargetDate).Scan(&id)
	if err != nil {
		return domain.SavingsGoal{}, fmt.Errorf("create savings goal: %w", err)
	}
	return r.FindGoalByID(ctx, p.UserID, id)
}

type UpdateGoalParams struct {
	ID                    uuid.UUID
	UserID                uuid.UUID
	Name                  string
	InstrumentType        string
	PlatformName          *string
	TargetAmount          int64
	CurrentEstimatedValue *int64
	TargetDate            *time.Time
	Status                string
}

func (r *Repository) UpdateGoal(ctx context.Context, p UpdateGoalParams) (domain.SavingsGoal, error) {
	tag, err := r.db.Exec(ctx, `
		UPDATE savings_goals
		SET name = $3,
		    instrument_type = $4,
		    platform_name = $5,
		    target_amount = $6,
		    current_estimated_value = $7,
		    target_date = $8,
		    status = $9,
		    updated_at = now()
		WHERE id = $1 AND user_id = $2
	`, p.ID, p.UserID, p.Name, p.InstrumentType, p.PlatformName, p.TargetAmount, p.CurrentEstimatedValue, p.TargetDate, p.Status)
	if err != nil {
		return domain.SavingsGoal{}, fmt.Errorf("update savings goal: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.SavingsGoal{}, domain.ErrGoalNotFound
	}
	return r.FindGoalByID(ctx, p.UserID, p.ID)
}

type AddContributionParams struct {
	UserID           uuid.UUID
	GoalID           uuid.UUID
	ContributionType string
	Amount           int64
	ContributionDate time.Time
	Note             *string
}

// AddContribution atomically validates goal ownership & balance, inserts the contribution,
// and updates the goal's status (active <-> completed).
func (r *Repository) AddContribution(ctx context.Context, p AddContributionParams) (domain.SavingsContribution, domain.SavingsGoal, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return domain.SavingsContribution{}, domain.SavingsGoal{}, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var targetAmount int64
	var status string
	err = tx.QueryRow(ctx, `
		SELECT target_amount, status
		FROM savings_goals
		WHERE id = $1 AND user_id = $2
		FOR UPDATE
	`, p.GoalID, p.UserID).Scan(&targetAmount, &status)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.SavingsContribution{}, domain.SavingsGoal{}, domain.ErrGoalNotFound
		}
		return domain.SavingsContribution{}, domain.SavingsGoal{}, fmt.Errorf("lock savings goal: %w", err)
	}
	if status == domain.StatusArchived {
		return domain.SavingsContribution{}, domain.SavingsGoal{}, domain.ErrGoalArchived
	}

	var currentCollected int64
	if err := tx.QueryRow(ctx, `
		SELECT COALESCE(SUM(CASE
			WHEN contribution_type = 'deposit' THEN amount
			WHEN contribution_type = 'withdrawal' THEN -amount
			ELSE 0
		END), 0)
		FROM savings_contributions
		WHERE savings_goal_id = $1 AND user_id = $2
	`, p.GoalID, p.UserID).Scan(&currentCollected); err != nil {
		return domain.SavingsContribution{}, domain.SavingsGoal{}, fmt.Errorf("sum contributions: %w", err)
	}

	nextCollected := currentCollected + p.Amount
	if p.ContributionType == domain.ContributionWithdrawal {
		if p.Amount > currentCollected {
			return domain.SavingsContribution{}, domain.SavingsGoal{}, domain.ErrInsufficientSavings
		}
		nextCollected = currentCollected - p.Amount
	}

	var contrib domain.SavingsContribution
	var dt time.Time
	err = tx.QueryRow(ctx, `
		INSERT INTO savings_contributions (savings_goal_id, user_id, contribution_type, amount, contribution_date, note)
		VALUES ($1, $2, $3, $4, $5::date, $6)
		RETURNING id, savings_goal_id, contribution_type, amount, contribution_date, note, created_at
	`, p.GoalID, p.UserID, p.ContributionType, p.Amount, p.ContributionDate.Format("2006-01-02"), p.Note).Scan(
		&contrib.ID, &contrib.SavingsGoalID, &contrib.ContributionType, &contrib.Amount, &dt, &contrib.Note, &contrib.CreatedAt,
	)
	if err != nil {
		return domain.SavingsContribution{}, domain.SavingsGoal{}, fmt.Errorf("insert contribution: %w", err)
	}
	contrib.ContributionDate = dt.Format("2006-01-02")

	nextStatus := domain.StatusActive
	if nextCollected >= targetAmount {
		nextStatus = domain.StatusCompleted
	}
	if nextStatus != status {
		if _, err := tx.Exec(ctx, `
			UPDATE savings_goals SET status = $3, updated_at = now()
			WHERE id = $1 AND user_id = $2
		`, p.GoalID, p.UserID, nextStatus); err != nil {
			return domain.SavingsContribution{}, domain.SavingsGoal{}, fmt.Errorf("update goal status: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.SavingsContribution{}, domain.SavingsGoal{}, fmt.Errorf("commit contribution: %w", err)
	}

	goal, err := r.FindGoalByID(ctx, p.UserID, p.GoalID)
	if err != nil {
		return contrib, domain.SavingsGoal{}, err
	}
	return contrib, goal, nil
}

func (r *Repository) DeleteContribution(ctx context.Context, userID, goalID, contribID uuid.UUID) (domain.SavingsGoal, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return domain.SavingsGoal{}, fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var targetAmount int64
	var status string
	err = tx.QueryRow(ctx, `
		SELECT target_amount, status
		FROM savings_goals
		WHERE id = $1 AND user_id = $2
		FOR UPDATE
	`, goalID, userID).Scan(&targetAmount, &status)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return domain.SavingsGoal{}, domain.ErrGoalNotFound
		}
		return domain.SavingsGoal{}, fmt.Errorf("lock goal for delete: %w", err)
	}

	tag, err := tx.Exec(ctx, `
		DELETE FROM savings_contributions
		WHERE id = $1 AND savings_goal_id = $2 AND user_id = $3
	`, contribID, goalID, userID)
	if err != nil {
		return domain.SavingsGoal{}, fmt.Errorf("delete contribution: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.SavingsGoal{}, domain.ErrContributionNotFound
	}

	if status != domain.StatusArchived {
		var collected int64
		if err := tx.QueryRow(ctx, `
			SELECT COALESCE(SUM(CASE
				WHEN contribution_type = 'deposit' THEN amount
				WHEN contribution_type = 'withdrawal' THEN -amount
				ELSE 0
			END), 0)
			FROM savings_contributions
			WHERE savings_goal_id = $1 AND user_id = $2
		`, goalID, userID).Scan(&collected); err != nil {
			return domain.SavingsGoal{}, fmt.Errorf("recompute collected: %w", err)
		}
		nextStatus := domain.StatusActive
		if collected >= targetAmount {
			nextStatus = domain.StatusCompleted
		}
		if nextStatus != status {
			if _, err := tx.Exec(ctx, `
				UPDATE savings_goals SET status = $3, updated_at = now()
				WHERE id = $1 AND user_id = $2
			`, goalID, userID, nextStatus); err != nil {
				return domain.SavingsGoal{}, fmt.Errorf("update goal status: %w", err)
			}
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.SavingsGoal{}, fmt.Errorf("commit delete contribution: %w", err)
	}

	return r.FindGoalByID(ctx, userID, goalID)
}
