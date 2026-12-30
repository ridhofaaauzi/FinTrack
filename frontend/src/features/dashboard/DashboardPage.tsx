import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Landmark,
  Plus,
  Repeat,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { CategoryDonutChart } from '@/components/charts/FinanceCharts';
import { DashboardSkeleton } from '@/components/feedback/PageSkeleton';
import { PageHeader } from '@/components/layout/PageHeader';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api-client';
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type {
  CategoryBudgetsSummary,
  DashboardResponse,
  PeriodWorkSummary,
  RecurringTemplate,
  SavingsOverview,
} from '@/types/api';

function StatusBadge({ status }: { status: 'safe' | 'warning' | 'exceeded' }) {
  const { t } = useTranslation();
  if (status === 'exceeded') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-800">
        <ShieldAlert className="h-3.5 w-3.5" /> {t('dashboard.statusExceeded')}
      </span>
    );
  }
  if (status === 'warning') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
        <AlertTriangle className="h-3.5 w-3.5" /> {t('dashboard.statusWarning')}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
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

  const { data: recurringData } = useQuery({
    queryKey: queryKeys.recurringTemplates,
    queryFn: () => apiRequest<{ templates: RecurringTemplate[] }>('/recurring-templates'),
    enabled: Boolean(data),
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title={`${t('dashboard.hello')}${user?.display_name ? `, ${user.display_name.split(' ')[0]}` : ''}!`}
        description={t('dashboard.paydayPeriod', { start: data.period.start_date, end: data.period.end_date })}
        actions={
          <>
            <Link
              to="/budget"
              className="rounded-2xl border border-[#DCEBE4] bg-white px-4 py-2 text-sm font-semibold text-[#132A23] shadow-2xs transition hover:bg-[#E6F7EF]/60"
            >
              {t('dashboard.setBudgetPlan')}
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

      {/* Hero: Daily Safe Limit & Payday Countdown */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-3xl border border-emerald-200/80 bg-white p-6 shadow-xs lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
              {t('dashboard.dailySafeLimit')}
            </span>
            <StatusBadge status={data.today.status} />
          </div>
          <p className="mt-3 text-4xl font-extrabold tracking-tight text-slate-900">
            <AnimatedIDR value={data.budget.daily_safe_limit} />
            <span className="ml-1.5 text-base font-normal text-slate-500">{t('common.perDay')}</span>
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {t('dashboard.todayVariableSpend')} <strong className="text-slate-800">{formatIDR(data.today.expense_total)}</strong> • {t('dashboard.calculatedFrom', { days: data.period.remaining_days })}
          </p>
          {data.budget.is_over_budget && (
            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
              {t('dashboard.overBudgetWarning', { amount: formatIDR(Math.abs(data.budget.remaining_variable)) })}
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {t('dashboard.countdownTitle')}
            </span>
            <CalendarClock className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="my-3">
            <p className="text-4xl font-extrabold text-slate-900">
              {data.period.remaining_days} <span className="text-lg font-medium text-slate-500">{t('common.days')}</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">{t('dashboard.nextPayday', { date: data.period.next_payday })}</p>
          </div>
          <div className="border-t border-slate-100 pt-3 text-xs text-slate-600">
            {t('dashboard.savingsAllocation')} <strong className="text-slate-900">{formatIDR(data.allocations.savings)}</strong>
          </div>
        </div>
      </div>

      {/* Key Metric Cards — clearly separating Actual Cash vs Spendable Plan */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">{t('dashboard.actualCash')}</p>
          <p className="mt-1.5 text-xl font-bold text-slate-900">
            <AnimatedIDR value={data.cash_position.available_cash} />
          </p>
          <p className="mt-1 text-[11px] text-slate-500">{t('dashboard.actualCashDesc')}</p>
        </div>

        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">{t('dashboard.remainingVariable')}</p>
          <p className={`mt-1.5 text-xl font-bold ${data.budget.is_over_budget ? 'text-rose-600' : 'text-emerald-700'}`}>
            <AnimatedIDR value={data.budget.remaining_variable} />
          </p>
          <p className="mt-1 text-[11px] text-slate-500">{t('dashboard.remainingVariableDesc', { amount: formatIDR(data.budget.variable) })}</p>
        </div>

        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">{t('dashboard.actualIncome')}</p>
          <p className="mt-1.5 text-xl font-bold text-slate-900">
            <AnimatedIDR value={data.income.actual} />
          </p>
          <p className="mt-1 text-[11px] text-slate-500">{t('dashboard.plannedIncomeDesc', { amount: formatIDR(data.income.planned) })}</p>
        </div>

        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">{t('dashboard.variableUsed')}</p>
          <p className="mt-1.5 text-xl font-bold text-slate-900">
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
                <li key={tx.id} className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-xl ${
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
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        {tx.description || tx.category_name || t('nav.transactions')}
                      </p>
                      <p className="text-xs text-slate-500">
                        {tx.category_name ?? t('common.noCategory')} • {new Date(tx.occurred_at).toLocaleDateString(i18n.language === 'en' ? 'en-US' : 'id-ID')}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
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
