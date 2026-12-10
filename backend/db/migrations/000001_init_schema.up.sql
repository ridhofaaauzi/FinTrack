-- FinTrack MVP Core Schema
-- Based on 03-FinTrack-ERD.md v1.0

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. users
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL,
    password_hash TEXT NOT NULL,
    display_name VARCHAR(120) NOT NULL,
    email_verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX ux_users_email ON users (lower(email));

-- 2. financial_profiles
CREATE TABLE financial_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    currency_code CHAR(3) NOT NULL DEFAULT 'IDR',
    timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Jakarta',
    payday_day SMALLINT,
    next_payday_override DATE,
    opening_balance BIGINT NOT NULL DEFAULT 0,
    setup_completed_at DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_financial_profiles_payday_day
        CHECK (payday_day IS NULL OR payday_day BETWEEN 1 AND 31)
);

-- 3. categories
CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    category_type VARCHAR(16) NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT false,
    is_archived BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_categories_type
        CHECK (category_type IN ('income', 'expense'))
);

CREATE UNIQUE INDEX ux_categories_system_name_type
    ON categories (lower(name), category_type)
    WHERE user_id IS NULL AND is_archived = false;

CREATE UNIQUE INDEX ux_categories_user_name_type
    ON categories (user_id, lower(name), category_type)
    WHERE user_id IS NOT NULL AND is_archived = false;

CREATE INDEX ix_categories_user_type_active
    ON categories (user_id, category_type)
    WHERE is_archived = false;

-- 4. budget_periods
CREATE TABLE budget_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'upcoming',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_budget_period_dates CHECK (period_end > period_start),
    CONSTRAINT ck_budget_period_status
        CHECK (status IN ('upcoming', 'active', 'closed')),
    CONSTRAINT ux_budget_period_user_start UNIQUE (user_id, period_start),
    CONSTRAINT ux_budget_period_id_user UNIQUE (id, user_id)
);

CREATE INDEX ix_budget_periods_user_dates
    ON budget_periods (user_id, period_start, period_end);

-- 5. budget_plans
CREATE TABLE budget_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    budget_period_id UUID NOT NULL UNIQUE
        REFERENCES budget_periods(id) ON DELETE CASCADE,
    planned_income BIGINT NOT NULL DEFAULT 0,
    fixed_allocations_total BIGINT NOT NULL DEFAULT 0,
    savings_allocation BIGINT NOT NULL DEFAULT 0,
    other_allocations_total BIGINT NOT NULL DEFAULT 0,
    variable_budget BIGINT NOT NULL DEFAULT 0,
    calculation_basis VARCHAR(20) NOT NULL DEFAULT 'planned_income',
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_budget_plan_amounts CHECK (
        planned_income >= 0
        AND fixed_allocations_total >= 0
        AND savings_allocation >= 0
        AND other_allocations_total >= 0
        AND variable_budget >= 0
    ),
    CONSTRAINT ck_budget_plan_basis
        CHECK (calculation_basis IN ('planned_income', 'actual_funds'))
);

-- 6. budget_allocations
CREATE TABLE budget_allocations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    budget_plan_id UUID NOT NULL
        REFERENCES budget_plans(id) ON DELETE CASCADE,
    allocation_type VARCHAR(20) NOT NULL,
    name VARCHAR(120) NOT NULL,
    amount BIGINT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_budget_allocation_type
        CHECK (allocation_type IN ('fixed', 'savings', 'other')),
    CONSTRAINT ck_budget_allocation_amount CHECK (amount >= 0)
);

-- 7. transactions
CREATE TABLE transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    budget_period_id UUID,
    category_id UUID REFERENCES categories(id) ON DELETE RESTRICT,
    transaction_type VARCHAR(16) NOT NULL,
    amount BIGINT NOT NULL,
    description TEXT,
    occurred_at TIMESTAMPTZ NOT NULL,
    payment_method VARCHAR(20),
    counts_toward_variable_budget BOOLEAN NOT NULL DEFAULT true,
    status VARCHAR(16) NOT NULL DEFAULT 'posted',
    idempotency_key VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ,
    CONSTRAINT ck_transactions_type
        CHECK (transaction_type IN ('income', 'expense')),
    CONSTRAINT ck_transactions_amount CHECK (amount > 0),
    CONSTRAINT ck_transactions_status
        CHECK (status IN ('posted', 'voided')),
    CONSTRAINT ck_transactions_payment_method
        CHECK (payment_method IS NULL OR payment_method IN ('cash', 'debit', 'credit', 'transfer', 'e-wallet', 'other')),
    CONSTRAINT fk_transactions_period_owner
        FOREIGN KEY (budget_period_id, user_id)
        REFERENCES budget_periods(id, user_id)
);

CREATE UNIQUE INDEX ux_transactions_user_idempotency
    ON transactions (user_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE INDEX ix_transactions_user_occurred
    ON transactions (user_id, occurred_at DESC)
    WHERE deleted_at IS NULL AND status = 'posted';

CREATE INDEX ix_transactions_user_period
    ON transactions (user_id, budget_period_id)
    WHERE deleted_at IS NULL AND status = 'posted';

CREATE INDEX ix_transactions_user_category_date
    ON transactions (user_id, category_id, occurred_at DESC)
    WHERE deleted_at IS NULL AND status = 'posted';
