export interface User {
  id: string;
  email: string;
  display_name: string;
  email_verified_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthResponse {
  user: User;
  access_token: string;
  expires_at: string;
}

export type PayScheme = 'monthly' | 'daily';
export type WorkDaysSchedule = 'mon_fri' | 'mon_sat' | 'manual';

export interface FinancialProfile {
  id: string;
  user_id: string;
  currency_code: string;
  timezone: string;
  payday_day: number | null;
  next_payday_override: string | null;
  opening_balance: number;
  pay_scheme: PayScheme;
  daily_rate: number;
  overtime_hourly_rate: number;
  target_work_days: number;
  work_days_schedule: WorkDaysSchedule;
  setup_completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type AttendanceStatus = 'full' | 'half' | 'absent' | 'holiday';

export interface WorkLog {
  id: string;
  user_id: string;
  work_date: string;
  attendance_status: AttendanceStatus;
  daily_rate_snapshot: number;
  base_pay_amount: number;
  overtime_minutes: number;
  overtime_amount: number;
  daily_total_amount: number;
  note?: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkSettlement {
  id: string;
  user_id: string;
  budget_period_id: string;
  transaction_id?: string | null;
  worked_days_tenths: number;
  worked_days: number;
  total_base_pay: number;
  total_overtime_pay: number;
  settled_amount: number;
  settled_at: string;
}

export interface WorkSummaryTotals {
  worked_days_tenths: number;
  worked_days: number;
  full_days_count: number;
  half_days_count: number;
  absent_days_count: number;
  holiday_days_count?: number;
  total_overtime_minutes: number;
  accrued_base_pay: number;
  accrued_overtime_pay: number;
  accrued_total_pay: number;
  projected_total_pay: number;
}

export interface PeriodWorkSummary {
  period_id: string;
  period_start: string;
  period_end: string;
  pay_scheme: PayScheme;
  daily_rate: number;
  overtime_hourly_rate: number;
  target_work_days: number;
  work_days_schedule?: WorkDaysSchedule;
  currency: string;
  totals: WorkSummaryTotals;
  settlement: WorkSettlement | null;
  logs: WorkLog[];
}

export type CategoryType = 'income' | 'expense';
export type TransactionType = 'income' | 'expense' | 'transfer' | 'adjustment';
export type WalletType = 'bank' | 'ewallet' | 'cash' | 'other';
export type WalletColor = string;

export interface WalletItem {
  id: string;
  user_id: string;
  name: string;
  wallet_type: WalletType;
  opening_balance: number;
  current_balance: number;
  color: WalletColor;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface WalletsOverview {
  wallets: WalletItem[];
  total_balance: number;
  active_count: number;
}

export interface Category {
  id: string;
  name: string;
  category_type: CategoryType;
  is_default: boolean;
  is_archived: boolean;
}

export type PaymentMethod = 'cash' | 'debit' | 'credit' | 'transfer' | 'e-wallet' | 'qris' | 'other';

export interface Transaction {
  id: string;
  budget_period_id?: string | null;
  category_id?: string | null;
  category_name?: string | null;
  wallet_id?: string | null;
  wallet_name?: string | null;
  destination_wallet_id?: string | null;
  destination_wallet_name?: string | null;
  transaction_type: TransactionType;
  adjustment_direction?: 'in' | 'out' | null;
  amount: number;
  admin_fee?: number;
  description?: string | null;
  occurred_at: string;
  payment_method?: PaymentMethod | null;
  counts_toward_variable_budget: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface TransactionListResult {
  items: Transaction[];
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface ScannedReceipt {
  transaction_type: CategoryType;
  amount: number;
  admin_fee: number;
  occurred_date?: string;
  payment_method?: PaymentMethod;
  description: string;
  category_id?: string | null;
  category_name?: string | null;
  suggested_category_name?: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface BudgetPeriod {
  id: string;
  user_id: string;
  start_date: string;
  end_date: string;
  next_payday: string;
  status: 'upcoming' | 'active' | 'closed';
  created_at: string;
}

export type AllocationType = 'fixed' | 'savings' | 'other';

export interface BudgetAllocation {
  id: string;
  budget_plan_id: string;
  allocation_type: AllocationType;
  name: string;
  amount: number;
  is_active: boolean;
}

export interface BudgetPlan {
  id: string;
  budget_period_id: string;
  planned_income: number;
  fixed_allocations_total: number;
  savings_allocation: number;
  other_allocations_total: number;
  variable_budget: number;
  allocations_exceed_income: boolean;
  calculation_basis: 'planned_income' | 'actual_funds';
  confirmed_at?: string | null;
  allocations: BudgetAllocation[];
}

export interface CalculationMetrics {
  remaining_days: number;
  actual_income: number;
  total_expenses: number;
  actual_variable_spend: number;
  remaining_variable_budget: number;
  daily_safe_limit: number;
  is_over_budget: boolean;
  today_expense_total: number;
  today_spending_status: 'safe' | 'warning' | 'exceeded';
  warning_threshold_percent: number;
}

export interface PeriodDetail {
  period: BudgetPeriod;
  plan: BudgetPlan | null;
  metrics: CalculationMetrics;
  currency: string;
  timezone: string;
}

export interface CategoryBreakdownItem {
  category_id?: string | null;
  category_name: string;
  total_amount: number;
  transaction_count: number;
}

export interface DashboardResponse {
  period: {
    id: string;
    start_date: string;
    end_date: string;
    next_payday: string;
    remaining_days: number;
    status: string;
  };
  cash_position: {
    opening_balance: number;
    cumulative_income: number;
    cumulative_expenses: number;
    available_cash: number;
  };
  income: {
    planned: number;
    actual: number;
  };
  allocations: {
    fixed: number;
    savings: number;
    other: number;
    exceeds_income: boolean;
  };
  budget: {
    variable: number;
    actual_variable_spend: number;
    remaining_variable: number;
    daily_safe_limit: number;
    is_over_budget: boolean;
    calculation_basis: string;
  };
  today: {
    expense_total: number;
    status: 'safe' | 'warning' | 'exceeded';
    warning_threshold_percent: number;
  };
  category_breakdown: CategoryBreakdownItem[];
  recent_transactions: Array<{
    id: string;
    category_id?: string | null;
    category_name?: string | null;
    transaction_type: CategoryType;
    amount: number;
    admin_fee?: number;
    description?: string | null;
    payment_method?: PaymentMethod | null;
    occurred_at: string;
  }>;
  currency: string;
  metadata: {
    currency: string;
    timezone: string;
    calculated_at: string;
  };
}

export interface SummaryReport {
  report_mode: 'payday_period' | 'calendar_month' | 'custom';
  start_date: string;
  end_date: string;
  total_income: number;
  total_expenses: number;
  variable_expenses: number;
  net_cash_flow: number;
  transaction_count: number;
  income_by_source: CategoryBreakdownItem[];
  currency: string;
  timezone: string;
}

export interface CategoryReport {
  report_mode: string;
  start_date: string;
  end_date: string;
  total: number;
  categories: CategoryBreakdownItem[];
  currency: string;
  timezone: string;
}

export interface TrendsReport {
  granularity: 'daily' | 'weekly' | 'monthly';
  start_date: string;
  end_date: string;
  points: Array<{
    date: string;
    total_income: number;
    total_expenses: number;
    net_cash_flow: number;
  }>;
  currency: string;
  timezone: string;
}

export interface MetricDelta {
  current: number;
  previous: number;
  diff: number;
  change_percent: number | null;
}

export interface CategoryComparisonItem {
  category_id?: string | null;
  category_name: string;
  current: number;
  previous: number;
  diff: number;
  change_percent: number | null;
}

export interface PeriodComparison {
  previous_start_date: string;
  previous_end_date: string;
  has_previous_data: boolean;
  income: MetricDelta;
  expenses: MetricDelta;
  variable_expenses: MetricDelta;
  net_cash_flow: MetricDelta;
  categories: CategoryComparisonItem[];
}

export interface ReportsOverview {
  summary: SummaryReport;
  expenses_by_category: CategoryReport;
  trends: TrendsReport;
  comparison?: PeriodComparison;
}

export type SavingsInstrument = 'cash' | 'bank' | 'reksadana' | 'emas' | 'deposito' | 'other';
export type SavingsGoalStatus = 'active' | 'completed' | 'archived';
export type SavingsContributionType = 'deposit' | 'withdrawal';

export interface SavingsGoal {
  id: string;
  name: string;
  instrument_type: SavingsInstrument;
  platform_name?: string | null;
  target_amount: number;
  collected_amount: number;
  progress_percent: number;
  current_estimated_value?: number | null;
  target_date?: string | null;
  status: SavingsGoalStatus;
  created_at: string;
  updated_at: string;
}

export interface SavingsContribution {
  id: string;
  savings_goal_id: string;
  contribution_type: SavingsContributionType;
  amount: number;
  contribution_date: string;
  note?: string | null;
  created_at: string;
}

export interface InstrumentSummary {
  instrument_type: SavingsInstrument;
  goal_count: number;
  collected_amount: number;
  target_amount: number;
}

export interface SavingsOverview {
  goals: SavingsGoal[];
  summary_by_instrument: InstrumentSummary[];
  total_collected: number;
  total_target: number;
  currency: string;
}

export interface SavingsGoalDetail {
  goal: SavingsGoal;
  contributions: SavingsContribution[];
}

export interface CategoryBudgetItem {
  id: string;
  budget_period_id: string;
  category_id: string;
  category_name: string;
  limit_amount: number;
  warning_threshold_percent: number;
  actual_spend: number;
  remaining_amount: number;
  utilization_percent: number;
  status: 'safe' | 'warning' | 'exceeded';
  created_at: string;
  updated_at: string;
}

export interface CategoryBudgetsSummary {
  budget_period_id: string;
  variable_budget: number;
  total_category_limit: number;
  exceeds_variable_budget: boolean;
  items: CategoryBudgetItem[];
  currency: string;
}

export type RecurringFrequency = 'monthly' | 'weekly' | 'biweekly';

export interface RecurringTemplate {
  id: string;
  category_id?: string | null;
  category_name?: string | null;
  transaction_type: CategoryType;
  amount: number;
  description: string;
  payment_method?: PaymentMethod | null;
  counts_toward_variable_budget: boolean;
  frequency: RecurringFrequency;
  day_of_month?: number | null;
  next_run_date: string;
  is_active: boolean;
  last_generated_date?: string | null;
  generated_count: number;
  created_at: string;
  updated_at: string;
}

export interface RecurringGeneratedResult {
  template: RecurringTemplate;
  transaction_id?: string | null;
  scheduled_date: string;
  already_exists: boolean;
}

export interface ProcessDueResult {
  processed_count: number;
  results: RecurringGeneratedResult[];
}

export interface NotificationItem {
  id: string;
  notification_type:
    | 'daily_limit_warning'
    | 'daily_limit_exceeded'
    | 'category_budget_warning'
    | 'category_budget_exceeded'
    | 'recurring_due_soon'
    | 'savings_goal_completed'
    | 'system';
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationListResponse {
  notifications: NotificationItem[];
  unread_count: number;
}

export interface BatchImportResponse {
  imported_count: number;
  skipped_count: number;
}

export interface TransactionAuditSnapshot {
  transaction_type?: string;
  amount?: number;
  category_name?: string | null;
  description?: string | null;
  payment_method?: string | null;
  occurred_at?: string;
}

export interface TransactionAuditLog {
  id: string;
  transaction_id: string;
  action: 'update' | 'delete';
  before_json: TransactionAuditSnapshot;
  after_json?: TransactionAuditSnapshot | null;
  created_at: string;
}
