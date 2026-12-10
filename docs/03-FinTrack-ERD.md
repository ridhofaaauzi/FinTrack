# FinTrack --- Entity Relationship Diagram (ERD)

**Version:** 1.0\
**Status:** Draft\
**Database:** PostgreSQL\
**Related documents:** PRD v1.0 and System Design Document v1.0

------------------------------------------------------------------------

## 1. ERD Purpose

This document defines the initial relational data model for FinTrack. It
covers identity, financial settings, payday periods, plan snapshots,
income and expense transactions, categories, and allocation records.

The model intentionally separates planned financial values from actual
transactions. This is essential to avoid treating an expected salary as
money already received or counting a savings allocation twice.

## 2. Modeling Principles

1.  Every user-owned record includes `user_id` directly or is reachable
    through a user-owned parent.
2.  Monetary values use `BIGINT` for IDR in the MVP.
3.  Store timestamps in UTC (`TIMESTAMPTZ`) and use the user's IANA
    timezone for local date grouping.
4.  Budget periods store their actual start and end dates.
5.  A budget plan is snapshotted per period to preserve historical
    assumptions.
6.  Transactions represent actual financial events, not future
    expectations.
7.  Categories are typed as income or expense.
8.  Used categories are archived, not physically deleted.
9.  Transfers and savings contributions must not be modeled as ordinary
    consumption expenses.
10. All tables should include creation/update timestamps where
    applicable.

## 3. Entity Overview

  -----------------------------------------------------------------------
  Entity                              Purpose
  ----------------------------------- -----------------------------------
  `users`                             Login identity and account

  `financial_profiles`                Currency, timezone, payday, and
                                      opening-balance settings

  `categories`                        Income and expense classifications

  `budget_periods`                    Payday-based date ranges

  `budget_plans`                      Financial-plan snapshot for each
                                      period

  `budget_allocations`                Fixed, savings, and other protected
                                      allocations

  `transactions`                      Actual income and expense records

  `savings_goals`                     Savings targets (Phase 2 / optional
                                      MVP foundation)

  `savings_contributions`             Actual savings contributions (Phase
                                      2 / optional MVP foundation)
  -----------------------------------------------------------------------

## 4. ERD Diagram

``` mermaid
erDiagram
    USERS ||--|| FINANCIAL_PROFILES : has
    USERS ||--o{ CATEGORIES : owns
    USERS ||--o{ BUDGET_PERIODS : has
    USERS ||--o{ TRANSACTIONS : records
    USERS ||--o{ SAVINGS_GOALS : defines

    BUDGET_PERIODS ||--o| BUDGET_PLANS : has
    BUDGET_PLANS ||--o{ BUDGET_ALLOCATIONS : contains
    BUDGET_PERIODS ||--o{ TRANSACTIONS : groups
    CATEGORIES ||--o{ TRANSACTIONS : classifies
    SAVINGS_GOALS ||--o{ SAVINGS_CONTRIBUTIONS : receives
    TRANSACTIONS ||--o| SAVINGS_CONTRIBUTIONS : may_reference

    USERS {
        uuid id PK
        varchar email UK
        varchar password_hash
        varchar display_name
        timestamptz email_verified_at
        timestamptz created_at
        timestamptz updated_at
    }

    FINANCIAL_PROFILES {
        uuid id PK
        uuid user_id FK,UK
        char currency_code
        varchar timezone
        smallint payday_day
        date next_payday_override
        bigint opening_balance
        date setup_completed_at
        timestamptz created_at
        timestamptz updated_at
    }

    CATEGORIES {
        uuid id PK
        uuid user_id FK
        varchar name
        varchar category_type
        boolean is_default
        boolean is_archived
        timestamptz created_at
        timestamptz updated_at
    }

    BUDGET_PERIODS {
        uuid id PK
        uuid user_id FK
        date period_start
        date period_end
        varchar status
        timestamptz created_at
    }

    BUDGET_PLANS {
        uuid id PK
        uuid budget_period_id FK,UK
        bigint planned_income
        bigint fixed_allocations_total
        bigint savings_allocation
        bigint other_allocations_total
        bigint variable_budget
        varchar calculation_basis
        timestamptz confirmed_at
        timestamptz created_at
        timestamptz updated_at
    }

    BUDGET_ALLOCATIONS {
        uuid id PK
        uuid budget_plan_id FK
        varchar allocation_type
        varchar name
        bigint amount
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    TRANSACTIONS {
        uuid id PK
        uuid user_id FK
        uuid budget_period_id FK
        uuid category_id FK
        varchar transaction_type
        bigint amount
        varchar description
        timestamptz occurred_at
        varchar payment_method
        boolean counts_toward_variable_budget
        varchar status
        varchar idempotency_key
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    SAVINGS_GOALS {
        uuid id PK
        uuid user_id FK
        varchar name
        bigint target_amount
        date target_date
        varchar status
        timestamptz created_at
        timestamptz updated_at
    }

    SAVINGS_CONTRIBUTIONS {
        uuid id PK
        uuid savings_goal_id FK
        uuid transaction_id FK
        bigint amount
        date contribution_date
        varchar note
        timestamptz created_at
    }
```

**Note:** The savings entities are included as an optional foundation.
If the MVP is kept very lean, they can be deferred to Phase 2 while
retaining the savings allocation field in `budget_plans`.

## 5. Table Definitions

### 5.1 `users`

Stores authentication identity.

  Column                Type           Constraints        Description
  --------------------- -------------- ------------------ ------------------------
  `id`                  UUID           PK                 User identifier
  `email`               VARCHAR(255)   NOT NULL, UNIQUE   Login email
  `password_hash`       TEXT           NOT NULL           Secure password hash
  `display_name`        VARCHAR(120)   NOT NULL           Display name
  `email_verified_at`   TIMESTAMPTZ    NULL               Verification timestamp
  `created_at`          TIMESTAMPTZ    NOT NULL           Creation time
  `updated_at`          TIMESTAMPTZ    NOT NULL           Last update

### 5.2 `financial_profiles`

One-to-one financial configuration for each user.

  ------------------------------------------------------------------------------
  Column                   Type              Constraints       Description
  ------------------------ ----------------- ----------------- -----------------
  `id`                     UUID              PK                Profile
                                                               identifier

  `user_id`                UUID              FK, UNIQUE, NOT   Owner
                                             NULL              

  `currency_code`          CHAR(3)           NOT NULL, default Currency
                                             `IDR`             

  `timezone`               VARCHAR(64)       NOT NULL, default IANA timezone
                                             `Asia/Jakarta`    

  `payday_day`             SMALLINT          NULL, 1--31       Recurring payday
                                                               day

  `next_payday_override`   DATE              NULL              Explicit next
                                                               payday override

  `opening_balance`        BIGINT            NOT NULL, default Initial balance
                                             0                 in IDR

  `setup_completed_at`     DATE              NULL              Onboarding
                                                               completion

  `created_at`             TIMESTAMPTZ       NOT NULL          Creation time

  `updated_at`             TIMESTAMPTZ       NOT NULL          Last update
  ------------------------------------------------------------------------------

**Constraints and rules** - `user_id` references `users(id)` with
`ON DELETE CASCADE`. - At least one payday strategy must be configured
before a budget period is generated. - `payday_day` must be between 1
and 31 when present. - `opening_balance` may be negative only if the
product explicitly supports opening debt/overdraft; otherwise constrain
it to zero or greater. - For more complex payday rules, replace the two
payday columns with a dedicated settings table or explicit schedule
model.

### 5.3 `categories`

Stores built-in and user-defined categories.

  -----------------------------------------------------------------------
  Column            Type              Constraints       Description
  ----------------- ----------------- ----------------- -----------------
  `id`              UUID              PK                Category
                                                        identifier

  `user_id`         UUID              FK, NULL for      Owner
                                      system defaults   

  `name`            VARCHAR(80)       NOT NULL          Category name

  `category_type`   VARCHAR(16)       NOT NULL          `income` or
                                                        `expense`

  `is_default`      BOOLEAN           NOT NULL, default System-provided
                                      false             category

  `is_archived`     BOOLEAN           NOT NULL, default Hidden from
                                      false             new-entry choices

  `created_at`      TIMESTAMPTZ       NOT NULL          Creation time

  `updated_at`      TIMESTAMPTZ       NOT NULL          Last update
  -----------------------------------------------------------------------

**Constraints and rules** - `category_type IN ('income', 'expense')`. -
A user can use system defaults or their own categories. - A custom
category must belong to the authenticated user. - A transaction's
category type must match its transaction type. Enforce in service logic
or with a stronger database design if needed. - Use partial unique
indexes for active category names per user and type, taking care to
handle system defaults separately.

### 5.4 `budget_periods`

Represents a payday-based financial period.

  Column           Type          Constraints    Description
  ---------------- ------------- -------------- --------------------------------
  `id`             UUID          PK             Period identifier
  `user_id`        UUID          FK, NOT NULL   Owner
  `period_start`   DATE          NOT NULL       Inclusive start date
  `period_end`     DATE          NOT NULL       Exclusive end date
  `status`         VARCHAR(16)   NOT NULL       `upcoming`, `active`, `closed`
  `created_at`     TIMESTAMPTZ   NOT NULL       Creation time

**Constraints and rules** - `period_end > period_start`. - Periods for
one user must not overlap. - Recommended unique constraint:
`(user_id, period_start)`. - Store end date as exclusive to simplify
date-range queries:
`occurred_local_date >= period_start AND occurred_local_date < period_end`. -
If the API displays an inclusive final day, derive it as
`period_end - 1 day`.

### 5.5 `budget_plans`

Stores a confirmed plan snapshot for a budget period.

  ----------------------------------------------------------------------------------
  Column                      Type              Constraints       Description
  --------------------------- ----------------- ----------------- ------------------
  `id`                        UUID              PK                Plan identifier

  `budget_period_id`          UUID              FK, UNIQUE, NOT   Related period
                                                NULL              

  `planned_income`            BIGINT            NOT NULL          Expected income

  `fixed_allocations_total`   BIGINT            NOT NULL          Fixed protected
                                                                  allocations

  `savings_allocation`        BIGINT            NOT NULL          Planned savings

  `other_allocations_total`   BIGINT            NOT NULL          Other protected
                                                                  amounts

  `variable_budget`           BIGINT            NOT NULL          Spendable variable
                                                                  plan

  `calculation_basis`         VARCHAR(20)       NOT NULL          `planned_income`
                                                                  or `actual_funds`

  `confirmed_at`              TIMESTAMPTZ       NULL              Confirmation time

  `created_at`                TIMESTAMPTZ       NOT NULL          Creation time

  `updated_at`                TIMESTAMPTZ       NOT NULL          Last update
  ----------------------------------------------------------------------------------

**Constraints and rules** - All allocation values must be zero or
greater. - `variable_budget` should equal
`max(0, planned_income - fixed_allocations_total - savings_allocation - other_allocations_total)`
when calculation basis is `planned_income`. - If protected allocations
exceed income, persist a validation state or return a validation error;
do not silently represent the result as a valid plan. - A plan snapshot
should be immutable after period closure. Corrections should be
auditable.

### 5.6 `budget_allocations`

Stores individual protected allocations within a plan.

  -------------------------------------------------------------------------
  Column              Type              Constraints       Description
  ------------------- ----------------- ----------------- -----------------
  `id`                UUID              PK                Allocation
                                                          identifier

  `budget_plan_id`    UUID              FK, NOT NULL      Parent plan

  `allocation_type`   VARCHAR(20)       NOT NULL          `fixed`,
                                                          `savings`,
                                                          `other`

  `name`              VARCHAR(120)      NOT NULL          Allocation label

  `amount`            BIGINT            NOT NULL          Amount in IDR

  `is_active`         BOOLEAN           NOT NULL, default Whether included
                                        true              

  `created_at`        TIMESTAMPTZ       NOT NULL          Creation time

  `updated_at`        TIMESTAMPTZ       NOT NULL          Last update
  -------------------------------------------------------------------------

Use this table as the detailed source for the allocation totals in
`budget_plans`, or remove the duplicated total columns and aggregate
allocations. For the MVP, storing both can improve read performance, but
updates must occur in one database transaction and be validated against
the detail rows.

### 5.7 `transactions`

Stores actual income and expense events.

  ---------------------------------------------------------------------------------------
  Column                            Type              Constraints       Description
  --------------------------------- ----------------- ----------------- -----------------
  `id`                              UUID              PK                Transaction
                                                                        identifier

  `user_id`                         UUID              FK, NOT NULL      Owner

  `budget_period_id`                UUID              FK, NULL          Associated payday
                                                      initially         period

  `category_id`                     UUID              FK, NULL if       Category
                                                      uncategorized is  
                                                      allowed           

  `transaction_type`                VARCHAR(16)       NOT NULL          `income` or
                                                                        `expense`

  `amount`                          BIGINT            NOT NULL, greater Amount in IDR
                                                      than 0            

  `description`                     TEXT              NULL              Note

  `occurred_at`                     TIMESTAMPTZ       NOT NULL          Actual event
                                                                        timestamp

  `payment_method`                  VARCHAR(20)       NULL              Payment method

  `counts_toward_variable_budget`   BOOLEAN           NOT NULL, default Budget inclusion
                                                      true for eligible 
                                                      expenses          

  `status`                          VARCHAR(16)       NOT NULL, default `posted` or
                                                      `posted`          `voided`

  `idempotency_key`                 VARCHAR(100)      NULL              Retry protection
                                                                        key

  `created_at`                      TIMESTAMPTZ       NOT NULL          Creation time

  `updated_at`                      TIMESTAMPTZ       NOT NULL          Last update

  `deleted_at`                      TIMESTAMPTZ       NULL              Soft deletion
                                                                        time
  ---------------------------------------------------------------------------------------

**Constraints and rules** - `amount > 0`. -
`transaction_type IN ('income', 'expense')`. -
`status IN ('posted', 'voided')`. - `user_id` must match the category
owner or category must be a system default. - The associated period must
belong to the same user. - Only posted, non-deleted transactions are
included in totals. - Only eligible expense transactions count toward
the variable budget. - Income transactions never count as expenses. -
Use a partial unique index for `(user_id, idempotency_key)` where the
key is not null. - If a transaction is edited to a different date,
reassign it to the correct budget period.

### 5.8 `savings_goals` (Phase 2)

  -----------------------------------------------------------------------
  Column            Type              Constraints       Description
  ----------------- ----------------- ----------------- -----------------
  `id`              UUID              PK                Goal identifier

  `user_id`         UUID              FK, NOT NULL      Owner

  `name`            VARCHAR(120)      NOT NULL          Goal name

  `target_amount`   BIGINT            NOT NULL, greater Target
                                      than 0            

  `target_date`     DATE              NULL              Desired
                                                        completion date

  `status`          VARCHAR(16)       NOT NULL          `active`,
                                                        `completed`,
                                                        `archived`

  `created_at`      TIMESTAMPTZ       NOT NULL          Creation time

  `updated_at`      TIMESTAMPTZ       NOT NULL          Last update
  -----------------------------------------------------------------------

### 5.9 `savings_contributions` (Phase 2)

  --------------------------------------------------------------------------------
  Column                Type              Constraints       Description
  --------------------- ----------------- ----------------- ----------------------
  `id`                  UUID              PK                Contribution
                                                            identifier

  `savings_goal_id`     UUID              FK, NOT NULL      Related goal

  `transaction_id`      UUID              FK, NULL          Optional linked
                                                            transfer/transaction

  `amount`              BIGINT            NOT NULL, greater Contribution amount
                                          than 0            

  `contribution_date`   DATE              NOT NULL          Contribution date

  `note`                TEXT              NULL              Note

  `created_at`          TIMESTAMPTZ       NOT NULL          Creation time
  --------------------------------------------------------------------------------

A contribution is not an expense. If it is represented in a future
account ledger as a transfer from spending account to savings account,
the transfer must not reduce net worth or be counted as consumption.

## 6. Relationships and Cardinality

  -----------------------------------------------------------------------------
  Parent            Child                   Cardinality       Rule
  ----------------- ----------------------- ----------------- -----------------
  users             financial_profiles      1:1               One profile per
                                                              user

  users             categories              1:N               User-owned
                                                              categories

  users             budget_periods          1:N               Multiple
                                                              historical
                                                              periods

  users             transactions            1:N               User transaction
                                                              history

  budget_periods    budget_plans            1:0..1            A period may have
                                                              one plan

  budget_plans      budget_allocations      1:N               Plan contains
                                                              allocations

  budget_periods    transactions            1:N               Transactions are
                                                              assigned to
                                                              periods

  categories        transactions            1:N               Category
                                                              classifies
                                                              transactions

  users             savings_goals           1:N               User may have
                                                              multiple goals

  savings_goals     savings_contributions   1:N               Goal receives
                                                              contributions
  -----------------------------------------------------------------------------

## 7. Recommended Indexes

``` sql
-- User lookup
CREATE UNIQUE INDEX ux_users_email ON users (lower(email));

-- Financial profile
CREATE UNIQUE INDEX ux_financial_profiles_user_id
    ON financial_profiles (user_id);

-- Payday periods
CREATE UNIQUE INDEX ux_budget_periods_user_start
    ON budget_periods (user_id, period_start);

CREATE INDEX ix_budget_periods_user_dates
    ON budget_periods (user_id, period_start, period_end);

-- Transactions: primary dashboard/report access path
CREATE INDEX ix_transactions_user_occurred
    ON transactions (user_id, occurred_at DESC)
    WHERE deleted_at IS NULL AND status = 'posted';

CREATE INDEX ix_transactions_user_period
    ON transactions (user_id, budget_period_id)
    WHERE deleted_at IS NULL AND status = 'posted';

CREATE INDEX ix_transactions_user_category_date
    ON transactions (user_id, category_id, occurred_at DESC)
    WHERE deleted_at IS NULL AND status = 'posted';

CREATE UNIQUE INDEX ux_transactions_user_idempotency
    ON transactions (user_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- Categories
CREATE INDEX ix_categories_user_type_active
    ON categories (user_id, category_type)
    WHERE is_archived = false;
```

Review indexes against real query plans before adding more. Excessive
indexes slow writes and consume storage.

## 8. Important Data Integrity Rules

### 8.1 Cross-user consistency

Application queries must scope by authenticated `user_id`. Add composite
foreign keys where useful to ensure related records belong to the same
user. For example, a transaction's `(budget_period_id, user_id)` should
reference a unique `(id, user_id)` key on `budget_periods`.

### 8.2 Category ownership

A transaction may reference: - A system category with `user_id IS NULL`;
or - A custom category owned by the same user.

The service must validate this before insertion. A more normalized
alternative is a separate global-category table and user-category table.

### 8.3 Transaction and period assignment

The backend determines the budget period based on: - Transaction
timestamp. - User timezone. - Stored period boundaries.

Do not accept an arbitrary `budget_period_id` from the client without
validating ownership and date membership.

### 8.4 Soft deletion and auditability

For the MVP, `deleted_at` allows a transaction to be hidden from normal
lists while preserving traceability. Consider a dedicated
`transaction_audit_logs` table in a later iteration to store
before/after values, actor, and reason.

### 8.5 Plan snapshot consistency

When a user confirms or updates a plan: 1. Begin database transaction.
2. Validate period ownership and status. 3. Validate allocation details.
4. Recalculate allocation totals. 5. Recalculate variable budget. 6.
Update plan snapshot and allocation rows. 7. Commit.

## 9. Example PostgreSQL DDL

The following is a starting point, not a complete production migration.
Add UUID generation strategy, triggers or application-managed
timestamps, composite ownership constraints, and seed data as part of
implementation.

``` sql
CREATE TABLE users (
    id UUID PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    password_hash TEXT NOT NULL,
    display_name VARCHAR(120) NOT NULL,
    email_verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX ux_users_email ON users (lower(email));

CREATE TABLE financial_profiles (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    currency_code CHAR(3) NOT NULL DEFAULT 'IDR',
    timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Jakarta',
    payday_day SMALLINT,
    next_payday_override DATE,
    opening_balance BIGINT NOT NULL DEFAULT 0,
    setup_completed_at DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_financial_profiles_payday_day
        CHECK (payday_day IS NULL OR payday_day BETWEEN 1 AND 31)
);

CREATE TABLE categories (
    id UUID PRIMARY KEY,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    category_type VARCHAR(16) NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT false,
    is_archived BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_categories_type
        CHECK (category_type IN ('income', 'expense'))
);

CREATE TABLE budget_periods (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'upcoming',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_budget_period_dates CHECK (period_end > period_start),
    CONSTRAINT ck_budget_period_status
        CHECK (status IN ('upcoming', 'active', 'closed')),
    CONSTRAINT ux_budget_period_user_start UNIQUE (user_id, period_start),
    CONSTRAINT ux_budget_period_id_user UNIQUE (id, user_id)
);

CREATE TABLE budget_plans (
    id UUID PRIMARY KEY,
    budget_period_id UUID NOT NULL UNIQUE
        REFERENCES budget_periods(id) ON DELETE CASCADE,
    planned_income BIGINT NOT NULL DEFAULT 0,
    fixed_allocations_total BIGINT NOT NULL DEFAULT 0,
    savings_allocation BIGINT NOT NULL DEFAULT 0,
    other_allocations_total BIGINT NOT NULL DEFAULT 0,
    variable_budget BIGINT NOT NULL DEFAULT 0,
    calculation_basis VARCHAR(20) NOT NULL DEFAULT 'planned_income',
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_budget_plan_amounts CHECK (
        planned_income >= 0 AND fixed_allocations_total >= 0
        AND savings_allocation >= 0 AND other_allocations_total >= 0
        AND variable_budget >= 0
    ),
    CONSTRAINT ck_budget_plan_basis
        CHECK (calculation_basis IN ('planned_income', 'actual_funds'))
);

CREATE TABLE budget_allocations (
    id UUID PRIMARY KEY,
    budget_plan_id UUID NOT NULL
        REFERENCES budget_plans(id) ON DELETE CASCADE,
    allocation_type VARCHAR(20) NOT NULL,
    name VARCHAR(120) NOT NULL,
    amount BIGINT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_budget_allocation_type
        CHECK (allocation_type IN ('fixed', 'savings', 'other')),
    CONSTRAINT ck_budget_allocation_amount CHECK (amount >= 0)
);

CREATE TABLE transactions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    budget_period_id UUID,
    category_id UUID REFERENCES categories(id) ON DELETE RESTRICT,
    transaction_type VARCHAR(16) NOT NULL,
    amount BIGINT NOT NULL,
    description TEXT,
    occurred_at TIMESTAMPTZ NOT NULL,
    payment_method VARCHAR(20),
    counts_toward_variable_budget BOOLEAN NOT NULL DEFAULT true,
    status VARCHAR(16) NOT NULL DEFAULT 'posted',
    idempotency_key VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ,
    CONSTRAINT ck_transactions_type
        CHECK (transaction_type IN ('income', 'expense')),
    CONSTRAINT ck_transactions_amount CHECK (amount > 0),
    CONSTRAINT ck_transactions_status
        CHECK (status IN ('posted', 'voided')),
    CONSTRAINT fk_transactions_period_owner
        FOREIGN KEY (budget_period_id, user_id)
        REFERENCES budget_periods(id, user_id)
);

CREATE UNIQUE INDEX ux_transactions_user_idempotency
    ON transactions (user_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE INDEX ix_transactions_user_occurred
    ON transactions (user_id, occurred_at DESC)
    WHERE deleted_at IS NULL AND status = 'posted';

CREATE INDEX ix_transactions_user_period
    ON transactions (user_id, budget_period_id)
    WHERE deleted_at IS NULL AND status = 'posted';

CREATE TABLE savings_goals (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    target_amount BIGINT NOT NULL,
    target_date DATE,
    status VARCHAR(16) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_savings_goal_target CHECK (target_amount > 0),
    CONSTRAINT ck_savings_goal_status
        CHECK (status IN ('active', 'completed', 'archived'))
);

CREATE TABLE savings_contributions (
    id UUID PRIMARY KEY,
    savings_goal_id UUID NOT NULL
        REFERENCES savings_goals(id) ON DELETE CASCADE,
    transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
    amount BIGINT NOT NULL,
    contribution_date DATE NOT NULL,
    note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_savings_contribution_amount CHECK (amount > 0)
);
```

**DDL implementation notes** - The DDL above uses `UUID` identifiers;
choose a consistent UUID generation strategy in the application or
database. - Add a composite unique key on `(id, user_id)` to categories
and a composite foreign key from transactions if strict category
ownership is to be enforced at database level. - The `budget_period_id`
can be nullable during transaction creation only if the service supports
an explicit unassigned state. Prefer assigning it before insert. - A
production schema should add check constraints for payment methods and
validate category type against transaction type. - Consider PostgreSQL
exclusion constraints to prevent overlapping periods per user. This
requires a suitable range type and GiST index.

## 10. Query Examples

### 10.1 Total variable expense for a budget period

``` sql
SELECT COALESCE(SUM(amount), 0) AS actual_variable_spend
FROM transactions
WHERE user_id = $1
  AND budget_period_id = $2
  AND transaction_type = 'expense'
  AND counts_toward_variable_budget = true
  AND status = 'posted'
  AND deleted_at IS NULL;
```

### 10.2 Expense by category

``` sql
SELECT
    c.id AS category_id,
    c.name AS category_name,
    SUM(t.amount) AS total_amount
FROM transactions t
JOIN categories c ON c.id = t.category_id
WHERE t.user_id = $1
  AND t.transaction_type = 'expense'
  AND t.occurred_at >= $2
  AND t.occurred_at < $3
  AND t.status = 'posted'
  AND t.deleted_at IS NULL
GROUP BY c.id, c.name
ORDER BY total_amount DESC;
```

### 10.3 Daily expense total

``` sql
SELECT
    (occurred_at AT TIME ZONE $2)::date AS local_date,
    SUM(amount) AS total_amount
FROM transactions
WHERE user_id = $1
  AND transaction_type = 'expense'
  AND occurred_at >= $3
  AND occurred_at < $4
  AND status = 'posted'
  AND deleted_at IS NULL
GROUP BY local_date
ORDER BY local_date;
```

The application should calculate UTC range boundaries from the user's
timezone and pass them as parameters. Avoid applying timezone conversion
to indexed timestamp columns in high-volume filtering predicates where a
UTC range can be used instead.

## 11. Future Schema Extensions

### 11.1 Accounts and Transfers

For multi-wallet support, introduce: - `financial_accounts`: cash, bank,
e-wallet, savings account. - `transfers`: movement between two
accounts. - Optionally a unified `ledger_entries` table for double-entry
accounting.

Do not treat a transfer between owned accounts as income or expense.

### 11.2 Recurring Transactions

Introduce: - `recurring_transaction_templates`. - `recurrence_rules`. -
`generated_transaction_occurrences`.

Generated transactions should be traceable to their template and should
not be silently duplicated.

### 11.3 Audit Logs

Introduce `transaction_audit_logs` with: - Transaction ID. - Actor/user
ID. - Action. - Before JSON snapshot. - After JSON snapshot. - Reason
(optional). - Timestamp.

### 11.4 Notifications

Introduce: - `notification_preferences`. - `notifications`. -
`notification_deliveries`.

## 12. ERD Validation Checklist

-   [ ] Every user-owned entity can be traced to one user.
-   [ ] Cross-user foreign references are rejected.
-   [ ] One financial profile exists per user.
-   [ ] Budget periods do not overlap.
-   [ ] Each budget period has at most one plan snapshot.
-   [ ] Allocation totals reconcile with plan totals.
-   [ ] Transactions have positive amounts.
-   [ ] Income and expense categories are not mixed.
-   [ ] Deleted/voided transactions are excluded from totals.
-   [ ] Payday period assignment respects user timezone.
-   [ ] Savings contributions are not included in consumption expense
    totals.
-   [ ] Transfers are not counted as income or expense.
-   [ ] Required dashboard queries have appropriate indexes.

## 13. Recommended Implementation Order

1.  `users`
2.  `financial_profiles`
3.  `categories`
4.  `budget_periods`
5.  `budget_plans`
6.  `budget_allocations`
7.  `transactions`
8.  Savings tables (Phase 2)
9.  Audit and recurring transaction tables (later phase)

Create migrations in small, reversible steps. Add seed data for default
categories and test fixtures for payday edge cases.
