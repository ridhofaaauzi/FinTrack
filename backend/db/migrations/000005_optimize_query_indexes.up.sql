-- Migration 000005: Query optimization indexes based on FinTrack query patterns

-- 1. Speed up GetPlanWithAllocations (previously sequential scan on budget_plan_id)
CREATE INDEX IF NOT EXISTS ix_budget_allocations_plan_id
    ON budget_allocations (budget_plan_id);

-- 2. Speed up filtered transaction listing and GetBreakdownByCategory
CREATE INDEX IF NOT EXISTS ix_transactions_user_type_occurred
    ON transactions (user_id, transaction_type, occurred_at DESC)
    WHERE deleted_at IS NULL AND status = 'posted';

-- 3. Speed up period backfill for unassigned transactions
CREATE INDEX IF NOT EXISTS ix_transactions_user_unassigned
    ON transactions (user_id, occurred_at)
    WHERE budget_period_id IS NULL AND deleted_at IS NULL;
