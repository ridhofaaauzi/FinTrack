-- 000013_create_wallets_and_transfers.up.sql
-- Adds multi-wallet / account tracking and wallet-to-wallet transfers.

CREATE TABLE wallets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    wallet_type VARCHAR(20) NOT NULL DEFAULT 'bank',
    opening_balance BIGINT NOT NULL DEFAULT 0,
    color VARCHAR(20) NOT NULL DEFAULT 'emerald',
    is_archived BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_wallets_type
        CHECK (wallet_type IN ('bank', 'ewallet', 'cash', 'other')),
    CONSTRAINT ck_wallets_color
        CHECK (color IN ('emerald', 'sky', 'violet', 'amber', 'rose', 'slate') OR color ~ '^#[0-9a-fA-F]{6}$'),
    CONSTRAINT ux_wallets_id_user UNIQUE (id, user_id)
);

CREATE UNIQUE INDEX ux_wallets_user_name_active
    ON wallets (user_id, lower(name))
    WHERE is_archived = false;

CREATE INDEX ix_wallets_user_active
    ON wallets (user_id, is_archived, created_at);

-- Extend transactions with optional wallet_id, destination_wallet_id, and 'transfer' type
ALTER TABLE transactions
    ADD COLUMN wallet_id UUID,
    ADD COLUMN destination_wallet_id UUID;

ALTER TABLE transactions
    DROP CONSTRAINT ck_transactions_type;

ALTER TABLE transactions
    ADD CONSTRAINT ck_transactions_type
        CHECK (transaction_type IN ('income', 'expense', 'transfer'));

ALTER TABLE transactions
    ADD CONSTRAINT ck_transactions_transfer_wallets
        CHECK (
            transaction_type <> 'transfer'
            OR (
                wallet_id IS NOT NULL
                AND destination_wallet_id IS NOT NULL
                AND wallet_id <> destination_wallet_id
            )
        );

ALTER TABLE transactions
    ADD CONSTRAINT fk_transactions_wallet_owner
        FOREIGN KEY (wallet_id, user_id)
        REFERENCES wallets(id, user_id)
        ON DELETE RESTRICT;

ALTER TABLE transactions
    ADD CONSTRAINT fk_transactions_dest_wallet_owner
        FOREIGN KEY (destination_wallet_id, user_id)
        REFERENCES wallets(id, user_id)
        ON DELETE RESTRICT;

CREATE INDEX ix_transactions_user_wallet
    ON transactions (user_id, wallet_id)
    WHERE deleted_at IS NULL AND status = 'posted' AND wallet_id IS NOT NULL;

CREATE INDEX ix_transactions_user_dest_wallet
    ON transactions (user_id, destination_wallet_id)
    WHERE deleted_at IS NULL AND status = 'posted' AND destination_wallet_id IS NOT NULL;
