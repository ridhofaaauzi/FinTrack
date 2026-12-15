-- Migration 000010: Phase 2 Sprint 2.5 - Password Reset Tokens & Transaction Audit Logs

CREATE TABLE password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ix_password_reset_tokens_user_active
    ON password_reset_tokens (user_id, expires_at DESC)
    WHERE used_at IS NULL;

CREATE TABLE transaction_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    transaction_id UUID NOT NULL,
    action VARCHAR(16) NOT NULL,
    before_json JSONB NOT NULL,
    after_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_transaction_audit_action
        CHECK (action IN ('update', 'delete'))
);

CREATE INDEX ix_transaction_audit_logs_user_created
    ON transaction_audit_logs (user_id, created_at DESC);

CREATE INDEX ix_transaction_audit_logs_tx_created
    ON transaction_audit_logs (transaction_id, created_at DESC);
