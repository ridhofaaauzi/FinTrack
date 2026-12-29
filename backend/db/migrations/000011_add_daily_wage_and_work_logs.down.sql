-- Revert Migration 000011: Phase 3 Sprint 3.1

DROP TABLE IF EXISTS work_period_settlements;
DROP TABLE IF EXISTS work_logs;

ALTER TABLE financial_profiles
    DROP CONSTRAINT IF EXISTS ck_financial_profiles_target_work_days,
    DROP CONSTRAINT IF EXISTS ck_financial_profiles_overtime_hourly_rate,
    DROP CONSTRAINT IF EXISTS ck_financial_profiles_daily_rate,
    DROP CONSTRAINT IF EXISTS ck_financial_profiles_pay_scheme,
    DROP COLUMN IF EXISTS target_work_days,
    DROP COLUMN IF EXISTS overtime_hourly_rate,
    DROP COLUMN IF EXISTS daily_rate,
    DROP COLUMN IF EXISTS pay_scheme;
