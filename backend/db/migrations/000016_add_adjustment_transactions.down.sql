ALTER TABLE transactions
    DROP CONSTRAINT IF EXISTS ck_transactions_adjustment_direction;

ALTER TABLE transactions
    DROP CONSTRAINT IF EXISTS ck_transactions_type;

ALTER TABLE transactions
    ADD CONSTRAINT ck_transactions_type
    CHECK (transaction_type IN ('income', 'expense', 'transfer'));

ALTER TABLE transactions
    DROP COLUMN IF EXISTS adjustment_direction;
