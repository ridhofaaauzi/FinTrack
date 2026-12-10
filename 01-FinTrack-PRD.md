# FinTrack --- Product Requirements Document (PRD)

**Version:** 1.0\
**Status:** Draft\
**Product type:** Personal Finance Management\
**Platform:** Responsive Web Application\
**Primary currency:** Indonesian Rupiah (IDR)

------------------------------------------------------------------------

## 1. Product Overview

### 1.1 Background

People with regular income often struggle to understand where their
money goes, set a realistic daily spending limit, and ensure that their
remaining funds last until the next payday. A simple transaction log is
not sufficient: users also need a system that translates salary, fixed
obligations, savings goals, and actual spending into a practical
spending allowance.

FinTrack is a personal finance application that combines transaction
tracking with budget planning and payday-oriented cash-flow monitoring.

### 1.2 Product Vision

Help users make informed day-to-day spending decisions, maintain control
of their monthly cash flow, and reach the next payday without exhausting
the money allocated for essential needs and savings.

### 1.3 Product Goals

1.  Record income and expenses quickly and accurately.
2.  Show daily, weekly, monthly, and custom-period financial summaries.
3.  Calculate a safe spending allowance from the user's income and
    financial commitments.
4.  Recalculate the remaining daily allowance as transactions and income
    change.
5.  Monitor whether available funds are likely to last until the next
    payday.
6.  Help users set aside savings before treating the remaining money as
    spendable.
7.  Provide understandable reports and alerts.

### 1.4 Non-Goals for MVP

-   Direct bank account synchronization or open-banking integrations.
-   Automatic payment initiation.
-   Investment portfolio management.
-   Tax preparation or financial advice.
-   Multi-user household accounting.
-   AI-generated financial recommendations.
-   Receipt OCR and automatic transaction extraction.

## 2. Target Users and Personas

### 2.1 Primary Users

-   Employees receiving a regular monthly salary.
-   Freelancers or people with irregular income who want to budget by
    cash-flow period.
-   Students or individuals managing a fixed monthly allowance.

### 2.2 Core User Needs

  -----------------------------------------------------------------------
  User need                           Product response
  ----------------------------------- -----------------------------------
  Know how much was spent today       Daily transaction list and daily
                                      summary

  Understand monthly spending         Monthly overview and category
                                      breakdown

  Avoid running out of money before   Remaining-budget and payday
  payday                              monitoring

  Set a realistic daily allowance     Dynamic daily safe limit

  Save consistently                   Savings target and contribution
                                      tracking

  Identify overspending               Budget utilization indicators and
                                      alerts
  -----------------------------------------------------------------------

## 3. Product Scope

### 3.1 MVP Features

1.  Authentication and user profile.
2.  Financial profile and payday configuration.
3.  Income recording.
4.  Expense recording.
5.  Customizable transaction categories.
6.  Financial dashboard.
7.  Spending-plan calculation and dynamic daily limit.
8.  Payday countdown and runway monitoring.
9.  Monthly and custom-period reports.

### 3.2 Phase 2

-   Category budgets.
-   Savings goals and contribution history.
-   Recurring income and expenses.
-   PDF and spreadsheet export.
-   In-app notifications.
-   CSV import.

### 3.3 Phase 3

-   Multiple cash and bank accounts.
-   Receipt image capture and OCR.
-   Optional bank integrations, subject to provider availability and
    consent.
-   Forecasting and explainable financial insights.
-   Mobile application or enhanced PWA capabilities.

## 4. Functional Requirements

### 4.1 Authentication and User Profile

**Requirements** - Users can register, log in, and log out. - Users can
update their display name, email, password, locale, timezone, and
preferred currency. - Passwords must be securely hashed. - Each user can
access only their own financial data.

**Acceptance criteria** - An unauthenticated user cannot access
protected finance endpoints. - A user cannot read, update, or delete
another user's transactions by changing an identifier. - Invalid
credentials return a generic authentication error.

### 4.2 Financial Profile and Payday Settings

Users configure: - Monthly salary or expected base income. - Payday day
or next known payday date. - Budget-period start date. - Default
currency (IDR for initial release). - Monthly savings allocation or
savings target. - Fixed obligations and other planned allocations. -
Opening balance when onboarding.

**Business rules** - Payday configuration must handle months that do not
contain the configured day. For example, a payday configured for day 31
falls on the last calendar day in shorter months. - The system must
support a manually specified next payday for irregular schedules. - A
change to payday settings must not silently rewrite historical
transactions or closed periods. - The system should preserve a snapshot
of the financial plan for each budget period so historical reports
remain explainable.

### 4.3 Income Management

Users can create, view, update, and delete income transactions.

Income fields: - Amount. - Income date. - Source/category (salary,
freelance, bonus, business, other). - Description (optional). - Account
(optional in MVP; may be represented by a default cash balance). -
Whether the income is included in the active budget plan.

**Business rules** - Income amounts must be greater than zero. - Salary
expected in a plan is not actual received income. The system must
distinguish planned income from a recorded income transaction. - Only
actual income received should increase actual available cash. -
Additional income can be included in the active period's spending plan
according to the user's setting.

### 4.4 Expense Management

Users can create, view, update, and delete expenses.

Expense fields: - Amount. - Expense date and time. - Category. -
Description or note (optional). - Payment method (cash, debit, credit,
transfer, e-wallet, other). - Account (optional in MVP). - Transaction
status (recorded; deleted records should be soft-deleted or auditable).

**Business rules** - Expense amounts must be greater than zero. - An
expense above the recommended daily limit is still allowed; the system
warns but does not block the transaction. - Editing or deleting a
transaction must trigger recalculation of affected summaries and budget
values. - Timezone must be applied consistently when grouping
transactions by day.

### 4.5 Categories

Default expense categories: - Food & Beverage. - Transportation. -
Shopping. - Bills. - Entertainment. - Health. - Personal. - Family. -
Other.

Default income categories: - Salary. - Freelance. - Business. - Bonus. -
Other.

Users may create, rename, archive, and optionally assign colors or icons
to their own categories. A category already used by transactions should
be archived rather than hard-deleted.

### 4.6 Financial Dashboard

The dashboard displays: - Actual income received in the current budget
period. - Total expenses in the current budget period. - Current
available cash/balance (based on the configured balance model). -
Remaining variable budget. - Savings allocation and progress. - Today's
expenses. - Recommended daily spending limit. - Days until next
payday. - Recent transactions. - Category spending breakdown.

The dashboard must clearly distinguish: - **Account balance / cash
position:** money actually available based on recorded opening balance,
income, expenses, and transfers (when accounts are implemented). -
**Spendable budget:** amount the plan permits the user to spend after
protected allocations. - **Recommended daily limit:** a pacing
recommendation, not an amount guaranteed to exist in a bank account.

### 4.7 Smart Spending Plan and Daily Safe Limit

The system calculates a budget plan for each payday period.

#### 4.7.1 Core terms

-   `planned_income`: income expected or allocated for the period.
-   `actual_income`: income transactions actually received in the
    period.
-   `fixed_allocations`: planned fixed obligations for the period.
-   `savings_allocation`: amount reserved for savings.
-   `other_protected_allocations`: other amounts the user chooses to
    protect.
-   `variable_budget`: money planned for flexible day-to-day expenses.
-   `actual_variable_spend`: eligible expenses counted against the
    variable budget.
-   `remaining_variable_budget`: variable budget less actual variable
    spending.
-   `remaining_days`: number of calendar days from today through the
    next payday boundary, based on the configured timezone.

#### 4.7.2 Planned variable budget

For a period with a confirmed income plan:

`variable_budget = max(0, planned_income - fixed_allocations - savings_allocation - other_protected_allocations)`

The application must show a warning if protected allocations exceed
planned income. It must not silently create a negative spendable budget.

For users with irregular income, the plan may be based on a manually
entered expected income or on actual funds available. The UI must
identify which basis is being used.

#### 4.7.3 Remaining variable budget

`remaining_variable_budget = variable_budget - actual_variable_spend`

The value may become negative. A negative value indicates the user has
exceeded the planned variable budget.

#### 4.7.4 Dynamic daily safe limit

`daily_safe_limit = max(0, remaining_variable_budget) / remaining_days`

The daily safe limit is recalculated after: - An expense is created,
edited, or deleted. - An eligible income transaction is created, edited,
or deleted. - The active budget plan changes. - The date changes and the
remaining-day count decreases. - The payday period changes.

The system should use decimal-safe monetary arithmetic (integer minor
units or fixed-precision decimal), never binary floating-point
arithmetic for money.

#### 4.7.5 Payday boundary

A budget period begins on the configured payday and ends immediately
before the next payday. The payday itself belongs to the new period. For
example, if payday is the 25th, one period is from the 25th of one month
through the 24th of the next month.

The application must define and consistently apply whether the current
day is included in `remaining_days`. Recommended rule: include today and
each calendar day up to, but not including, the next payday. If today is
the payday, the new period begins today.

#### 4.7.6 Illustrative example

  Component                            Amount
  ----------------------------- -------------
  Monthly planned income          Rp6,500,000
  Fixed allocations               Rp1,050,000
  Savings allocation              Rp1,500,000
  Other protected allocations       Rp250,000
  Variable budget                 Rp3,700,000

If Rp1,300,000 has been spent and 20 days remain:

`remaining_variable_budget = Rp3,700,000 - Rp1,300,000 = Rp2,400,000`

`daily_safe_limit = Rp2,400,000 / 20 = Rp120,000`

This is an illustrative pacing calculation, not a guarantee that the
user has that amount in a particular bank account.

### 4.8 Spending Status and Alerts

Suggested status: - **Safe:** today's cumulative eligible spending is at
or below the daily safe limit. - **Warning:** spending has reached a
configurable threshold, default 80% of the daily limit. - **Exceeded:**
spending is above the daily safe limit.

The threshold must be configurable. Status is informational and must not
prevent transaction entry.

### 4.9 Category Budget (Phase 2)

Users can define monthly or period budgets per category.

The system displays: - Budget amount. - Actual spending. - Remaining
amount. - Utilization percentage.

Category budgets are subdivisions of the overall variable budget. They
must not be subtracted a second time from the overall budget
calculation.

### 4.10 Savings (MVP foundation / Phase 2 UI)

The system must distinguish: - Savings allocation: planned money
protected from day-to-day spending. - Savings contribution: money
actually moved or recorded as saved. - Savings balance: cumulative
contributions less withdrawals, if tracked.

A transfer to a savings account should not be counted as a consumption
expense. In an MVP without account management, a savings contribution
should be recorded as a separate transaction type, not as an ordinary
expense.

### 4.11 Reports

Reports include: - Daily expenses. - Weekly expenses. - Payday-period
summary. - Calendar-month summary. - Income by source. - Expenses by
category. - Savings allocation and contributions.

Filters: - Date range. - Category. - Transaction type. - Payment method.

Reports must distinguish calendar-month totals from payday-period
totals.

## 5. Key User Flows

### 5.1 First-time Setup

1.  Register and verify account as required by the deployment.
2.  Enter salary or expected income.
3.  Configure payday date or payday rule.
4.  Enter fixed allocations.
5.  Set savings allocation.
6.  Enter opening balance (optional).
7.  Review calculated variable budget.
8.  Confirm the plan.
9.  Open dashboard.

### 5.2 Record an Expense

1.  Open the dashboard or transaction page.
2.  Select Add Expense.
3.  Enter amount, date, category, and optional note.
4.  Select payment method.
5.  Save.
6.  System validates and stores the transaction.
7.  Dashboard, category totals, remaining budget, and daily limit
    refresh.

### 5.3 Review Payday Readiness

1.  Open dashboard.
2.  Review days until payday.
3.  Review remaining variable budget and daily safe limit.
4.  Review projected daily spending pace.
5.  Review warnings or budget overruns.
6.  Adjust discretionary spending or revise the plan.

## 6. Business Rules

1.  All finance records belong to one user.
2.  Monetary values must be stored using integer minor units or
    fixed-precision decimal.
3.  The default currency is IDR.
4.  Income and expense are separate transaction types.
5.  Planned income must not be confused with received income.
6.  Budget periods follow payday configuration, not necessarily calendar
    months.
7.  Historical periods should retain the plan snapshot used for their
    calculations.
8.  Expense creation, update, and deletion must recalculate affected
    budget values.
9.  Overspending is allowed but clearly surfaced.
10. Transfers between a user's own accounts are not consumption
    expenses.
11. Savings allocations and contributions must not be double-counted.
12. Calendar-month reports and payday-period reports are separate views.
13. All dates are interpreted using the user's configured timezone.
14. Archived categories remain available for historical transaction
    display.
15. A user must not access another user's financial data.

## 7. Non-Functional Requirements

### 7.1 Security

-   Hash passwords with a modern password-hashing algorithm.
-   Use secure session or token handling.
-   Enforce authorization at the service/data-access layer.
-   Validate all input on the backend.
-   Apply rate limits to authentication and sensitive endpoints.
-   Use TLS in production.
-   Keep secrets outside source control.
-   Audit sensitive changes where appropriate.

### 7.2 Performance

-   Dashboard summary should meet a target of under 2 seconds for normal
    personal datasets under expected load.
-   Transaction lists must use pagination.
-   Database indexes must support user and date-range queries.
-   Avoid N+1 queries.

### 7.3 Reliability and Data Integrity

-   Use database transactions for multi-step financial operations.
-   Use idempotency protection for retryable create operations where
    appropriate.
-   Preserve auditability of edits and deletions.
-   Back up the database and test restoration.

### 7.4 Usability and Accessibility

-   Responsive layout for desktop and mobile.
-   Quick transaction-entry flow.
-   Clear labels and explanations for financial calculations.
-   Accessible contrast, keyboard navigation, and form validation.
-   Never rely on color alone to communicate financial status.

## 8. MVP Acceptance Criteria

  -----------------------------------------------------------------------
  Area                                Acceptance criteria
  ----------------------------------- -----------------------------------
  Authentication                      User can register, log in, and log
                                      out

  Financial profile                   User can configure income and
                                      payday

  Income                              User can create, update, list, and
                                      delete income

  Expense                             User can create, update, list, and
                                      delete expenses

  Categories                          Default and user-defined categories
                                      are supported

  Dashboard                           Shows accurate period totals and
                                      recent transactions

  Daily limit                         Recalculates from remaining
                                      variable budget and remaining days

  Payday                              Correctly determines current and
                                      next payday period

  Reports                             Calendar-month and payday-period
                                      reports are distinguishable

  Authorization                       Cross-user access is denied

  Money precision                     Calculations do not use binary
                                      floating-point money values
  -----------------------------------------------------------------------

## 9. Success Metrics

-   Percentage of active users recording transactions regularly.
-   Percentage of budget periods with income and allocations configured.
-   Number of users reviewing the dashboard during a budget period.
-   Percentage of periods where variable spending stays within the
    planned budget.
-   Percentage of users meeting their savings allocation.
-   Transaction-entry completion time.
-   Error rate in budget calculations.

## 10. Risks and Mitigations

  -----------------------------------------------------------------------
  Risk                                Mitigation
  ----------------------------------- -----------------------------------
  User forgets to record cash         Make entry fast; support later
  expenses                            editing

  Incorrect payday configuration      Preview the generated period before
                                      saving

  Planned salary is not received      Clearly separate planned and actual
                                      income

  Budget appears larger than real     Label spendable plan separately
  cash                                from actual balance

  Savings counted twice               Model allocations and contributions
                                      separately

  User changes historical plan        Keep period snapshots and audit
                                      changes

  Month-end payday edge cases         Define last-day-of-month behavior
                                      and test it
  -----------------------------------------------------------------------

## 11. Open Product Decisions

These decisions should be confirmed before implementation: 1. Is the
initial release single-currency (IDR only) or multi-currency? 2. Should
the user enter an opening balance during onboarding? 3. Should fixed
expenses be manually recorded as actual transactions or generated from
recurring templates? 4. Should the payday be a fixed day of month, a
specific date, or both? 5. Should the MVP include savings contribution
tracking or only savings allocation? 6. Should the application support
multiple wallets/accounts in the MVP?

## 12. Product Principle

FinTrack is not merely a record of where money went. It is a
decision-support tool that explains how much money is allocated, how
much remains safe to spend, and whether the current spending pace is
sustainable until the next payday.
