ALTER TABLE financial_profiles
    ADD COLUMN IF NOT EXISTS work_days_schedule VARCHAR(16) NOT NULL DEFAULT 'mon_fri';

ALTER TABLE financial_profiles
    DROP CONSTRAINT IF EXISTS ck_financial_profiles_work_days_schedule;

ALTER TABLE financial_profiles
    ADD CONSTRAINT ck_financial_profiles_work_days_schedule
    CHECK (work_days_schedule IN ('mon_fri', 'mon_sat', 'manual'));
