ALTER TABLE transactions
    ADD COLUMN IF NOT EXISTS admin_fee BIGINT NOT NULL DEFAULT 0 CHECK (admin_fee >= 0);
