-- Migration 000006: Phase 2 Sprint 2.1 - Savings Goals & Multi-Instrument Contributions

CREATE TABLE savings_goals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    instrument_type VARCHAR(24) NOT NULL DEFAULT 'bank',
    platform_name VARCHAR(80),
    target_amount BIGINT NOT NULL,
    current_estimated_value BIGINT,
    target_date DATE,
    status VARCHAR(16) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_savings_goals_instrument
        CHECK (instrument_type IN ('cash', 'bank', 'reksadana', 'emas', 'deposito', 'other')),
    CONSTRAINT ck_savings_goals_target CHECK (target_amount > 0),
    CONSTRAINT ck_savings_goals_estimated
        CHECK (current_estimated_value IS NULL OR current_estimated_value >= 0),
    CONSTRAINT ck_savings_goals_status
        CHECK (status IN ('active', 'completed', 'archived')),
    CONSTRAINT ux_savings_goals_id_user UNIQUE (id, user_id)
);

CREATE INDEX ix_savings_goals_user_status
    ON savings_goals (user_id, status);

CREATE TABLE savings_contributions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    savings_goal_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
    contribution_type VARCHAR(16) NOT NULL DEFAULT 'deposit',
    amount BIGINT NOT NULL,
    contribution_date DATE NOT NULL,
    note VARCHAR(300),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_savings_contributions_type
        CHECK (contribution_type IN ('deposit', 'withdrawal')),
    CONSTRAINT ck_savings_contributions_amount CHECK (amount > 0),
    CONSTRAINT fk_savings_contributions_goal_owner
        FOREIGN KEY (savings_goal_id, user_id)
        REFERENCES savings_goals(id, user_id) ON DELETE CASCADE
);

CREATE INDEX ix_savings_contributions_goal_date
    ON savings_contributions (savings_goal_id, contribution_date DESC, created_at DESC);

CREATE INDEX ix_savings_contributions_user_date
    ON savings_contributions (user_id, contribution_date DESC);
