# FinTrack --- System Design Document (SDD)

**Version:** 1.0\
**Status:** Draft\
**Related document:** Product Requirements Document v1.0\
**Architecture style:** Modular Monolith\
**Initial deployment:** Dockerized web application

------------------------------------------------------------------------

## 1. Purpose

This document translates the FinTrack PRD into a technical design. It
defines the system architecture, modules, data flow, API boundaries,
security controls, and operational considerations for the MVP.

The design prioritizes correctness of financial calculations, strict
user-data isolation, maintainability, and a path to future growth
without introducing premature microservice complexity.

## 2. Design Goals

1.  Keep financial calculations deterministic and testable.
2.  Isolate each user's data.
3.  Separate planned budget values from actual cash movements.
4.  Support payday-based budget periods and calendar-month reporting.
5.  Make transaction writes consistent and safe to retry.
6.  Keep the codebase modular and suitable for a small development team.
7.  Support future accounts, recurring transactions, exports, and
    integrations.

## 3. Technology Stack

  -----------------------------------------------------------------------
  Layer                   Recommended technology  Responsibility
  ----------------------- ----------------------- -----------------------
  Frontend                React + TypeScript      User interface

  Build tool              Vite                    Frontend
                                                  development/build

  Routing                 React Router            Client-side navigation

  Server state            TanStack Query          API cache and
                                                  synchronization

  Forms                   React Hook Form + Zod   Form state and
                                                  validation

  UI                      Tailwind CSS +          Design system
                          shadcn/ui               

  Backend                 Go                      HTTP API and business
                                                  logic

  HTTP router             Chi or Gin              Routing and middleware

  Database                PostgreSQL              Persistent relational
                                                  data

  Query layer             SQLC                    Type-safe SQL access

  Migration               golang-migrate or Atlas Database migrations

  API contract            OpenAPI                 API documentation

  Local environment       Docker Compose          Reproducible services

  Testing                 Go testing +            Unit and integration
                          Testcontainers          tests
                          (optional)              
  -----------------------------------------------------------------------

**Recommendation:** Use SQLC with explicit SQL for the finance domain.
Financial calculations and reporting often benefit from visible,
optimized SQL. GORM is also viable, but avoid mixing multiple
persistence approaches without a clear reason.

## 4. Architecture Overview

Use a modular monolith initially. The frontend communicates with one
backend API. The backend is divided into business modules that share one
PostgreSQL database but do not directly depend on each other's internal
implementation.

``` mermaid
flowchart TB
    U[User] --> FE[React Web Application]
    FE -->|HTTPS / JSON| API[Go REST API]
    API --> MW[Middleware: Auth, Validation, Rate Limit]
    MW --> MOD[Application Modules]
    MOD --> AUTH[Identity & Access]
    MOD --> PROFILE[Financial Profile]
    MOD --> TX[Transactions]
    MOD --> CAT[Categories]
    MOD --> BUDGET[Budget & Payday Engine]
    MOD --> REPORT[Reports]
    AUTH --> DB[(PostgreSQL)]
    PROFILE --> DB
    TX --> DB
    CAT --> DB
    BUDGET --> DB
    REPORT --> DB
```

### 4.1 Architectural Decisions

-   **Modular monolith:** simpler deployment and transactions for the
    MVP.
-   **REST API:** straightforward integration and OpenAPI support.
-   **PostgreSQL:** relational integrity, constraints, and robust
    reporting.
-   **SQLC:** explicit, type-safe database queries.
-   **Server-authoritative calculations:** frontend displays calculated
    values but does not decide authoritative budgets.
-   **Period snapshots:** preserve the assumptions used for each budget
    period.
-   **No microservices in MVP:** split services only when independent
    scaling or ownership becomes necessary.

## 5. Backend Module Boundaries

### 5.1 Identity Module

Responsibilities: - Registration and login. - Password hashing. -
Session/refresh-token lifecycle. - User profile basics. - Authentication
middleware integration.

### 5.2 Financial Profile Module

Responsibilities: - Salary and expected-income configuration. - Payday
settings. - Timezone and currency. - Opening balance. - Fixed and
protected allocations. - Financial-plan configuration.

### 5.3 Category Module

Responsibilities: - Default and custom categories. - Income/expense
category type. - Category archival. - User ownership validation.

### 5.4 Transaction Module

Responsibilities: - Income and expense CRUD. - Transaction validation. -
Transaction history and filtering. - Transaction audit data. -
Idempotency handling for create operations.

### 5.5 Budget Module

Responsibilities: - Generate and maintain payday periods. - Create
period plan snapshots. - Calculate variable budget. - Calculate actual
eligible spending. - Calculate remaining variable budget. - Calculate
dynamic daily safe limit. - Determine spending status. - Return payday
countdown and runway data.

### 5.6 Reporting Module

Responsibilities: - Calendar-day and calendar-month aggregates. -
Payday-period summaries. - Category breakdowns. - Income and expense
trends. - Export preparation (later phase).

## 6. Suggested Backend Folder Structure

``` text
backend/
├── cmd/
│   └── api/
│       └── main.go
├── internal/
│   ├── app/
│   │   ├── app.go
│   │   └── routes.go
│   ├── config/
│   │   └── config.go
│   ├── platform/
│   │   ├── database/
│   │   ├── logger/
│   │   ├── clock/
│   │   └── httpx/
│   ├── middleware/
│   │   ├── auth.go
│   │   ├── rate_limit.go
│   │   ├── request_id.go
│   │   └── recovery.go
│   ├── modules/
│   │   ├── identity/
│   │   │   ├── domain/
│   │   │   ├── application/
│   │   │   ├── infrastructure/
│   │   │   └── delivery/http/
│   │   ├── profile/
│   │   ├── category/
│   │   ├── transaction/
│   │   ├── budget/
│   │   └── report/
│   └── shared/
│       ├── errors/
│       ├── money/
│       ├── pagination/
│       └── validation/
├── db/
│   ├── migrations/
│   └── queries/
├── api/
│   └── openapi.yaml
├── tests/
│   ├── integration/
│   └── fixtures/
├── Dockerfile
├── go.mod
└── README.md
```

Each module follows a lightweight layered structure: - `domain`:
entities, value objects, and business rules. - `application`: use cases
and orchestration. - `infrastructure`: database repositories and
external adapters. - `delivery/http`: handlers, request DTOs, and
response DTOs.

Do not create interfaces for every struct by default. Introduce
interfaces at meaningful boundaries, especially where they enable
testing or isolate infrastructure.

## 7. Suggested Frontend Folder Structure

``` text
frontend/
├── public/
├── src/
│   ├── app/
│   │   ├── router/
│   │   ├── providers/
│   │   └── query-client.ts
│   ├── components/
│   │   ├── ui/
│   │   ├── layout/
│   │   └── feedback/
│   ├── features/
│   │   ├── auth/
│   │   ├── dashboard/
│   │   ├── transactions/
│   │   ├── categories/
│   │   ├── financial-profile/
│   │   ├── budget/
│   │   └── reports/
│   ├── lib/
│   │   ├── api-client.ts
│   │   ├── date.ts
│   │   ├── money.ts
│   │   └── utils.ts
│   ├── hooks/
│   ├── types/
│   └── main.tsx
├── package.json
└── vite.config.ts
```

Feature folders should own their API functions, query keys, schemas,
hooks, and UI components where practical.

## 8. Core Domain Concepts

### 8.1 User

An individual account owner.

### 8.2 Financial Profile

The user's currency, timezone, payday rule, expected income, and opening
balance configuration.

### 8.3 Budget Period

A date interval from one payday to the day before the next payday.

### 8.4 Budget Plan Snapshot

A stored snapshot of planned income and protected allocations for a
specific budget period.

### 8.5 Transaction

An actual income or expense event. Planned salary is not an actual
transaction until received.

### 8.6 Category

A label used to classify income or expense transactions.

### 8.7 Allocation

An amount reserved for a purpose, such as fixed obligations, savings, or
another protected use.

## 9. Financial Calculation Engine

All authoritative calculations run on the backend. Implement the
calculation engine as pure domain functions where possible.

### 9.1 Money Representation

Recommended database representation: - Store IDR as integer rupiah
(`BIGINT`) because the MVP is IDR-only and rupiah has no fractional
minor unit in normal use. - If multi-currency is planned, use a
documented fixed-precision decimal strategy and store currency code on
every monetary record. - Never use `float32` or `float64` for financial
values.

In Go, use `int64` for IDR amounts with validation against overflow and
non-negative rules where applicable.

### 9.2 Budget Formulas

``` text
variable_budget =
    max(0, planned_income
           - fixed_allocations
           - savings_allocation
           - other_protected_allocations)

actual_variable_spend =
    sum(eligible expense transactions in the budget period)

remaining_variable_budget =
    variable_budget - actual_variable_spend

remaining_days =
    count of calendar days from today (inclusive)
    to the next payday (exclusive)

daily_safe_limit =
    max(0, remaining_variable_budget) / remaining_days
```

Use integer division for the displayed IDR limit. The system may retain
the exact numerator and denominator for explanation. Any rounding
remainder stays in the remaining budget; do not create extra spendable
money by rounding up.

### 9.3 Important Calculation Rules

1.  Planned income is not cash. Show it as a plan assumption.
2.  Actual income increases actual cash position.
3.  Fixed allocations reduce the spendable plan even if the user has not
    yet paid the bill.
4.  If actual fixed expenses are also recorded, do not subtract them
    twice from variable budget. They are either protected allocations in
    the plan or expenses in the actual cash ledger, with distinct
    semantics.
5.  Savings allocation is not the same as a savings transfer or
    contribution.
6.  Transfers between owned accounts are not consumption expenses.
7.  Refunds should either be represented as income/refund transactions
    or linked reversals; choose one consistent model.
8.  An expense may be tagged as `counts_toward_variable_budget` to
    distinguish flexible spending from fixed obligations.
9.  If remaining days is zero or negative due to an invalid period,
    return a domain error and repair the period boundary rather than
    dividing by zero.
10. When remaining budget is negative, display over-budget status and a
    zero daily safe limit; also show the negative balance separately.

### 9.4 Period Boundary Logic

Recommended rule: - A period starts on payday at local midnight. - A
period ends immediately before the next payday at local midnight. - The
next payday belongs to the next period. - For a configured payday day
such as 31, use the last day of a month that has fewer days. - Persist
actual `period_start` and `period_end` dates for each generated
period. - Store timestamps in UTC; derive local date boundaries using
the user's IANA timezone.

Use a clock abstraction so tests can freeze time and cover payday edge
cases.

### 9.5 Recalculation Strategy

For the MVP, calculate dashboard budget values from indexed transaction
queries when requested. This reduces stale derived data and keeps the
source of truth simple.

If volume later requires caching: - Add a period summary table or
cache. - Update it transactionally or rebuild it from source
transactions. - Treat transactions and plan snapshots as source of
truth. - Add reconciliation tests to compare cached totals against raw
transaction sums.

## 10. Data Flow

### 10.1 Create Expense

``` mermaid
sequenceDiagram
    actor User
    participant Web as React App
    participant API as Go API
    participant Auth as Auth Middleware
    participant Tx as Transaction Service
    participant DB as PostgreSQL
    User->>Web: Submit expense form
    Web->>API: POST /api/v1/transactions
    API->>Auth: Validate access/session
    Auth-->>API: Authenticated user ID
    API->>Tx: Create expense
    Tx->>Tx: Validate amount, category, date
    Tx->>DB: Insert transaction (user-scoped)
    DB-->>Tx: Created transaction
    Tx-->>API: Transaction result
    API-->>Web: 201 Created
    Web->>API: GET dashboard summary
    API-->>Web: Updated totals and daily limit
```

### 10.2 Dashboard Read

1.  Authenticate user.
2.  Load financial profile and timezone.
3.  Resolve active payday period.
4.  Load active budget plan snapshot.
5.  Aggregate actual income and eligible expenses.
6.  Calculate remaining variable budget and daily safe limit.
7.  Load category breakdown and recent transactions.
8.  Return a single dashboard response.

## 11. API Design

Base path: `/api/v1`

Use JSON request and response bodies. All endpoints require
authentication except registration and login.

### 11.1 Authentication

  Method   Endpoint           Purpose
  -------- ------------------ -----------------------
  POST     `/auth/register`   Create account
  POST     `/auth/login`      Authenticate
  POST     `/auth/refresh`    Refresh session/token
  POST     `/auth/logout`     Revoke session

### 11.2 Profile and Plan

  Method   Endpoint                      Purpose
  -------- ----------------------------- ---------------------------
  GET      `/me`                         Current user
  GET      `/financial-profile`          Read financial settings
  PUT      `/financial-profile`          Update financial settings
  GET      `/budget-periods/current`     Current payday period
  GET      `/budget-periods`             List periods
  GET      `/budget-periods/{id}/plan`   Read period plan
  PUT      `/budget-periods/{id}/plan`   Update period plan

### 11.3 Transactions

  Method   Endpoint               Purpose
  -------- ---------------------- ----------------------------------
  GET      `/transactions`        List with filters and pagination
  POST     `/transactions`        Create income or expense
  GET      `/transactions/{id}`   Read transaction
  PATCH    `/transactions/{id}`   Update transaction
  DELETE   `/transactions/{id}`   Delete/archive transaction

Suggested query parameters: - `type=income|expense` - `category_id` -
`from` - `to` - `page` - `page_size` - `sort=occurred_at_desc`

### 11.4 Categories

  Method   Endpoint             Purpose
  -------- -------------------- ------------------------
  GET      `/categories`        List categories
  POST     `/categories`        Create custom category
  PATCH    `/categories/{id}`   Update category
  DELETE   `/categories/{id}`   Archive category

### 11.5 Dashboard and Reports

  Method   Endpoint                          Purpose
  -------- --------------------------------- -----------------------------
  GET      `/dashboard`                      Current financial overview
  GET      `/reports/summary`                Period summary
  GET      `/reports/expenses-by-category`   Category breakdown
  GET      `/reports/trends`                 Daily/weekly/monthly trends

### 11.6 Example Dashboard Response

``` json
{
  "period": {
    "start_date": "2026-11-25",
    "end_date": "2026-12-24",
    "next_payday": "2026-12-25",
    "remaining_days": 15
  },
  "income": {
    "planned": 6500000,
    "actual": 6500000
  },
  "allocations": {
    "fixed": 1050000,
    "savings": 1500000,
    "other": 250000
  },
  "budget": {
    "variable": 3700000,
    "actual_variable_spend": 1900000,
    "remaining_variable": 1800000,
    "daily_safe_limit": 120000
  },
  "today": {
    "expense_total": 85000,
    "status": "safe"
  },
  "currency": "IDR"
}
```

This is an illustrative contract. The API should include metadata
describing the calculation basis and timestamp.

## 12. API and Validation Standards

-   Validate request DTOs before invoking domain services.
-   Use consistent error response structure.
-   Return `400` for malformed or invalid input, `401` for
    unauthenticated requests, `403` for forbidden access, `404` for
    missing resources, and `409` for conflicts/idempotency conflicts.
-   Use pagination for transaction lists.
-   Enforce user ownership in repository queries, not only in handlers.
-   Do not expose internal database errors to clients.
-   Use request IDs in logs and error responses.

Example error:

``` json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The transaction amount must be greater than zero.",
    "request_id": "req_example"
  }
}
```

## 13. Security Design

### 13.1 Authentication

Choose either: - Secure, HttpOnly, SameSite cookies for a same-site web
deployment; or - Short-lived access tokens plus rotating refresh tokens
with secure storage strategy.

Avoid storing long-lived sensitive tokens in browser local storage where
possible.

### 13.2 Authorization and Data Isolation

-   Derive `user_id` from the authenticated principal.
-   Never trust a client-supplied `user_id` for ownership.
-   Every read/update/delete query must include the authenticated user's
    scope.
-   Consider PostgreSQL Row-Level Security as defense in depth, not as a
    substitute for application authorization.
-   Test cross-user access attempts for every resource type.

### 13.3 Data Protection

-   TLS in production.
-   Strong password hashing (Argon2id or bcrypt with appropriate cost).
-   Secrets managed through environment-specific secret storage.
-   Restrict database network access.
-   Avoid logging passwords, tokens, or full sensitive transaction
    notes.
-   Define backup retention and restore procedures.

## 14. Observability and Operations

-   Structured logs with request ID, route, status, duration, and user
    identifier in a privacy-conscious form.
-   Metrics for request latency, error rate, database latency, and
    budget calculation failures.
-   Health endpoints: liveness and readiness.
-   Database migration checks during deployment.
-   Automated backups and periodic restore drills.
-   Error monitoring for frontend and backend.

## 15. Testing Strategy

### 15.1 Unit Tests

-   Payday period generation.
-   Last-day-of-month payday behavior.
-   Leap-year handling.
-   Timezone and daylight-saving boundary handling where relevant.
-   Variable budget calculation.
-   Daily safe limit and rounding.
-   Overspending status.
-   Refund and eligible-expense rules.

### 15.2 Integration Tests

-   Transaction CRUD and database persistence.
-   Category ownership.
-   Dashboard aggregates.
-   Period plan snapshot behavior.
-   Cross-user authorization.
-   Idempotent create behavior.

### 15.3 End-to-End Tests

-   Registration and onboarding.
-   Configure salary and payday.
-   Record income and expenses.
-   Review updated daily safe limit.
-   Review monthly and payday-period reports.

### 15.4 Critical Calculation Test Cases

  -----------------------------------------------------------------------
  Scenario                            Expected result
  ----------------------------------- -----------------------------------
  Variable budget Rp3,700,000; 30     Daily limit Rp123,333 (rounded
  days remain; no spending            down)

  Remaining budget Rp2,400,000; 20    Daily limit Rp120,000
  days remain                         

  Remaining budget is negative        Daily limit Rp0 and over-budget
                                      indicator

  Today is payday                     New budget period starts today

  Payday configured on day 31 in      Period boundary uses final day of
  February                            February

  Expense is edited downward          Remaining budget increases

  Expense is deleted                  Remaining budget increases

  Planned salary exists but not       Planned income changes; actual cash
  received                            does not increase
  -----------------------------------------------------------------------

## 16. Deployment Architecture

``` mermaid
flowchart LR
    Browser[Browser] --> Proxy[Reverse Proxy / TLS]
    Proxy --> Frontend[Static React Assets]
    Proxy --> API[Go API Container]
    API --> DB[(PostgreSQL)]
    API --> Logs[Structured Logs]
```

MVP deployment can use Docker Compose for local development and a single
server/container platform for production. Keep database persistence and
backups independent from application container lifecycle.

## 17. Environment Configuration

Example environment variables (names only; do not commit real secrets):

``` env
APP_ENV=development
APP_PORT=8080
APP_TIMEZONE=Asia/Jakarta
DATABASE_URL=postgres://user:password@postgres:5432/fintrack?sslmode=disable
AUTH_ACCESS_TOKEN_TTL=15m
AUTH_REFRESH_TOKEN_TTL=720h
CORS_ALLOWED_ORIGINS=http://localhost:5173
```

Use a secret manager or protected deployment environment for production
credentials.

## 18. Delivery Plan

1.  Initialize repository and Docker Compose.
2.  Create PostgreSQL schema and migrations.
3.  Implement identity and financial profile.
4.  Implement categories and transactions.
5.  Implement payday period and budget calculation domain.
6.  Implement dashboard and reports.
7.  Build frontend onboarding and dashboard.
8.  Add integration and end-to-end tests.
9.  Harden security, logging, backup, and deployment.

## 19. Architecture Decision Summary

  -----------------------------------------------------------------------
  Decision                Choice                  Reason
  ----------------------- ----------------------- -----------------------
  Architecture            Modular monolith        Low operational
                                                  complexity

  Backend                 Go                      Explicit services and
                                                  strong performance

  Database                PostgreSQL              Relational integrity
                                                  and reporting

  Query layer             SQLC                    Type-safe explicit SQL

  API                     REST                    Simple web integration

  Budget calculations     Backend domain service  Single source of truth

  Period history          Plan snapshots          Historical
                                                  explainability

  Money                   Integer IDR             Avoid floating-point
                                                  errors

  Deployment              Docker                  Reproducible
                                                  environments
  -----------------------------------------------------------------------

## 20. Open Technical Decisions

1.  Cookie-based session or access/refresh token authentication?
2.  Should opening balance and account balances be part of MVP?
3.  Should the system use a transaction ledger with account transfers
    from day one?
4.  Should fixed expenses be modeled as plan allocations, recurring
    templates, or both?
5.  Is multi-currency a committed future requirement?
