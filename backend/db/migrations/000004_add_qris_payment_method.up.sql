ALTER TABLE transactions
    DROP CONSTRAINT IF EXISTS ck_transactions_payment_method;

ALTER TABLE transactions
    ADD CONSTRAINT ck_transactions_payment_method
        CHECK (payment_method IS NULL OR payment_method IN ('cash', 'debit', 'credit', 'transfer', 'e-wallet', 'qris', 'other'));
