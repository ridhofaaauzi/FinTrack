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
} from 'lucide-react';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { SavingsSkeleton } from '@/components/feedback/PageSkeleton';
import { PageHeader } from '@/components/layout/PageHeader';
import { useToast } from '@/components/feedback/ToastContext';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { apiRequest, ApiError } from '@/lib/api-client';
import { getLocalTodayISO as todayISODate } from '@/lib/date';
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
import { ContributionHistoryModal } from './components/ContributionHistoryModal';
import { ContributionModal } from './components/ContributionModal';
import { CreateGoalModal } from './components/CreateGoalModal';
import { EditGoalModal } from './components/EditGoalModal';
import { INSTRUMENT_META } from './constants';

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

      <CreateGoalModal
        open={showCreateModal}
        name={createName}
        instrument={createInstrument}
        platform={createPlatform}
        target={createTarget}
        targetDate={createTargetDate}
        isPending={createMutation.isPending}
        onClose={() => setShowCreateModal(false)}
        onNameChange={setCreateName}
        onInstrumentChange={setCreateInstrument}
        onPlatformChange={setCreatePlatform}
        onTargetChange={setCreateTarget}
        onTargetDateChange={setCreateTargetDate}
        onSubmit={() => createMutation.mutate()}
      />

      <ContributionModal
        goal={contribGoal}
        type={contribType}
        amount={contribAmount}
        date={contribDate}
        note={contribNote}
        isPending={contribMutation.isPending}
        onClose={() => setContribGoal(null)}
        onTypeChange={setContribType}
        onAmountChange={setContribAmount}
        onDateChange={setContribDate}
        onNoteChange={setContribNote}
        onSubmit={() => contribMutation.mutate()}
      />

      <EditGoalModal
        goal={editingGoal}
        name={editName}
        instrument={editInstrument}
        platform={editPlatform}
        target={editTarget}
        estimated={editEstimated}
        targetDate={editTargetDate}
        isPending={updateMutation.isPending}
        onClose={() => setEditingGoal(null)}
        onNameChange={setEditName}
        onInstrumentChange={setEditInstrument}
        onPlatformChange={setEditPlatform}
        onTargetChange={setEditTarget}
        onEstimatedChange={setEditEstimated}
        onTargetDateChange={setEditTargetDate}
        onReactivate={(goalId) =>
          updateMutation.mutate({
            goalId,
            body: { status: 'active' },
            successMsg: 'Target tabungan diaktifkan kembali.',
          })
        }
        onSubmit={(goalId, body) =>
          updateMutation.mutate({
            goalId,
            body,
            successMsg: 'Target tabungan berhasil diperbarui.',
          })
        }
      />

      <ContributionHistoryModal
        open={Boolean(historyGoalId)}
        goalDetail={goalDetail}
        isLoading={isDetailLoading}
        onClose={() => setHistoryGoalId(null)}
        onDeleteContribution={(goalId, contrib) => setDeletingContrib({ goalId, contrib })}
      />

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
