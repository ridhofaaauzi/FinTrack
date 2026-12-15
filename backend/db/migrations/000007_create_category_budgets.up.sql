-- Migration 000007: Phase 2 Sprint 2.2 - Category Budgets (Per Payday Period)

CREATE TABLE category_budgets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    budget_period_id UUID NOT NULL,
    category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    limit_amount BIGINT NOT NULL,
    warning_threshold_percent SMALLINT NOT NULL DEFAULT 80,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_category_budgets_limit CHECK (limit_amount > 0),
    CONSTRAINT ck_category_budgets_threshold
        CHECK (warning_threshold_percent BETWEEN 1 AND 100),
    CONSTRAINT ux_category_budgets_period_category
        UNIQUE (budget_period_id, category_id),
    CONSTRAINT fk_category_budgets_period_owner
        FOREIGN KEY (budget_period_id, user_id)
        REFERENCES budget_periods(id, user_id) ON DELETE CASCADE
);

CREATE INDEX ix_category_budgets_user_period
    ON category_budgets (user_id, budget_period_id);
