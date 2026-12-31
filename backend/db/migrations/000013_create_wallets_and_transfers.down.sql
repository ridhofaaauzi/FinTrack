-- 000013_create_wallets_and_transfers.down.sql

DROP INDEX IF EXISTS ix_transactions_user_dest_wallet;
DROP INDEX IF EXISTS ix_transactions_user_wallet;

ALTER TABLE transactions DROP CONSTRAINT IF EXISTS fk_transactions_dest_wallet_owner;
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS fk_transactions_wallet_owner;
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS ck_transactions_transfer_wallets;
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS ck_transactions_type;

DELETE FROM transactions WHERE transaction_type = 'transfer';

ALTER TABLE transactions
    ADD CONSTRAINT ck_transactions_type
        CHECK (transaction_type IN ('income', 'expense'));

ALTER TABLE transactions
    DROP COLUMN IF EXISTS destination_wallet_id,
    DROP COLUMN IF EXISTS wallet_id;

DROP TABLE IF EXISTS wallets;
