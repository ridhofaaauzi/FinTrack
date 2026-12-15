-- Migration 000008: Phase 2 Sprint 2.3 - Recurring Income & Expenses

CREATE TABLE recurring_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
    transaction_type VARCHAR(16) NOT NULL,
    amount BIGINT NOT NULL,
    description VARCHAR(255) NOT NULL,
    payment_method VARCHAR(24),
    counts_toward_variable_budget BOOLEAN NOT NULL DEFAULT false,
    frequency VARCHAR(16) NOT NULL DEFAULT 'monthly',
    day_of_month SMALLINT,
    next_run_date DATE NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_recurring_templates_type
        CHECK (transaction_type IN ('income', 'expense')),
    CONSTRAINT ck_recurring_templates_amount CHECK (amount > 0),
    CONSTRAINT ck_recurring_templates_payment_method
        CHECK (payment_method IS NULL OR payment_method IN ('cash', 'debit', 'credit', 'transfer', 'e-wallet', 'qris', 'other')),
    CONSTRAINT ck_recurring_templates_frequency
        CHECK (frequency IN ('monthly', 'weekly', 'biweekly')),
    CONSTRAINT ck_recurring_templates_day_of_month
        CHECK (day_of_month IS NULL OR day_of_month BETWEEN 1 AND 31),
    CONSTRAINT ux_recurring_templates_id_user UNIQUE (id, user_id)
);

CREATE INDEX ix_recurring_templates_user_active_next
    ON recurring_templates (user_id, is_active, next_run_date);

CREATE TABLE recurring_occurrences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
    scheduled_date DATE NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'generated',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_recurring_occurrences_status
        CHECK (status IN ('generated', 'skipped')),
    CONSTRAINT ux_recurring_occurrences_template_date
        UNIQUE (template_id, scheduled_date),
    CONSTRAINT fk_recurring_occurrences_template_owner
        FOREIGN KEY (template_id, user_id)
        REFERENCES recurring_templates(id, user_id) ON DELETE CASCADE
);

CREATE INDEX ix_recurring_occurrences_user_date
    ON recurring_occurrences (user_id, scheduled_date DESC);
