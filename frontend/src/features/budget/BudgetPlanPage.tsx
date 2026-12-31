import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AlertTriangle, Briefcase, CheckCircle2, Plus, Repeat, Trash2 } from 'lucide-react';
import { BudgetSkeleton } from '@/components/feedback/PageSkeleton';
import { PageHeader } from '@/components/layout/PageHeader';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { apiRequest, ApiError } from '@/lib/api-client';
import { formatDisplayDate } from '@/lib/date';
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type { AllocationType, DashboardResponse, FinancialProfile, PeriodDetail, PeriodWorkSummary, RecurringTemplate } from '@/types/api';
import { CategoryBudgetsSection } from './CategoryBudgetsSection';

interface AllocationRow {
  allocation_type: AllocationType;
  name: string;
  amount: string;
}

export function BudgetPlanPage() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();

  const { data, isPending, isFetching, error, refetch } = useQuery({
    queryKey: ['budget-current'],
    queryFn: () => apiRequest<PeriodDetail>('/budget-periods/current'),
    retry: false,
  });

  const { data: profileData } = useQuery({
    queryKey: queryKeys.financialProfile,
    queryFn: () => apiRequest<{ financial_profile: FinancialProfile }>('/financial-profile'),
    staleTime: 60_000,
    retry: false,
  });

  const { data: recurringData } = useQuery({
    queryKey: queryKeys.recurringTemplates,
    queryFn: () => apiRequest<{ templates: RecurringTemplate[] }>('/recurring-templates'),
    staleTime: 60_000,
    retry: false,
  });

  const { data: dashboardData } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiRequest<DashboardResponse>('/dashboard'),
    staleTime: 60_000,
    retry: false,
  });
  const actualCashBalance = dashboardData?.cash_position.available_cash ?? 0;

  const { data: workSummary } = useQuery({
    queryKey: queryKeys.workLogsSummary(data?.period.id),
    queryFn: () =>
      apiRequest<PeriodWorkSummary>(
        data?.period.id ? `/work-logs/summary?period_id=${data.period.id}` : '/work-logs/summary',
      ),
    enabled: Boolean(data?.period.id),
    retry: false,
  });

  const [plannedIncome, setPlannedIncome] = useState('6500000');
  const [basis, setBasis] = useState<'planned_income' | 'actual_funds'>('planned_income');
  const [rows, setRows] = useState<AllocationRow[]>([
    { allocation_type: 'fixed', name: 'Tagihan & Sewa', amount: '1050000' },
    { allocation_type: 'savings', name: 'Tabungan Bulanan', amount: '1500000' },
  ]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (data?.plan) {
      setPlannedIncome(String(data.plan.planned_income));
      setBasis(data.plan.calculation_basis);
      setRows(
        data.plan.allocations.map((a) => ({
          allocation_type: a.allocation_type,
          name: a.name,
          amount: String(a.amount),
        })),
      );
    } else if (data && workSummary?.pay_scheme === 'daily') {
      const autoAmount =
        workSummary.totals.accrued_total_pay > 0
          ? workSummary.totals.accrued_total_pay
          : workSummary.totals.projected_total_pay;
      setBasis('actual_funds');
      if (autoAmount > 0) {
        setPlannedIncome(String(autoAmount));
      }
    }
  }, [data, workSummary]);

  const mutation = useMutation({
    mutationFn: () => {
      if (!data?.period.id) throw new Error('Periode aktif tidak ditemukan.');
      return apiRequest<PeriodDetail>(`/budget-periods/${data.period.id}/plan`, {
        method: 'PUT',
        body: JSON.stringify({
          planned_income: Math.max(0, Math.floor(Number(plannedIncome || '0'))),
          calculation_basis: basis,
          confirm: true,
          allocations: rows
            .filter((r) => r.name.trim() !== '')
            .map((r) => ({
              allocation_type: r.allocation_type,
              name: r.name.trim(),
              amount: Math.max(0, Math.floor(Number(r.amount || '0'))),
              is_active: true,
            })),
        }),
      });
    },
    onSuccess: () => {
      setErrorMsg(null);
      setStatusMsg('Rencana budget periode ini berhasil disimpan & dikonfirmasi.');
      void queryClient.invalidateQueries({ queryKey: ['budget-current'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      setStatusMsg(null);
      setErrorMsg(err instanceof ApiError ? err.message : 'Gagal menyimpan rencana budget.');
    },
  });

  if (isPending || (isFetching && !data)) {
    return <BudgetSkeleton />;
  }

  if (error) {
    const isPaydayMissing =
      error instanceof ApiError &&
      error.status === 400 &&
      error.message.toLowerCase().includes('payday');

    if (isPaydayMissing) {
      return (
        <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-6">
          <h2 className="text-lg font-semibold text-amber-900">Jadwal Gajian Belum Diatur</h2>
          <p className="mt-1 text-sm text-amber-800">
            Atur tanggal gajian terlebih dahulu di halaman Profil & Gajian sebelum menyusun rencana budget.
          </p>
          <Link
            to="/onboarding"
            className="mt-4 inline-flex rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700"
          >
            Atur Jadwal Gajian
          </Link>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-6">
        <h2 className="text-lg font-semibold text-rose-900">Gagal Memuat Periode Budget</h2>
        <p className="mt-1 text-sm text-rose-800">
          {error instanceof Error ? error.message : 'Terjadi kesalahan saat memuat data periode.'}
        </p>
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

  const incomeVal = Math.max(0, Math.floor(Number(plannedIncome || '0')));
  const fixedTotal = rows
    .filter((r) => r.allocation_type === 'fixed')
    .reduce((sum, r) => sum + Math.max(0, Math.floor(Number(r.amount || '0'))), 0);
  const savingsTotal = rows
    .filter((r) => r.allocation_type === 'savings')
    .reduce((sum, r) => sum + Math.max(0, Math.floor(Number(r.amount || '0'))), 0);
  const otherTotal = rows
    .filter((r) => r.allocation_type === 'other')
    .reduce((sum, r) => sum + Math.max(0, Math.floor(Number(r.amount || '0'))), 0);
  const protectedTotal = fixedTotal + savingsTotal + otherTotal;
  const exceeds = protectedTotal > incomeVal;
  const previewVariable = Math.max(0, incomeVal - protectedTotal);
  const remainingDays = data?.metrics.remaining_days ?? 1;
  const previewDaily = remainingDays > 0 ? Math.floor(previewVariable / remainingDays) : 0;

  const barDenom = Math.max(incomeVal, protectedTotal, 1);
  const fixedPct = Math.round((fixedTotal / barDenom) * 100);
  const savingsPct = Math.round((savingsTotal / barDenom) * 100);
  const otherPct = Math.round((otherTotal / barDenom) * 100);
  const variablePct = Math.max(0, 100 - fixedPct - savingsPct - otherPct);

  const toPeriodAmount = (tpl: RecurringTemplate): number => {
    if (tpl.frequency === 'weekly') return tpl.amount * 4;
    if (tpl.frequency === 'biweekly') return tpl.amount * 2;
    return tpl.amount;
  };
  const activeRecurring = (recurringData?.templates ?? []).filter((tpl) => tpl.is_active);
  const activeRecurringExpenses = activeRecurring.filter((tpl) => tpl.transaction_type === 'expense');
  const activeRecurringIncomes = activeRecurring.filter((tpl) => tpl.transaction_type === 'income');
  const recurringExpensesTotal = activeRecurringExpenses.reduce((sum, tpl) => sum + toPeriodAmount(tpl), 0);
  const recurringIncomesTotal = activeRecurringIncomes.reduce((sum, tpl) => sum + toPeriodAmount(tpl), 0);

  const handlePullRecurringExpenses = () => {
    if (activeRecurringExpenses.length === 0) return;
    setRows((prev) => {
      const cleaned = prev.filter((r) => r.name.trim() !== '' || Number(r.amount || '0') > 0);
      const next = [...cleaned];
      for (const tpl of activeRecurringExpenses) {
        const label = tpl.description.trim() || tpl.category_name || t('budget.allocationFixed');
        const periodAmt = String(toPeriodAmount(tpl));
        const existingIdx = next.findIndex(
          (r) => r.allocation_type === 'fixed' && r.name.trim().toLowerCase() === label.toLowerCase(),
        );
        if (existingIdx >= 0) {
          next[existingIdx] = { ...next[existingIdx], amount: periodAmt };
        } else {
          next.push({ allocation_type: 'fixed', name: label, amount: periodAmt });
        }
      }
      return next;
    });
    setStatusMsg(t('budget.pulledFixedToast', { count: activeRecurringExpenses.length }));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('pages.budgetTitle')}
        description={
          data
            ? t('pages.budgetDesc', {
                start: formatDisplayDate(data.period.start_date, i18n.language),
                end: formatDisplayDate(data.period.end_date, i18n.language),
                days: data.metrics.remaining_days,
                next: formatDisplayDate(
                  profileData?.financial_profile.payday_day === 31
                    ? data.period.end_date
                    : data.period.next_payday,
                  i18n.language,
                ),
              })
            : undefined
        }
      />

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
        className="space-y-6 rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 shadow-xs"
      >
        {workSummary && workSummary.pay_scheme === 'daily' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8] px-4 py-3">
            <div className="flex items-start gap-2.5">
              <Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div className="text-xs text-[#132A23]">
                <p className="font-bold">
                  {t('budget.dailyModeTitle', {
                    worked: workSummary.totals.worked_days,
                    target: workSummary.target_work_days,
                  })}
                </p>
                <p className="mt-0.5 text-[#5B736B]">
                  {t('budget.accrued')} <strong>{formatIDR(workSummary.totals.accrued_total_pay)}</strong> · {t('budget.projectedFull')}{' '}
                  <strong>{formatIDR(workSummary.totals.projected_total_pay)}</strong>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPlannedIncome(String(workSummary.totals.accrued_total_pay))}
                className="rounded-xl border border-[#DCEBE4] bg-white px-3 py-1.5 text-xs font-semibold text-[#132A23] transition hover:bg-[#E6F7EF]"
              >
                {t('budget.useAccrued')}
              </button>
              <button
                type="button"
                onClick={() => setPlannedIncome(String(workSummary.totals.projected_total_pay))}
                className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
              >
                {t('budget.useProjected')}
              </button>
            </div>
          </div>
        )}

        {(activeRecurringExpenses.length > 0 || activeRecurringIncomes.length > 0) && (
          <div className="flex flex-col gap-3 rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8]/80 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                <Repeat className="h-4 w-4" />
              </div>
              <div className="text-xs">
                <p className="font-semibold text-[#132A23]">{t('budget.recurringSyncTitle')}</p>
                <p className="mt-0.5 text-[#5B736B]">
                  {activeRecurringExpenses.length > 0 && (
                    <span>
                      {t('budget.recurringExpenseMeta', {
                        count: activeRecurringExpenses.length,
                        total: formatIDR(recurringExpensesTotal),
                      })}
                    </span>
                  )}
                  {activeRecurringExpenses.length > 0 && activeRecurringIncomes.length > 0 && ' · '}
                  {activeRecurringIncomes.length > 0 && (
                    <span>
                      {t('budget.recurringIncomeMeta', {
                        count: activeRecurringIncomes.length,
                        total: formatIDR(recurringIncomesTotal),
                      })}
                    </span>
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeRecurringIncomes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPlannedIncome(String(recurringIncomesTotal))}
                  className="rounded-xl border border-[#DCEBE4] bg-white px-3 py-1.5 text-xs font-semibold text-[#132A23] transition hover:bg-[#E6F7EF]"
                >
                  {t('budget.useRecurringIncome')}
                </button>
              )}
              {activeRecurringExpenses.length > 0 && (
                <button
                  type="button"
                  onClick={handlePullRecurringExpenses}
                  className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                >
                  {t('budget.pullFixedBills')}
                </button>
              )}
            </div>
          </div>
        )}

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="planned-income" className="block text-sm font-medium text-slate-700">
                {t('budget.plannedIncomeLabel')}
              </label>
              {actualCashBalance > 0 && (
                <button
                  type="button"
                  onClick={() => setPlannedIncome(String(actualCashBalance))}
                  className="text-xs font-semibold text-emerald-700 hover:underline"
                >
                  {t('budget.useActualCash', { amount: formatIDR(actualCashBalance) })}
                </button>
              )}
            </div>
            <CurrencyInput
              id="planned-income"
              value={plannedIncome}
              onValueChange={setPlannedIncome}
              placeholder="6.500.000"
              className="mt-1 w-full rounded-xl border border-slate-300 pr-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
            <p className="mt-1 text-xs text-slate-500">
              {t('budget.plannedIncomeHint')}
            </p>
          </div>

          <div>
            <label htmlFor="calc-basis" className="block text-sm font-medium text-slate-700">
              {t('budget.calcBasisLabel')}
            </label>
            <select
              id="calc-basis"
              value={basis}
              onChange={(e) => {
                const nextBasis = e.target.value as 'planned_income' | 'actual_funds';
                setBasis(nextBasis);
                if (workSummary?.pay_scheme === 'daily') {
                  if (nextBasis === 'actual_funds' && workSummary.totals.accrued_total_pay > 0) {
                    setPlannedIncome(String(workSummary.totals.accrued_total_pay));
                  } else if (nextBasis === 'planned_income' && workSummary.totals.projected_total_pay > 0) {
                    setPlannedIncome(String(workSummary.totals.projected_total_pay));
                  }
                }
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="planned_income">{t('budget.basisPlanned')}</option>
              <option value="actual_funds">{t('budget.basisActual')}</option>
            </select>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">{t('budget.allocationsTitle')}</h2>
            <button
              type="button"
              onClick={() => setRows([...rows, { allocation_type: 'fixed', name: '', amount: '0' }])}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" /> {t('budget.addAllocation')}
            </button>
          </div>

          <div className="mt-3 space-y-2.5">
            {rows.map((row, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2 rounded-2xl border border-slate-100 bg-slate-50/60 p-2.5 sm:border-0 sm:bg-transparent sm:p-0"
              >
                <select
                  aria-label="Allocation type"
                  value={row.allocation_type}
                  onChange={(e) => {
                    const next = [...rows];
                    next[idx] = { ...row, allocation_type: e.target.value as AllocationType };
                    setRows(next);
                  }}
                  className="col-span-5 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs sm:col-span-3"
                >
                  <option value="fixed">{t('budget.allocationFixed')}</option>
                  <option value="savings">{t('budget.allocationSavings')}</option>
                  <option value="other">{t('common.optional')}</option>
                </select>
                <input
                  aria-label="Allocation name"
                  type="text"
                  placeholder={t('budget.allocationNamePlaceholder')}
                  value={row.name}
                  onChange={(e) => {
                    const next = [...rows];
                    next[idx] = { ...row, name: e.target.value };
                    setRows(next);
                  }}
                  className="col-span-7 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-5"
                />
                <div className="col-span-10 sm:col-span-3">
                  <CurrencyInput
                    aria-label="Allocation amount"
                    value={row.amount}
                    onValueChange={(val) => {
                      const next = [...rows];
                      next[idx] = { ...row, amount: val };
                      setRows(next);
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white pr-2.5 py-2 text-xs"
                  />
                </div>
                <button
                  type="button"
                  aria-label={t('common.delete')}
                  onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                  className="col-span-2 flex items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 sm:col-span-1"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Live Preview Summary */}
        <div className={`rounded-2xl border p-4 sm:p-5 ${exceeds ? 'border-rose-200 bg-rose-50' : 'border-emerald-200 bg-emerald-50/70'}`}>
          {exceeds && (
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-rose-700">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {t('budget.totalProtected')} ({formatIDR(protectedTotal)}) &gt; {formatIDR(incomeVal)}
            </div>
          )}

          {/* Stacked Allocation Bar */}
          {incomeVal > 0 && (
            <div className="mb-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                <span>{t('budget.allocationBreakdown')}</span>
                <span className="font-semibold text-[#132A23]">
                  {Math.min(100, Math.round((protectedTotal / incomeVal) * 100))}% / {variablePct}%
                </span>
              </div>
              <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-white/80 ring-1 ring-slate-200/70">
                {fixedPct > 0 && (
                  <div
                    className="h-full bg-amber-500 transition-all duration-500"
                    style={{ width: `${fixedPct}%` }}
                  />
                )}
                {savingsPct > 0 && (
                  <div
                    className="h-full bg-sky-500 transition-all duration-500"
                    style={{ width: `${savingsPct}%` }}
                  />
                )}
                {otherPct > 0 && (
                  <div
                    className="h-full bg-violet-500 transition-all duration-500"
                    style={{ width: `${otherPct}%` }}
                  />
                )}
                {variablePct > 0 && !exceeds && (
                  <div
                    className="h-full bg-emerald-500 transition-all duration-500"
                    style={{ width: `${variablePct}%` }}
                  />
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-slate-600">
                {fixedTotal > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    {t('budget.allocationFixed')} {fixedPct}%
                  </span>
                )}
                {savingsTotal > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-sky-500" />
                    {t('budget.allocationSavings')} {savingsPct}%
                  </span>
                )}
                {otherTotal > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-violet-500" />
                    {t('common.optional')} {otherPct}%
                  </span>
                )}
                {!exceeds && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    {t('budget.variableShare')} {variablePct}%
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <p className="text-xs text-slate-600">{t('budget.totalProtected')}</p>
              <p className="text-base font-bold text-[#132A23]">
                <AnimatedIDR value={protectedTotal} />
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-600">{t('budget.estimatedVariable')}</p>
              <p className="text-base font-bold text-emerald-700">
                <AnimatedIDR value={previewVariable} />
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-600">{t('budget.estimatedDaily')}</p>
              <p className="text-base font-bold text-[#132A23]">
                <AnimatedIDR value={previewDaily} /> {t('common.perDay')}
              </p>
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={mutation.isPending}
            className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {mutation.isPending ? t('common.saving') : t('budget.savePlan')}
          </button>
        </div>
      </form>

      {data?.period.id && (
        <CategoryBudgetsSection
          periodId={data.period.id}
          variableBudget={data.plan?.variable_budget ?? previewVariable}
        />
      )}
    </div>
  );
}
