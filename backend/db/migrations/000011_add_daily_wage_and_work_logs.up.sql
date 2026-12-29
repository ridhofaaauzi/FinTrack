-- Migration 000011: Phase 3 Sprint 3.1 - Daily Wage Scheme, Work Logs & Period Settlements

ALTER TABLE financial_profiles
    ADD COLUMN pay_scheme VARCHAR(16) NOT NULL DEFAULT 'monthly',
    ADD COLUMN daily_rate BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN overtime_hourly_rate BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN target_work_days SMALLINT NOT NULL DEFAULT 22,
    ADD CONSTRAINT ck_financial_profiles_pay_scheme
        CHECK (pay_scheme IN ('monthly', 'daily')),
    ADD CONSTRAINT ck_financial_profiles_daily_rate
        CHECK (daily_rate >= 0),
    ADD CONSTRAINT ck_financial_profiles_overtime_hourly_rate
        CHECK (overtime_hourly_rate >= 0),
    ADD CONSTRAINT ck_financial_profiles_target_work_days
        CHECK (target_work_days BETWEEN 1 AND 31);

CREATE TABLE work_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_date DATE NOT NULL,
    attendance_status VARCHAR(16) NOT NULL,
    daily_rate_snapshot BIGINT NOT NULL,
    base_pay_amount BIGINT NOT NULL,
    overtime_minutes INTEGER NOT NULL DEFAULT 0,
    overtime_amount BIGINT NOT NULL DEFAULT 0,
    note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_work_logs_user_date UNIQUE (user_id, work_date),
    CONSTRAINT ck_work_logs_attendance_status
        CHECK (attendance_status IN ('full', 'half', 'absent')),
    CONSTRAINT ck_work_logs_daily_rate_snapshot
        CHECK (daily_rate_snapshot >= 0),
    CONSTRAINT ck_work_logs_base_pay_amount
        CHECK (base_pay_amount >= 0),
    CONSTRAINT ck_work_logs_overtime_minutes
        CHECK (overtime_minutes BETWEEN 0 AND 960),
    CONSTRAINT ck_work_logs_overtime_amount
        CHECK (overtime_amount >= 0)
);

CREATE INDEX ix_work_logs_user_date
    ON work_logs (user_id, work_date DESC);

CREATE TABLE work_period_settlements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    budget_period_id UUID NOT NULL REFERENCES budget_periods(id) ON DELETE CASCADE,
    transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
    worked_days_tenths INTEGER NOT NULL,
    total_base_pay BIGINT NOT NULL,
    total_overtime_pay BIGINT NOT NULL,
    settled_amount BIGINT NOT NULL,
    settled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_work_period_settlements_user_period UNIQUE (user_id, budget_period_id),
    CONSTRAINT ck_work_period_settlements_days CHECK (worked_days_tenths >= 0),
    CONSTRAINT ck_work_period_settlements_base CHECK (total_base_pay >= 0),
    CONSTRAINT ck_work_period_settlements_overtime CHECK (total_overtime_pay >= 0),
    CONSTRAINT ck_work_period_settlements_amount CHECK (settled_amount > 0)
);
