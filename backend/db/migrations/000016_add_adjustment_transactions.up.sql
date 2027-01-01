ALTER TABLE transactions
    ADD COLUMN IF NOT EXISTS adjustment_direction VARCHAR(3);

ALTER TABLE transactions
    DROP CONSTRAINT IF EXISTS ck_transactions_type;

ALTER TABLE transactions
    ADD CONSTRAINT ck_transactions_type
    CHECK (transaction_type IN ('income', 'expense', 'transfer', 'adjustment'));

ALTER TABLE transactions
    DROP CONSTRAINT IF EXISTS ck_transactions_adjustment_direction;

ALTER TABLE transactions
    ADD CONSTRAINT ck_transactions_adjustment_direction
    CHECK (
        transaction_type <> 'adjustment'
        OR (adjustment_direction IN ('in', 'out') AND wallet_id IS NOT NULL)
    );
