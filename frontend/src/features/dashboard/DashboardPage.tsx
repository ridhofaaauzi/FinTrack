import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import NumberFlow from '@number-flow/react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Landmark,
  PiggyBank,
  Plus,
  Receipt,
  Repeat,
  ScanLine,
  ShieldAlert,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { CategoryDonutChart } from '@/components/charts/FinanceCharts';
import { DashboardSkeleton } from '@/components/feedback/PageSkeleton';
import { PageHeader } from '@/components/layout/PageHeader';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api-client';
import { formatDisplayDate } from '@/lib/date';
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type {
  CategoryBudgetsSummary,
  DashboardResponse,
  FinancialProfile,
  PeriodWorkSummary,
  RecurringTemplate,
  SavingsOverview,
  WalletsOverview,
} from '@/types/api';

function StatusBadge({ status, inverted = false }: { status: 'safe' | 'warning' | 'exceeded'; inverted?: boolean }) {
  const { t } = useTranslation();
  if (status === 'exceeded') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
          inverted
            ? 'bg-rose-400/20 text-rose-200 ring-1 ring-rose-300/30'
            : 'bg-rose-100 text-rose-800'
        }`}
      >
        <ShieldAlert className="h-3.5 w-3.5" /> {t('dashboard.statusExceeded')}
      </span>
    );
  }
  if (status === 'warning') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
          inverted
            ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/30'
            : 'bg-amber-100 text-amber-800'
        }`}
      >
        <AlertTriangle className="h-3.5 w-3.5" /> {t('dashboard.statusWarning')}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
        inverted
          ? 'bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-300/30'
          : 'bg-emerald-100 text-emerald-800'
      }`}
    >
      <CheckCircle2 className="h-3.5 w-3.5" /> {t('dashboard.statusSafe')}
    </span>
  );
}

export function DashboardPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { data, isPending, isFetching, error, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiRequest<DashboardResponse>('/dashboard'),
    retry: false,
  });

  const activePeriodId = data?.period.id;
  const { data: catBudgets } = useQuery({
    queryKey: queryKeys.categoryBudgets(activePeriodId ?? ''),
    queryFn: () =>
      apiRequest<CategoryBudgetsSummary>(`/budget-periods/${activePeriodId}/category-budgets`),
    enabled: Boolean(activePeriodId),
  });

  const { data: savingsOverview } = useQuery({
    queryKey: queryKeys.savingsGoals(false),
    queryFn: () => apiRequest<SavingsOverview>('/savings-goals'),
    enabled: Boolean(data),
  });

  const { data: walletsOverview } = useQuery({
    queryKey: queryKeys.wallets(false),
    queryFn: () => apiRequest<WalletsOverview>('/wallets'),
    enabled: Boolean(data),
  });

  const { data: recurringData } = useQuery({
    queryKey: queryKeys.recurringTemplates,
    queryFn: () => apiRequest<{ templates: RecurringTemplate[] }>('/recurring-templates'),
    enabled: Boolean(data),
  });

  const { data: profileData } = useQuery({
    queryKey: queryKeys.financialProfile,
    queryFn: () => apiRequest<{ financial_profile: FinancialProfile }>('/financial-profile'),
    staleTime: 60_000,
    retry: false,
  });

  const { data: workSummary } = useQuery({
    queryKey: queryKeys.workLogsSummary(activePeriodId),
    queryFn: () =>
      apiRequest<PeriodWorkSummary>(
        activePeriodId ? `/work-logs/summary?period_id=${activePeriodId}` : '/work-logs/summary',
      ),
    enabled: Boolean(activePeriodId),
    retry: false,
  });

  if (isPending || (isFetching && !data)) {
    return <DashboardSkeleton />;
  }

  if (error || !data) {
    const isPaydayMissing =
      error instanceof ApiError &&
      error.status === 400 &&
      error.message.toLowerCase().includes('payday');

    if (isPaydayMissing || !error) {
      return (
        <div className="mx-auto max-w-xl rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <Wallet className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-slate-900">Mulai Setup FinTrack Anda</h2>
          <p className="mt-2 text-sm text-slate-600">
            Atur tanggal gajian dan saldo awal terlebih dahulu agar dashboard dapat menghitung sisa budget dan limit aman harian Anda.
          </p>
          <Link
            to="/onboarding"
            className="mt-6 inline-flex rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Atur Profil & Jadwal Gajian
          </Link>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
        <h2 className="text-lg font-semibold text-rose-900">Gagal Memuat Dashboard</h2>
        <p className="mt-1 text-sm text-rose-800">{error.message}</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-4 inline-flex rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
        >
          Coba Lagi
        </button>
      </div>
    );
  }

  // Derived visual progress metrics for Hero, Payday Cycle, and Budget cards
  const startMs = Date.parse(`${data.period.start_date}T00:00:00Z`);
  const endMs = Date.parse(`${data.period.end_date}T00:00:00Z`);
  const totalPeriodDays =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
      ? Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1)
      : Math.max(1, data.period.remaining_days);
  const elapsedDays = Math.min(totalPeriodDays, Math.max(1, totalPeriodDays - data.period.remaining_days + 1));
  const cycleProgressPct = Math.min(100, Math.max(4, Math.round((elapsedDays / totalPeriodDays) * 100)));
  const isEndOfMonthPayday = profileData?.financial_profile.payday_day === 31;
  const displayNextPayday = isEndOfMonthPayday ? data.period.end_date : data.period.next_payday;
  const nowLocal = new Date();
  const todayLocalISO = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
  const isPaydayToday = todayLocalISO === displayNextPayday;
  const displayCountdownDays = isEndOfMonthPayday
    ? Math.max(0, data.period.remaining_days - 1)
    : isPaydayToday
      ? 0
      : data.period.remaining_days;

  const todayLimitPct =
    data.budget.daily_safe_limit > 0
      ? Math.round((data.today.expense_total / data.budget.daily_safe_limit) * 100)
      : data.today.expense_total > 0
        ? 100
        : 0;
  const todayBarColor =
    data.today.status === 'exceeded'
      ? 'from-rose-400 to-rose-300'
      : data.today.status === 'warning'
        ? 'from-amber-400 to-amber-300'
        : 'from-emerald-300 to-teal-300';

  const remainingBudgetPct =
    data.budget.variable > 0
      ? Math.max(0, Math.min(100, Math.round((data.budget.remaining_variable / data.budget.variable) * 100)))
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title={`${t('dashboard.hello')}${user?.display_name ? `, ${user.display_name.split(' ')[0]}` : ''}!`}
        description={t('dashboard.paydayPeriod', {
          start: formatDisplayDate(data.period.start_date, i18n.language),
          end: formatDisplayDate(data.period.end_date, i18n.language),
        })}
        actions={
          <>
            <Link
              to="/budget"
              className="rounded-2xl border border-[#DCEBE4] bg-white px-4 py-2 text-sm font-semibold text-[#132A23] shadow-2xs transition hover:bg-[#E6F7EF]/60"
            >
              {t('dashboard.setBudgetPlan')}
            </Link>
            <Link
              to="/transactions?scan=1"
              className="inline-flex items-center gap-1.5 rounded-2xl border border-emerald-200 bg-[#E6F7EF] px-4 py-2 text-sm font-semibold text-emerald-800 shadow-2xs transition hover:bg-emerald-100"
            >
              <ScanLine className="h-4 w-4" /> {t('transactions.scanReceipt')}
            </Link>
            <Link
              to="/transactions"
              className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" /> {t('dashboard.addTransaction')}
            </Link>
          </>
        }
      />

      {/* Hero: Signature Emerald Daily Safe Limit & Payday Cycle Countdown */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#07221B] via-[#0C3B2E] to-[#065F46] p-6 text-white shadow-md shadow-emerald-950/15 lg:col-span-2">
          <div className="relative z-10 flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-200">
                {t('dashboard.dailySafeLimit')}
              </span>
              <StatusBadge status={data.today.status} inverted />
            </div>

            <div>
              <p className="text-4xl font-extrabold tracking-tight text-white tabular-nums sm:text-[42px]">
                <AnimatedIDR value={data.budget.daily_safe_limit} />
                <span className="ml-1.5 text-base font-normal text-emerald-200/80">{t('common.perDay')}</span>
              </p>

              {/* Today Spend vs Daily Limit Progress Bar */}
              <div className="mt-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100/85">
                  <span>
                    {t('dashboard.todayVariableSpend')}{' '}
                    <strong className="text-white">{formatIDR(data.today.expense_total)}</strong>
                  </span>
                  <span className="font-semibold text-emerald-200 tabular-nums">
                    {t('dashboard.todayLimitPct', { pct: todayLimitPct })}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
                  <motion.div
                    className={`h-full rounded-full bg-gradient-to-r ${todayBarColor}`}
                    initial={{ width: '0%' }}
                    animate={{ width: `${Math.min(100, todayLimitPct)}%` }}
                    transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
                <p className="text-[11px] text-emerald-100/70">
                  {data.period.remaining_days === 1 && data.budget.remaining_variable > 0
                    ? t('dashboard.lastDaySurplusNote')
                    : t('dashboard.calculatedFrom', { days: data.period.remaining_days })}
                </p>
              </div>
            </div>

            {data.budget.is_over_budget && (
              <div className="rounded-2xl border border-rose-300/30 bg-rose-500/20 px-3.5 py-2 text-xs font-medium text-rose-100">
                {t('dashboard.overBudgetWarning', { amount: formatIDR(Math.abs(data.budget.remaining_variable)) })}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              {t('dashboard.countdownTitle')}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CalendarClock className="h-4 w-4" />
            </div>
          </div>

          <div className="my-3">
            <p className="text-4xl font-extrabold text-slate-900 tabular-nums">
              <NumberFlow value={displayCountdownDays} />{' '}
              <span className="text-lg font-medium text-slate-500">{t('common.days')}</span>
            </p>
            <p
              className={`mt-1 text-xs ${
                isPaydayToday ? 'font-semibold text-emerald-700' : 'text-slate-500'
              }`}
            >
              {isPaydayToday
                ? t('dashboard.paydayToday', {
                    date: formatDisplayDate(displayNextPayday, i18n.language),
                  })
                : t('dashboard.nextPayday', {
                    date: formatDisplayDate(displayNextPayday, i18n.language),
                  })}
            </p>

            {/* Payday Cycle Progress Timeline */}
            <div className="mt-3.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>{t('dashboard.cycleDayProgress', { elapsed: elapsedDays, total: totalPeriodDays })}</span>
                <span className="font-semibold text-emerald-700 tabular-nums">{cycleProgressPct}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <motion.div
                  className="h-full rounded-full bg-emerald-500"
                  initial={{ width: '0%' }}
                  animate={{ width: `${cycleProgressPct}%` }}
                  transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3 text-xs text-slate-600">
            {t('dashboard.savingsAllocation')} <strong className="text-slate-900">{formatIDR(data.allocations.savings)}</strong>
          </div>
        </div>
      </div>

      {/* Key Metric Cards — clearly separating Actual Cash vs Spendable Plan */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">{t('dashboard.actualCash')}</p>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
            <AnimatedIDR value={data.cash_position.available_cash} />
          </p>
          <p className="mt-1 text-[11px] text-slate-500">{t('dashboard.actualCashDesc')}</p>
        </div>

        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">{t('dashboard.remainingVariable')}</p>
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                data.budget.is_over_budget ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              <PiggyBank className="h-4 w-4" />
            </div>
          </div>
          <p className={`mt-2 text-xl font-bold tabular-nums ${data.budget.is_over_budget ? 'text-rose-600' : 'text-emerald-700'}`}>
            <AnimatedIDR value={data.budget.remaining_variable} />
          </p>
          {data.budget.variable > 0 && (
            <div className="mt-2 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${data.budget.is_over_budget ? 'bg-rose-500' : 'bg-emerald-500'}`}
                  style={{ width: `${remainingBudgetPct}%` }}
                />
              </div>
              <span className="text-[10px] font-semibold text-slate-500 tabular-nums">
                {t('dashboard.budgetRemainingPct', { pct: remainingBudgetPct })}
              </span>
            </div>
          )}
          <p className="mt-1 text-[11px] text-slate-500">{t('dashboard.remainingVariableDesc', { amount: formatIDR(data.budget.variable) })}</p>
        </div>

        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">{t('dashboard.actualIncome')}</p>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
            <AnimatedIDR value={data.income.actual} />
          </p>
          <p className="mt-1 text-[11px] text-slate-500">{t('dashboard.plannedIncomeDesc', { amount: formatIDR(data.income.planned) })}</p>
        </div>

        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">{t('dashboard.variableUsed')}</p>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <Receipt className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
            <AnimatedIDR value={data.budget.actual_variable_spend} />
          </p>
          <p className="mt-1 text-[11px] text-slate-500">{t('dashboard.fixedAllocationDesc', { amount: formatIDR(data.allocations.fixed) })}</p>
        </div>
      </div>

      {/* Daily Wage & Overtime Quick Card (opt-in for pay_scheme === 'daily') */}
      {workSummary && workSummary.pay_scheme === 'daily' && (
        <Link
          to="/work-logs"
          className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-emerald-200 bg-gradient-to-r from-[#E6F7EF]/80 to-white p-5 shadow-xs transition hover:border-emerald-300"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <Briefcase className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-emerald-800">
                {t('dashboard.dailyWageCard', { worked: workSummary.totals.worked_days, target: workSummary.target_work_days })}
              </p>
              <p className="mt-0.5 text-lg font-extrabold text-[#132A23]">
                <AnimatedIDR value={workSummary.totals.accrued_total_pay} />
                <span className="ml-2 text-xs font-medium text-[#5B736B]">
                  ({t('dashboard.projected', { amount: formatIDR(workSummary.totals.projected_total_pay) })})
                </span>
              </p>
            </div>
          </div>
          <span className="rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
            {t('dashboard.logAttendance')}
          </span>
        </Link>
      )}

      {/* Savings & Recurring Quick Summary */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Link
          to="/savings"
          className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-emerald-300"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">{t('dashboard.totalSavings')}</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900">
                {formatIDR(savingsOverview?.total_collected ?? 0)}
              </p>
              <p className="text-[11px] text-slate-500">
                {savingsOverview && savingsOverview.goals.length > 0
                  ? t('dashboard.savingsActiveMeta', {
                      count: savingsOverview.goals.length,
                      target: formatIDR(savingsOverview.total_target),
                    })
                  : t('dashboard.savingsEmptyMeta')}
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-emerald-700">{t('common.open')} →</span>
        </Link>

        {(() => {
          const templates = recurringData?.templates ?? [];
          const activeTemplates = templates.filter((tpl) => tpl.is_active);
          const todayStr = new Date().toISOString().slice(0, 10);
          const dueCount = activeTemplates.filter((tpl) => tpl.next_run_date <= todayStr).length;
          return (
            <Link
              to="/recurring"
              className={`flex items-center justify-between rounded-2xl border p-5 shadow-xs transition ${
                dueCount > 0
                  ? 'border-amber-300 bg-amber-50/40 hover:border-amber-400'
                  : 'border-slate-200 bg-white hover:border-emerald-300'
              }`}
            >
              <div className="flex items-center gap-3.5">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    dueCount > 0 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  <Repeat className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">{t('dashboard.recurringTitle')}</p>
                  <p className="mt-0.5 text-lg font-bold text-slate-900">
                    {dueCount > 0
                      ? t('dashboard.recurringDue', { count: dueCount })
                      : t('dashboard.recurringActive', { count: activeTemplates.length })}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {t('dashboard.recurringEmpty')}
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-700">{t('common.manage')} →</span>
            </Link>
          );
        })()}
      </div>

      {/* Category Budgets Alert Widget (shown when user has configured category limits) */}
      {catBudgets && catBudgets.items.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{t('dashboard.categoryBudgetsTitle')}</h2>
              <p className="text-xs text-slate-500">
                {formatIDR(catBudgets.total_category_limit)} ({t('charts.categoriesCount', { count: catBudgets.items.length })})
              </p>
            </div>
            <Link to="/budget" className="text-xs font-semibold text-emerald-700 hover:underline">
              {t('common.manage')} →
            </Link>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[...catBudgets.items]
              .sort((a, b) => b.utilization_percent - a.utilization_percent)
              .slice(0, 6)
              .map((item) => {
                const barColor =
                  item.status === 'exceeded'
                    ? 'bg-rose-500'
                    : item.status === 'warning'
                      ? 'bg-amber-500'
                      : 'bg-emerald-600';
                const textColor =
                  item.status === 'exceeded'
                    ? 'text-rose-700'
                    : item.status === 'warning'
                      ? 'text-amber-700'
                      : 'text-emerald-700';
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-900">
                        {item.category_name}
                      </span>
                      <span className={`text-xs font-bold ${textColor}`}>
                        {item.utilization_percent}%
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200/70">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{ width: `${Math.min(100, item.utilization_percent)}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      {formatIDR(item.actual_spend)} / {formatIDR(item.limit_amount)}
                    </p>
                  </div>
                );
              })}
          </div>
        </section>
      )}

      {/* Multi-Wallet Quick Strip */}
      {walletsOverview && walletsOverview.wallets.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900">{t('wallets.dashboardTitle')}</h2>
            </div>
            <Link to="/wallets" className="text-xs font-semibold text-emerald-700 hover:underline">
              {t('wallets.manageWallets')}
            </Link>
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {walletsOverview.wallets.slice(0, 4).map((w) => {
              const dotHex =
                /^#[0-9a-fA-F]{6}$/.test(w.color)
                  ? w.color
                  : ({
                      emerald: '#10b981',
                      sky: '#0ea5e9',
                      violet: '#8b5cf6',
                      amber: '#f59e0b',
                      rose: '#f43f5e',
                      slate: '#64748b',
                    }[w.color] ?? '#10b981');
              return (
                <Link
                  key={w.id}
                  to="/wallets"
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#DCEBE4]/80 bg-[#F5FBF8]/70 px-3.5 py-2.5 transition hover:border-emerald-300"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: dotHex }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#132A23]">{w.name}</p>
                      <p className="text-[10px] font-medium text-[#5B736B]">
                        {t(`wallets.types.${w.wallet_type}`, { defaultValue: w.wallet_type })}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-extrabold tabular-nums ${
                      w.current_balance < 0 ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    <AnimatedIDR value={w.current_balance} />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Breakdown & Recent Transactions */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">{t('dashboard.expensesByCategory')}</h2>
          <CategoryDonutChart items={data.category_breakdown} />
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">{t('dashboard.recentTransactions')}</h2>
            <Link to="/transactions" className="text-xs font-semibold text-emerald-700 hover:underline">
              {t('common.viewAll')} →
            </Link>
          </div>
          {data.recent_transactions.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">{t('dashboard.noTransactions')}</p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {data.recent_transactions.map((tx) => (
                <li key={tx.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        tx.transaction_type === 'income'
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-rose-50 text-rose-600'
                      }`}
                    >
                      {tx.transaction_type === 'income' ? (
                        <ArrowDownRight className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {tx.description || tx.category_name || t('nav.transactions')}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500">
                        <span>
                          {tx.category_name ?? t('common.noCategory')} •{' '}
                          {new Date(tx.occurred_at).toLocaleDateString(
                            i18n.language === 'en' ? 'en-US' : 'id-ID',
                          )}
                        </span>
                        {tx.payment_method && (
                          <span className="inline-flex items-center rounded-md border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            {t(`transactions.methods.${tx.payment_method}`, {
                              defaultValue: tx.payment_method,
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <span
                      className={`text-sm font-semibold ${
                        tx.transaction_type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {tx.transaction_type === 'income' ? '+' : '-'}
                      {formatIDR(tx.amount + (tx.admin_fee ?? 0))}
                    </span>
                    {(tx.admin_fee ?? 0) > 0 && (
                      <p className="text-[10px] text-slate-400">
                        {t('transactions.inclAdminFee', { fee: formatIDR(tx.admin_fee ?? 0) })}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
