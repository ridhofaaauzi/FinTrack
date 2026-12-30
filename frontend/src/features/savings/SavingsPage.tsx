import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { motion } from 'motion/react';
import {
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  History,
  Landmark,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { SavingsSkeleton } from '@/components/feedback/PageSkeleton';
import { PageHeader } from '@/components/layout/PageHeader';
import { useToast } from '@/components/feedback/ToastContext';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { apiRequest, ApiError } from '@/lib/api-client';
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type {
  SavingsContribution,
  SavingsContributionType,
  SavingsGoal,
  SavingsGoalDetail,
  SavingsInstrument,
  SavingsOverview,
} from '@/types/api';

const INSTRUMENT_META: Record<
  SavingsInstrument,
  { label: string; badgeClass: string; placeholder: string }
> = {
  bank: {
    label: 'Bank / RDN',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    placeholder: 'Contoh: BCA, Jago, SeaBank',
  },
  reksadana: {
    label: 'Reksadana',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    placeholder: 'Contoh: Bibit, Bareksa, Ajaib',
  },
  emas: {
    label: 'Emas',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    placeholder: 'Contoh: Pegadaian, Pluang, Emas Fisik',
  },
  deposito: {
    label: 'Deposito',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    placeholder: 'Contoh: Krom, Superbank, BCA',
  },
  cash: {
    label: 'Tunai',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    placeholder: 'Contoh: Dompet, Brankas Rumah',
  },
  other: {
    label: 'Lainnya',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    placeholder: 'Contoh: SBN, Koperasi, dll.',
  },
};

const INSTRUMENT_OPTIONS: SavingsInstrument[] = [
  'reksadana',
  'emas',
  'bank',
  'deposito',
  'cash',
  'other',
];

function todayISODate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function SavingsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [includeArchived, setIncludeArchived] = useState(false);

  // Create modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createInstrument, setCreateInstrument] = useState<SavingsInstrument>('reksadana');
  const [createPlatform, setCreatePlatform] = useState('');
  const [createTarget, setCreateTarget] = useState('');
  const [createTargetDate, setCreateTargetDate] = useState('');

  // Contribution modal state
  const [contribGoal, setContribGoal] = useState<SavingsGoal | null>(null);
  const [contribType, setContribType] = useState<SavingsContributionType>('deposit');
  const [contribAmount, setContribAmount] = useState('');
  const [contribDate, setContribDate] = useState(todayISODate());
  const [contribNote, setContribNote] = useState('');

  // Edit modal state
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [editName, setEditName] = useState('');
  const [editInstrument, setEditInstrument] = useState<SavingsInstrument>('bank');
  const [editPlatform, setEditPlatform] = useState('');
  const [editTarget, setEditTarget] = useState('');
  const [editEstimated, setEditEstimated] = useState('');
  const [editTargetDate, setEditTargetDate] = useState('');

  // History modal state
  const [historyGoalId, setHistoryGoalId] = useState<string | null>(null);

  // Confirm dialogs
  const [archivingGoal, setArchivingGoal] = useState<SavingsGoal | null>(null);
  const [deletingContrib, setDeletingContrib] = useState<{
    goalId: string;
    contrib: SavingsContribution;
  } | null>(null);

  const { data: overview, isLoading } = useQuery({
    queryKey: queryKeys.savingsGoals(includeArchived),
    queryFn: () =>
      apiRequest<SavingsOverview>(
        `/savings-goals${includeArchived ? '?include_archived=true' : ''}`,
      ),
  });

  const { data: goalDetail, isLoading: isDetailLoading } = useQuery({
    queryKey: queryKeys.savingsGoalDetail(historyGoalId ?? ''),
    queryFn: () => apiRequest<SavingsGoalDetail>(`/savings-goals/${historyGoalId}`),
    enabled: Boolean(historyGoalId),
  });

  const invalidateSavings = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.savingsRoot });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ goal: SavingsGoal }>('/savings-goals', {
        method: 'POST',
        body: JSON.stringify({
          name: createName.trim(),
          instrument_type: createInstrument,
          platform_name: createPlatform.trim() || null,
          target_amount: Math.round(Number(createTarget)),
          target_date: createTargetDate || null,
        }),
      }),
    onSuccess: () => {
      setShowCreateModal(false);
      setCreateName('');
      setCreatePlatform('');
      setCreateTarget('');
      setCreateTargetDate('');
      invalidateSavings();
      toast.success(t('feedback.savingsCreated'));
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('feedback.savingsCreateFailed'));
    },
  });

  const contribMutation = useMutation({
    mutationFn: () => {
      if (!contribGoal) throw new Error('Goal not selected');
      return apiRequest<{ contribution: SavingsContribution; goal: SavingsGoal }>(
        `/savings-goals/${contribGoal.id}/contributions`,
        {
          method: 'POST',
          body: JSON.stringify({
            contribution_type: contribType,
            amount: Math.round(Number(contribAmount)),
            contribution_date: contribDate,
            note: contribNote.trim() || null,
          }),
        },
      );
    },
    onSuccess: (res) => {
      setContribGoal(null);
      setContribAmount('');
      setContribNote('');
      invalidateSavings();
      if (res.goal.status === 'completed' && contribType === 'deposit') {
        toast.success(t('feedback.savingsGoalCompleted', { name: res.goal.name }));
      } else {
        toast.success(
          contribType === 'deposit'
            ? t('feedback.savingsDepositRecorded')
            : t('feedback.savingsWithdrawRecorded'),
        );
      }
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('feedback.savingsContribFailed'));
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { goalId: string; body: Record<string, unknown>; successMsg: string }) =>
      apiRequest<{ goal: SavingsGoal }>(`/savings-goals/${payload.goalId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload.body),
      }).then((res) => ({ res, successMsg: payload.successMsg })),
    onSuccess: ({ successMsg }) => {
      setEditingGoal(null);
      setArchivingGoal(null);
      invalidateSavings();
      toast.success(successMsg);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('feedback.savingsUpdateFailed'));
    },
  });

  const deleteContribMutation = useMutation({
    mutationFn: (payload: { goalId: string; contribId: string }) =>
      apiRequest<{ goal: SavingsGoal }>(
        `/savings-goals/${payload.goalId}/contributions/${payload.contribId}`,
        { method: 'DELETE' },
      ),
    onSuccess: () => {
      setDeletingContrib(null);
      invalidateSavings();
      toast.success(t('feedback.savingsContribDeleted'));
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('feedback.savingsContribDeleteFailed'));
    },
  });

  const openEditModal = (goal: SavingsGoal) => {
    setEditingGoal(goal);
    setEditName(goal.name);
    setEditInstrument(goal.instrument_type);
    setEditPlatform(goal.platform_name ?? '');
    setEditTarget(String(goal.target_amount));
    setEditEstimated(
      goal.current_estimated_value !== null && goal.current_estimated_value !== undefined
        ? String(goal.current_estimated_value)
        : '',
    );
    setEditTargetDate(goal.target_date ?? '');
  };

  const openContribModal = (goal: SavingsGoal, type: SavingsContributionType) => {
    setContribGoal(goal);
    setContribType(type);
    setContribAmount('');
    setContribDate(todayISODate());
    setContribNote('');
  };

  const totalCollected = overview?.total_collected ?? 0;
  const totalTarget = overview?.total_target ?? 0;
  const overallPercent =
    totalTarget > 0 ? Math.min(100, Math.floor((totalCollected * 100) / totalTarget)) : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title={t('pages.savingsTitle')}
        description={t('pages.savingsDesc')}
        actions={
          <>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#5B736B]">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              {t('savings.showArchived')}
            </label>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              {t('savings.newGoal')}
            </button>
          </>
        }
      />

      {/* Overview Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">
            {t('savings.totalCollected')}
          </p>
          <p className="mt-2 text-2xl font-bold text-emerald-700">
            <AnimatedIDR value={totalCollected} />
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {t('savings.totalCollectedDesc')}
          </p>
        </div>

        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">
            {t('savings.totalTarget')}
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            <AnimatedIDR value={totalTarget} />
          </p>
          <div className="mt-2 flex items-center gap-2">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(100, overallPercent)}%` }}
                transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                className="h-full rounded-full bg-emerald-600"
              />
            </div>
            <span className="text-xs font-semibold text-slate-700">{overallPercent}%</span>
          </div>
        </div>

        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs sm:col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">
            {t('savings.instrumentSpread')}
          </p>
          {overview && overview.summary_by_instrument.length > 0 ? (
            <div className="mt-2.5 space-y-1.5">
              {overview.summary_by_instrument.map((item) => {
                const meta = INSTRUMENT_META[item.instrument_type] ?? INSTRUMENT_META.other;
                return (
                  <div
                    key={item.instrument_type}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="flex items-center gap-1.5 font-medium text-slate-700">
                      <span
                        className={`inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                      >
                        {t(`savings.instruments.${item.instrument_type}`, { defaultValue: meta.label })}
                      </span>
                      <span className="text-slate-400">({item.goal_count})</span>
                    </span>
                    <span className="font-semibold text-slate-900">
                      <AnimatedIDR value={item.collected_amount} />
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-400">
              {t('savings.noSpread')}
            </p>
          )}
        </div>
      </div>

      {/* Goals Grid */}
      {isLoading ? (
        <SavingsSkeleton />
      ) : !overview || overview.goals.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#DCEBE4] bg-white p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <Landmark className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            {t('savings.emptyTitle')}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            {t('savings.emptyDesc')}
          </p>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            {t('savings.createFirst')}
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {overview.goals.map((goal) => {
            const meta = INSTRUMENT_META[goal.instrument_type] ?? INSTRUMENT_META.other;
            const isArchived = goal.status === 'archived';
            const isCompleted = goal.status === 'completed';
            const estimatedDiff =
              goal.current_estimated_value !== null && goal.current_estimated_value !== undefined
                ? goal.current_estimated_value - goal.collected_amount
                : null;

            return (
              <div
                key={goal.id}
                className={`flex flex-col justify-between rounded-3xl border bg-white p-5 shadow-xs transition ${
                  isArchived ? 'border-[#DCEBE4]/60 opacity-75' : 'border-[#DCEBE4]/80 hover:border-emerald-300'
                }`}
              >
                <div>
                  {/* Top badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
                      >
                        {t(`savings.instruments.${goal.instrument_type}`, { defaultValue: meta.label })}
                      </span>
                      {goal.platform_name && (
                        <span className="inline-flex items-center rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {goal.platform_name}
                        </span>
                      )}
                    </div>
                    {isCompleted && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t('savings.completed')}
                      </span>
                    )}
                    {isArchived && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                        <Archive className="h-3.5 w-3.5" />
                        {t('common.archived')}
                      </span>
                    )}
                  </div>

                  {/* Goal title & target date */}
                  <h3 className="mt-3 text-base font-bold text-[#132A23]">{goal.name}</h3>
                  {goal.target_date && (
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                      <Calendar className="h-3.5 w-3.5" />
                      {t('savings.targetDate')} {goal.target_date}
                    </p>
                  )}

                  {/* Progress numbers & bar */}
                  <div className="mt-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-lg font-bold text-[#132A23]">
                        <AnimatedIDR value={goal.collected_amount} />
                      </span>
                      <span className="text-xs font-medium text-slate-500">
                        {t('savings.ofTarget')} {formatIDR(goal.target_amount)} ({goal.progress_percent}%)
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, goal.progress_percent)}%` }}
                        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                        className={`h-full rounded-full ${
                          isCompleted ? 'bg-emerald-500' : 'bg-emerald-600'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Optional estimated market value */}
                  {goal.current_estimated_value !== null &&
                    goal.current_estimated_value !== undefined && (
                      <div className="mt-3 flex items-center justify-between rounded-xl bg-[#F5FBF8] px-3 py-2 text-xs">
                        <span className="text-[#5B736B]">{t('savings.estimatedValue')}</span>
                        <span className="font-semibold text-[#132A23]">
                          <AnimatedIDR value={goal.current_estimated_value} />
                          {estimatedDiff !== null && estimatedDiff !== 0 && (
                            <span
                              className={`ml-1.5 font-medium ${
                                estimatedDiff > 0 ? 'text-emerald-600' : 'text-rose-600'
                              }`}
                            >
                              ({estimatedDiff > 0 ? '+' : ''}
                              {formatIDR(estimatedDiff)})
                            </span>
                          )}
                        </span>
                      </div>
                    )}
                </div>

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  {!isArchived && (
                    <>
                      <button
                        type="button"
                        onClick={() => openContribModal(goal, 'deposit')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" />
                        {t('savings.depositWithdraw').split(' / ')[0]}
                      </button>
                      <button
                        type="button"
                        disabled={goal.collected_amount <= 0}
                        onClick={() => openContribModal(goal, 'withdrawal')}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ArrowDownLeft className="h-3.5 w-3.5" />
                        {t('savings.depositWithdraw').split(' / ')[1] ?? t('savings.depositWithdraw')}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setHistoryGoalId(goal.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                  >
                    <History className="h-3.5 w-3.5" />
                    {t('savings.history')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(goal)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {t('common.edit')}
                  </button>
                  {!isArchived && (
                    <button
                      type="button"
                      onClick={() => setArchivingGoal(goal)}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                      title={t('categories.archiveBtn')}
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Goal Modal */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Buat Target Tabungan Baru</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              className="mt-4 space-y-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                createMutation.mutate();
              }}
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700">Nama Target</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="Contoh: Dana Darurat, Emas 5 Gram, DP Rumah"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Instrumen</label>
                  <select
                    value={createInstrument}
                    onChange={(e) => setCreateInstrument(e.target.value as SavingsInstrument)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  >
                    {INSTRUMENT_OPTIONS.map((inst) => (
                      <option key={inst} value={inst}>
                        {INSTRUMENT_META[inst].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Platform / Tempat <span className="font-normal text-slate-400">(opsional)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={createPlatform}
                    onChange={(e) => setCreatePlatform(e.target.value)}
                    placeholder={INSTRUMENT_META[createInstrument].placeholder}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Target Nominal (IDR)
                </label>
                <CurrencyInput
                  required
                  value={createTarget}
                  onValueChange={setCreateTarget}
                  placeholder="10.000.000"
                  className="mt-1 w-full rounded-xl border border-slate-300 pr-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Target Tanggal <span className="font-normal text-slate-400">(opsional)</span>
                </label>
                <input
                  type="date"
                  value={createTargetDate}
                  onChange={(e) => setCreateTargetDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {createMutation.isPending ? 'Menyimpan...' : 'Simpan Target'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Contribution (Deposit / Withdrawal) Modal */}
      {contribGoal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {contribType === 'deposit' ? 'Catat Setoran' : 'Catat Pencairan'}
              </h2>
              <button
                type="button"
                onClick={() => setContribGoal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Target: <span className="font-semibold text-slate-700">{contribGoal.name}</span> ·
              Terkumpul saat ini: {formatIDR(contribGoal.collected_amount)}
            </p>

            <form
              className="mt-4 space-y-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                contribMutation.mutate();
              }}
            >
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setContribType('deposit')}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    contribType === 'deposit'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Setor (+)
                </button>
                <button
                  type="button"
                  onClick={() => setContribType('withdrawal')}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    contribType === 'withdrawal'
                      ? 'bg-white text-rose-700 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Cairkan (-)
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Nominal (IDR)</label>
                <CurrencyInput
                  required
                  value={contribAmount}
                  onValueChange={setContribAmount}
                  placeholder="500.000"
                  className="mt-1 w-full rounded-xl border border-slate-300 pr-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Tanggal</label>
                <input
                  type="date"
                  required
                  value={contribDate}
                  onChange={(e) => setContribDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Catatan <span className="font-normal text-slate-400">(opsional)</span>
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={contribNote}
                  onChange={(e) => setContribNote(e.target.value)}
                  placeholder="Contoh: Beli 0.5g emas, Topup RDPU gaji bulan ini"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setContribGoal(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={contribMutation.isPending}
                  className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
                    contribType === 'deposit'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {contribMutation.isPending
                    ? 'Menyimpan...'
                    : contribType === 'deposit'
                      ? 'Simpan Setoran'
                      : 'Simpan Pencairan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Goal / Update Estimated Value Modal */}
      {editingGoal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Edit Target &amp; Nilai Estimasi</h2>
              <button
                type="button"
                onClick={() => setEditingGoal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              className="mt-4 space-y-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                const body: Record<string, unknown> = {
                  name: editName.trim(),
                  instrument_type: editInstrument,
                  platform_name: editPlatform.trim(),
                  target_amount: Math.round(Number(editTarget)),
                  target_date: editTargetDate,
                };
                if (editEstimated.trim() !== '') {
                  body.current_estimated_value = Math.round(Number(editEstimated));
                }
                updateMutation.mutate({
                  goalId: editingGoal.id,
                  body,
                  successMsg: 'Target tabungan berhasil diperbarui.',
                });
              }}
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700">Nama Target</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Instrumen</label>
                  <select
                    value={editInstrument}
                    onChange={(e) => setEditInstrument(e.target.value as SavingsInstrument)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  >
                    {INSTRUMENT_OPTIONS.map((inst) => (
                      <option key={inst} value={inst}>
                        {INSTRUMENT_META[inst].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Platform</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={editPlatform}
                    onChange={(e) => setEditPlatform(e.target.value)}
                    placeholder={INSTRUMENT_META[editInstrument].placeholder}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Target Nominal (IDR)
                  </label>
                  <CurrencyInput
                    required
                    value={editTarget}
                    onValueChange={setEditTarget}
                    className="mt-1 w-full rounded-xl border border-slate-300 pr-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Estimasi Nilai (IDR)
                  </label>
                  <CurrencyInput
                    value={editEstimated}
                    onValueChange={setEditEstimated}
                    placeholder="Opsional"
                    className="mt-1 w-full rounded-xl border border-slate-300 pr-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Target Tanggal</label>
                <input
                  type="date"
                  value={editTargetDate}
                  onChange={(e) => setEditTargetDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                {editingGoal.status === 'archived' ? (
                  <button
                    type="button"
                    disabled={updateMutation.isPending}
                    onClick={() =>
                      updateMutation.mutate({
                        goalId: editingGoal.id,
                        body: { status: 'active' },
                        successMsg: 'Target tabungan diaktifkan kembali.',
                      })
                    }
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    Aktifkan Kembali
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingGoal(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={updateMutation.isPending}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {updateMutation.isPending ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Contribution History Modal */}
      {historyGoalId && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
        >
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Riwayat Kontribusi{goalDetail ? `: ${goalDetail.goal.name}` : ''}
                </h2>
                {goalDetail && (
                  <p className="text-xs text-slate-500">
                    Terkumpul: {formatIDR(goalDetail.goal.collected_amount)} /{' '}
                    {formatIDR(goalDetail.goal.target_amount)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setHistoryGoalId(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto">
              {isDetailLoading ? (
                <p className="py-8 text-center text-sm text-slate-500">Memuat riwayat...</p>
              ) : !goalDetail || goalDetail.contributions.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">
                  Belum ada riwayat setoran atau pencairan untuk target ini.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {goalDetail.contributions.map((c) => {
                    const isDeposit = c.contribution_type === 'deposit';
                    return (
                      <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                isDeposit
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {isDeposit ? 'Setor' : 'Cairkan'}
                            </span>
                            <span className="text-xs text-slate-500">{c.contribution_date}</span>
                          </div>
                          {c.note && (
                            <p className="mt-1 truncate text-xs text-slate-600">{c.note}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-sm font-bold ${
                              isDeposit ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {isDeposit ? '+' : '-'}
                            {formatIDR(c.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setDeletingContrib({ goalId: goalDetail.goal.id, contrib: c })
                            }
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            aria-label="Hapus kontribusi"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Archive Goal Confirmation */}
      <ConfirmDialog
        open={Boolean(archivingGoal)}
        title={t('feedback.savingsArchiveTitle')}
        description={t('feedback.savingsArchiveDesc', { name: archivingGoal?.name ?? '' })}
        confirmLabel={t('categories.archiveBtn')}
        isLoading={updateMutation.isPending}
        onCancel={() => setArchivingGoal(null)}
        onConfirm={() => {
          if (!archivingGoal) return;
          updateMutation.mutate({
            goalId: archivingGoal.id,
            body: { status: 'archived' },
            successMsg: t('feedback.savingsArchived'),
          });
        }}
      />

      {/* Delete Contribution Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingContrib)}
        title={t('feedback.savingsDeleteContribTitle')}
        description={t('feedback.savingsDeleteContribDesc', {
          type:
            deletingContrib?.contrib.contribution_type === 'deposit'
              ? t('feedback.savingsDepositWord')
              : t('feedback.savingsWithdrawWord'),
          amount: formatIDR(deletingContrib?.contrib.amount ?? 0),
          date: deletingContrib?.contrib.contribution_date ?? '',
        })}
        confirmLabel={t('common.delete')}
        isLoading={deleteContribMutation.isPending}
        onCancel={() => setDeletingContrib(null)}
        onConfirm={() => {
          if (!deletingContrib) return;
          deleteContribMutation.mutate({
            goalId: deletingContrib.goalId,
            contribId: deletingContrib.contrib.id,
          });
        }}
      />
    </div>
  );
}
