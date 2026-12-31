ALTER TABLE financial_profiles
    DROP CONSTRAINT IF EXISTS ck_financial_profiles_work_days_schedule;

ALTER TABLE financial_profiles
    DROP COLUMN IF EXISTS work_days_schedule;
