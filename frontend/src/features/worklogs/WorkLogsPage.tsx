import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Pencil,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { WorkLogsSkeleton } from '@/components/feedback/PageSkeleton';
import { PageHeader } from '@/components/layout/PageHeader';
import { useToast } from '@/components/feedback/ToastContext';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { apiRequest, ApiError } from '@/lib/api-client';
import { getLocalTodayISO } from '@/lib/date';
import { getHolidaysInRange } from '@/lib/holidays-id';
import { formatIDR } from '@/lib/money';
import { computeOvertimeByMode, type OvertimeFormulaMode } from '@/lib/overtime';
import { queryKeys } from '@/lib/query-keys';
import type { AttendanceStatus, Category, PeriodWorkSummary, WorkLog } from '@/types/api';
import { BatchWorkLogModal } from './components/BatchWorkLogModal';
import { PeriodFilterModal } from './components/PeriodFilterModal';
import { SettleSalaryModal } from './components/SettleSalaryModal';
import { WorkLogFormModal } from './components/WorkLogFormModal';
import {
  formatDateLocale,
  formatOvertimeDuration,
  formatShortRangeLabel,
  formatYearMonthLabel,
  listDatesInRange,
  shiftYearMonth,
} from './utils';

function StatusBadge({ status }: { status: AttendanceStatus }) {
  const { t } = useTranslation();
  if (status === 'full') {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
        {t('worklogs.statusFull')}
      </span>
    );
  }
  if (status === 'half') {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
        {t('worklogs.statusHalf')}
      </span>
    );
  }
  if (status === 'holiday') {
    return (
      <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
        {t('worklogs.statusHoliday')}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
      {t('worklogs.statusAbsent')}
    </span>
  );
}

export function WorkLogsPage() {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === 'en';
  const formatDateID = (iso: string) => formatDateLocale(iso, isEn);
  const fmtOT = (mins: number) => formatOvertimeDuration(mins, t('worklogs.hourUnit'), t('worklogs.minUnit'));
  const queryClient = useQueryClient();
  const toast = useToast();
  const todayISO = useMemo(() => getLocalTodayISO(), []);
  const currentMonth = todayISO.slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [customRange, setCustomRange] = useState<{ start: string; end: string } | null>(null);

  // Period filter modal state
  const [filterOpen, setFilterOpen] = useState(false);
  const openFilterModal = () => setFilterOpen(true);

  const activeRangeKey = customRange
    ? `${customRange.start}_${customRange.end}`
    : selectedMonth;

  const { data: summary, isPending, isFetching, error, refetch } = useQuery({
    queryKey: queryKeys.workLogsSummary(activeRangeKey),
    queryFn: () =>
      apiRequest<PeriodWorkSummary>(
        customRange
          ? `/work-logs/summary?start_date=${encodeURIComponent(customRange.start)}&end_date=${encodeURIComponent(customRange.end)}`
          : `/work-logs/summary?month=${encodeURIComponent(selectedMonth)}`,
      ),
    retry: false,
  });

  const { data: catData } = useQuery({
    queryKey: queryKeys.categories,
    queryFn: () => apiRequest<{ categories: Category[] }>('/categories'),
  });
  const incomeCategories = useMemo(
    () => (catData?.categories ?? []).filter((c) => c.category_type === 'income' && !c.is_archived),
    [catData],
  );

  // Upsert modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [workDate, setWorkDate] = useState(todayISO);
  const [attendanceStatus, setAttendanceStatus] = useState<AttendanceStatus>('full');
  const [dailyRateOverride, setDailyRateOverride] = useState('');
  const [overtimeHours, setOvertimeHours] = useState('');
  const [overtimeMode, setOvertimeMode] = useState<OvertimeFormulaMode>('flat');
  const [manualOvertimeAmount, setManualOvertimeAmount] = useState('');
  const [note, setNote] = useState('');

  // Delete confirm state
  const [deletingDate, setDeletingDate] = useState<string | null>(null);

  // Batch check-in modal state
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchDates, setBatchDates] = useState<string[]>([]);
  const [batchStatus, setBatchStatus] = useState<AttendanceStatus>('full');

  const existingDateSet = useMemo(
    () => new Set((summary?.logs ?? []).map((l) => l.work_date)),
    [summary],
  );

  const periodDatesUpToToday = useMemo(() => {
    if (!summary) return [];
    const upper = summary.period_end < todayISO ? summary.period_end : todayISO;
    if (upper < summary.period_start) return [];
    return listDatesInRange(summary.period_start, upper, isEn);
  }, [summary, todayISO, isEn]);

  // Settle modal state
  const [settleOpen, setSettleOpen] = useState(false);
  const [settleBonus, setSettleBonus] = useState('');
  const [settleDeduction, setSettleDeduction] = useState('');
  const [settleCategoryId, setSettleCategoryId] = useState('');
  const [settleDesc, setSettleDesc] = useState('');
  const [settleDescEdited, setSettleDescEdited] = useState(false);

  const buildSettleDescription = (
    s: PeriodWorkSummary,
    bonusNum: number,
    deductionNum: number,
  ): string => {
    const parts = [
      s.totals.total_overtime_minutes > 0
        ? `Gaji ${s.totals.worked_days} hari kerja + lembur ${formatOvertimeDuration(s.totals.total_overtime_minutes)}`
        : `Gaji ${s.totals.worked_days} hari kerja (${s.period_start} s/d ${s.period_end})`,
    ];
    if (bonusNum > 0) parts.push(`+ bonus ${formatIDR(bonusNum)}`);
    if (deductionNum > 0) parts.push(`- potongan ${formatIDR(deductionNum)}`);
    return parts.join(' ');
  };

  const parsedBonus = Math.max(0, Math.floor(Number(settleBonus || '0')));
  const parsedDeduction = Math.max(0, Math.floor(Number(settleDeduction || '0')));
  const computedSettleAmount = Math.max(
    0,
    (summary?.totals.accrued_total_pay ?? 0) + parsedBonus - parsedDeduction,
  );

  const invalidateWorkQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ['work-logs'] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
  };

  const upsertMutation = useMutation({
    mutationFn: (payload: {
      date: string;
      attendance_status: AttendanceStatus;
      daily_rate?: number;
      overtime_minutes: number;
      overtime_amount?: number;
      note?: string;
    }) =>
      apiRequest<{ work_log: WorkLog }>(`/work-logs/${payload.date}`, {
        method: 'PUT',
        body: JSON.stringify({
          attendance_status: payload.attendance_status,
          ...(payload.daily_rate !== undefined ? { daily_rate: payload.daily_rate } : {}),
          overtime_minutes: payload.overtime_minutes,
          ...(payload.overtime_amount !== undefined ? { overtime_amount: payload.overtime_amount } : {}),
          note: payload.note ?? null,
        }),
      }),
    onSuccess: (_, vars) => {
      setModalOpen(false);
      invalidateWorkQueries();
      toast.success(t('feedback.workLogSaved', { date: formatDateID(vars.date) }));
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('feedback.workLogSaveFailed'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (date: string) => apiRequest<void>(`/work-logs/${date}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeletingDate(null);
      invalidateWorkQueries();
      toast.success(t('feedback.workLogDeleted'));
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('feedback.workLogDeleteFailed'));
    },
  });

  const unmarkedHolidays = useMemo(() => {
    if (!summary) return [];
    const loggedDates = new Set(summary.logs.map((l) => l.work_date));
    return getHolidaysInRange(
      summary.period_start,
      summary.period_end,
      summary.work_days_schedule ?? 'mon_fri',
    ).filter((h) => !loggedDates.has(h.date));
  }, [summary]);

  const markHolidaysMutation = useMutation({
    mutationFn: (dates: string[]) =>
      apiRequest<{ saved_count: number }>('/work-logs/batch', {
        method: 'POST',
        body: JSON.stringify({
          dates,
          attendance_status: 'holiday',
          skip_existing: true,
        }),
      }),
    onSuccess: (res) => {
      invalidateWorkQueries();
      toast.success(t('worklogs.holidaysMarkedToast', { count: res.saved_count }));
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('feedback.workLogSaveFailed'));
    },
  });

  const batchMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ saved_count: number }>('/work-logs/batch', {
        method: 'POST',
        body: JSON.stringify({
          dates: batchDates,
          attendance_status: batchStatus,
          skip_existing: true,
        }),
      }),
    onSuccess: (res) => {
      setBatchOpen(false);
      invalidateWorkQueries();
      toast.success(t('feedback.workLogBatchSaved', { count: res.saved_count }));
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('feedback.workLogBatchFailed'));
    },
  });

  const selectUnloggedByPreset = (maxDow: 5 | 6) => {
    const picked = periodDatesUpToToday
      .filter((d) => !existingDateSet.has(d.iso) && d.dow >= 1 && d.dow <= maxDow)
      .map((d) => d.iso);
    setBatchDates(picked);
  };

  const openBatchModal = () => {
    setBatchStatus('full');
    selectUnloggedByPreset(5);
    setBatchOpen(true);
  };

  const toggleBatchDate = (iso: string) => {
    if (existingDateSet.has(iso)) return;
    setBatchDates((prev) => (prev.includes(iso) ? prev.filter((d) => d !== iso) : [...prev, iso]));
  };

  const settleMutation = useMutation({
    mutationFn: () =>
      apiRequest('/work-logs/settle', {
        method: 'POST',
        body: JSON.stringify({
          period_id: summary?.period_id,
          month: customRange ? '' : selectedMonth,
          start_date: customRange?.start ?? '',
          end_date: customRange?.end ?? '',
          category_id: settleCategoryId || null,
          settled_amount: computedSettleAmount,
          description: settleDesc.trim(),
        }),
      }),
    onSuccess: () => {
      setSettleOpen(false);
      invalidateWorkQueries();
      void queryClient.invalidateQueries({ queryKey: queryKeys.transactionsRoot });
      void queryClient.invalidateQueries({ queryKey: queryKeys.budgetCurrent });
      void queryClient.invalidateQueries({ queryKey: queryKeys.reportsRoot });
      toast.success(t('feedback.workLogSettled'));
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('feedback.workLogSettleFailed'));
    },
  });

  const openCreateModal = (date = todayISO) => {
    const existing = summary?.logs.find((l) => l.work_date === date);
    setWorkDate(date);
    setOvertimeMode('flat');
    if (existing) {
      setAttendanceStatus(existing.attendance_status);
      setDailyRateOverride(String(existing.daily_rate_snapshot));
      setOvertimeHours(existing.overtime_minutes > 0 ? String(existing.overtime_minutes / 60) : '');
      const computedAuto =
        existing.overtime_minutes > 0 && summary && summary.overtime_hourly_rate > 0
          ? Math.floor((existing.overtime_minutes * summary.overtime_hourly_rate) / 60)
          : 0;
      setManualOvertimeAmount(
        existing.overtime_amount > 0 && existing.overtime_amount !== computedAuto
          ? String(existing.overtime_amount)
          : '',
      );
      setNote(existing.note ?? '');
    } else {
      setAttendanceStatus('full');
      setDailyRateOverride(summary ? String(summary.daily_rate) : '');
      setOvertimeHours('');
      setManualOvertimeAmount('');
      setNote('');
    }
    setModalOpen(true);
  };

  const openSettleModal = () => {
    if (!summary) return;
    setSettleBonus('');
    setSettleDeduction('');
    setSettleDescEdited(false);
    const defaultCat = incomeCategories[0]?.id ?? '';
    setSettleCategoryId(defaultCat);
    setSettleDesc(buildSettleDescription(summary, 0, 0));
    setSettleOpen(true);
  };

  const handleQuickCheckIn = () => {
    upsertMutation.mutate({
      date: todayISO,
      attendance_status: 'full',
      overtime_minutes: 0,
    });
  };

  const handleSubmitModal = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedHrs = Number(overtimeHours.replace(',', '.') || '0');
    const minutes = Number.isFinite(parsedHrs) && parsedHrs > 0 ? Math.round(parsedHrs * 60) : 0;
    const computedByFormula =
      minutes > 0 && summary && summary.overtime_hourly_rate > 0 && overtimeMode !== 'flat'
        ? computeOvertimeByMode(minutes / 60, summary.overtime_hourly_rate, overtimeMode).amount
        : undefined;
    const manualVal = manualOvertimeAmount.trim()
      ? Math.max(0, Math.floor(Number(manualOvertimeAmount)))
      : computedByFormula;
    const parsedDailyRate = dailyRateOverride.trim()
      ? Math.max(0, Math.floor(Number(dailyRateOverride)))
      : undefined;

    upsertMutation.mutate({
      date: workDate,
      attendance_status: attendanceStatus,
      daily_rate: parsedDailyRate,
      overtime_minutes: minutes,
      overtime_amount: manualVal,
      note: note.trim() || undefined,
    });
  };

  if (isPending || (isFetching && !summary)) {
    return <WorkLogsSkeleton />;
  }

  if (error || !summary) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">Gagal Memuat Data Hari Kerja</h2>
        <p className="mt-2 text-sm text-slate-600">
          {error instanceof ApiError ? error.message : 'Pastikan jadwal gajian sudah diatur di Profil & Gajian.'}
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => void refetch()}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Coba Lagi
          </button>
          <Link
            to="/onboarding"
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Buka Profil & Gajian
          </Link>
        </div>
      </div>
    );
  }

  if (summary.pay_scheme !== 'daily') {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-[#DCEBE4] bg-white p-8 text-center shadow-xs">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E6F7EF] text-emerald-700">
          <Briefcase className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-[#132A23]">Mode Gaji Harian Belum Aktif</h1>
        <p className="mt-2 text-sm text-[#5B736B]">
          Saat ini akun Anda menggunakan skema <strong>Gaji Bulanan Tetap</strong>. Aktifkan skema{' '}
          <strong>Gaji Harian + Lembur</strong> di Profil & Gajian untuk mencatat kehadiran harian dan menghitung estimasi gaji otomatis.
        </p>
        <Link
          to="/onboarding"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
        >
          Aktifkan di Profil & Gajian
        </Link>
      </div>
    );
  }

  const todayLogged = summary.logs.some((l) => l.work_date === todayISO);
  const progressPct =
    summary.target_work_days > 0
      ? Math.min(100, Math.round((summary.totals.worked_days / summary.target_work_days) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title={t('pages.workLogsTitle')}
        description={
          <>
            {t('worklogs.rateMeta', {
              start: formatDateID(summary.period_start),
              end: formatDateID(summary.period_end),
            })}{' '}
            <strong>{formatIDR(summary.daily_rate)} {t('common.perDay')}</strong>
            {summary.overtime_hourly_rate > 0 && (
              <> · {t('worklogs.overtimeMeta')} <strong>{formatIDR(summary.overtime_hourly_rate)}/hr</strong></>
            )}
          </>
        }
        actions={
          <>
            <div className="inline-flex items-center rounded-xl border border-[#DCEBE4] bg-white p-1 shadow-2xs">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => {
                  const base = customRange ? customRange.start.slice(0, 7) : selectedMonth;
                  setCustomRange(null);
                  setSelectedMonth(shiftYearMonth(base, -1));
                }}
                className="rounded-lg p-1.5 text-[#5B736B] transition hover:bg-[#E6F7EF] hover:text-[#132A23]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={openFilterModal}
                className="inline-flex min-w-[104px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold text-[#132A23] transition hover:bg-[#E6F7EF]"
              >
                <CalendarDays className="h-3.5 w-3.5 text-emerald-600" />
                <span>
                  {customRange
                    ? formatShortRangeLabel(customRange.start, customRange.end, isEn)
                    : formatYearMonthLabel(selectedMonth, isEn)}
                </span>
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => {
                  const base = customRange ? customRange.start.slice(0, 7) : selectedMonth;
                  setCustomRange(null);
                  setSelectedMonth(shiftYearMonth(base, 1));
                }}
                className="rounded-lg p-1.5 text-[#5B736B] transition hover:bg-[#E6F7EF] hover:text-[#132A23]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            {!customRange && selectedMonth === currentMonth && !todayLogged && (
              <button
                type="button"
                disabled={upsertMutation.isPending}
                onClick={handleQuickCheckIn}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                {t('worklogs.checkInToday')}
              </button>
            )}
            <button
              type="button"
              onClick={openBatchModal}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-[#E6F7EF] px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100"
            >
              <CalendarDays className="h-4 w-4" />
              {t('worklogs.fillManyDates')}
            </button>
            <button
              type="button"
              onClick={() => openCreateModal(todayISO)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#DCEBE4] bg-white px-4 py-2.5 text-sm font-semibold text-[#132A23] transition hover:bg-[#F5FBF8]"
            >
              <CalendarPlus className="h-4 w-4 text-emerald-600" />
              {todayLogged ? t('worklogs.addOrEditDate') : t('worklogs.addOvertime')}
            </button>
          </>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
          <p className="text-xs font-medium text-[#5B736B]">{t('worklogs.workedDaysCard')}</p>
          <p className="mt-1.5 text-xl font-extrabold text-[#132A23]">
            {summary.totals.worked_days}{' '}
            <span className="text-sm font-semibold text-slate-400">/ {summary.target_work_days}</span>
          </p>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {t('worklogs.fullHalfBreakdown', {
              full: summary.totals.full_days_count,
              half: summary.totals.half_days_count,
            })}
            {(summary.totals.holiday_days_count ?? 0) > 0 &&
              t('worklogs.holidayCountSuffix', { count: summary.totals.holiday_days_count })}
          </p>
        </div>

        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
          <p className="text-xs font-medium text-[#5B736B]">{t('worklogs.basePayCard')}</p>
          <p className="mt-1.5 text-lg font-extrabold text-[#132A23] sm:text-xl">
            <AnimatedIDR value={summary.totals.accrued_base_pay} />
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            {t('worklogs.basePayHint')}
          </p>
        </div>

        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
          <p className="text-xs font-medium text-[#5B736B]">{t('worklogs.overtimeCard')}</p>
          <p className="mt-1.5 text-lg font-extrabold text-amber-700 sm:text-xl">
            <AnimatedIDR value={summary.totals.accrued_overtime_pay} />
          </p>
          <p className="mt-2 inline-flex items-center gap-1 text-[11px] text-slate-500">
            <Clock className="h-3 w-3" /> {fmtOT(summary.totals.total_overtime_minutes)}
          </p>
        </div>

        <div className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-[#E6F7EF] to-white p-4 shadow-xs sm:p-5">
          <p className="text-xs font-semibold text-emerald-800">{t('worklogs.estimatedPayCard')}</p>
          <p className="mt-1.5 text-lg font-extrabold text-emerald-900 sm:text-xl">
            <AnimatedIDR value={summary.totals.accrued_total_pay} />
          </p>
          <p className="mt-2 text-[11px] font-medium text-emerald-700">
            {t('worklogs.projectedDays', { days: summary.target_work_days })}{' '}
            <AnimatedIDR value={summary.totals.projected_total_pay} />
          </p>
        </div>
      </div>

      {/* National Holidays 1-Click Suggestion Banner */}
      {unmarkedHolidays.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-rose-200 bg-rose-50/60 p-4 shadow-xs sm:px-5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-rose-700">
              {t('worklogs.holidayBannerTitle', { count: unmarkedHolidays.length })}
            </p>
            <p className="mt-0.5 text-xs text-[#5B736B]">
              {t('worklogs.holidayBannerDesc')}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {unmarkedHolidays.map((h) => (
                <span
                  key={h.date}
                  className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-rose-700"
                >
                  <span>{formatDateID(h.date)}</span>
                  <span className="opacity-75">· {isEn ? h.nameEn : h.nameId}</span>
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            disabled={markHolidaysMutation.isPending}
            onClick={() => markHolidaysMutation.mutate(unmarkedHolidays.map((h) => h.date))}
            className="shrink-0 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-60"
          >
            {markHolidaysMutation.isPending
              ? t('common.saving')
              : t('worklogs.markHolidaysBtn', { count: unmarkedHolidays.length })}
          </button>
        </div>
      )}

      {/* Settlement Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DCEBE4] bg-white p-5 shadow-xs">
        {summary.settlement ? (
          <>
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#132A23]">{t('worklogs.settledTitle')}</p>
                <p className="mt-0.5 text-xs text-[#5B736B]">
                  <strong>{formatIDR(summary.settlement.settled_amount)}</strong> ({summary.settlement.worked_days} {t('common.days')})
                </p>
              </div>
            </div>
            <Link
              to="/transactions"
              className="rounded-xl border border-[#DCEBE4] px-4 py-2 text-xs font-semibold text-[#132A23] hover:bg-[#F5FBF8]"
            >
              {t('worklogs.viewInTransactions')}
            </Link>
          </>
        ) : (
          <>
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E6F7EF] text-emerald-700">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#132A23]">{t('worklogs.readySettleTitle')}</p>
                <p className="mt-0.5 text-xs text-[#5B736B]">
                  {t('worklogs.readySettleDesc')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/budget"
                className="rounded-xl border border-[#DCEBE4] px-3.5 py-2 text-xs font-semibold text-[#132A23] hover:bg-[#F5FBF8]"
              >
                {t('worklogs.openBudget')}
              </Link>
              <button
                type="button"
                disabled={summary.totals.accrued_total_pay <= 0}
                onClick={openSettleModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t('worklogs.settleBtn')}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Work Logs List */}
      <section className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#132A23]">{t('worklogs.historyTitle')}</h2>
          <span className="text-xs font-medium text-slate-400">
            {t('worklogs.recordsCount', { count: summary.logs.length })}
          </span>
        </div>

        {summary.logs.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#DCEBE4] bg-[#F5FBF8]/60 px-4 py-8 text-center">
            <p className="text-sm font-medium text-[#5B736B]">{t('worklogs.emptyHistory')}</p>
            <p className="mt-1 text-xs text-slate-400">
              {t('worklogs.emptyHistoryHint')}
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {summary.logs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3.5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#132A23]">
                      {formatDateID(log.work_date)}
                    </span>
                    <StatusBadge status={log.attendance_status} />
                    {log.overtime_amount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200/70">
                        <Clock className="h-3 w-3" />
                        {log.overtime_minutes > 0 ? `${fmtOT(log.overtime_minutes)} · ` : ''}
                        +{formatIDR(log.overtime_amount)}
                      </span>
                    )}
                  </div>
                  {log.note && <p className="truncate text-xs text-slate-500">{log.note}</p>}
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-sm font-extrabold text-[#132A23]">
                      <AnimatedIDR value={log.daily_total_amount} />
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {t('worklogs.basePrefix')} {formatIDR(log.base_pay_amount)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openCreateModal(log.work_date)}
                      aria-label={`Edit ${log.work_date}`}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingDate(log.work_date)}
                      aria-label={`Delete ${log.work_date}`}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <WorkLogFormModal
        open={modalOpen}
        workDate={workDate}
        attendanceStatus={attendanceStatus}
        dailyRateOverride={dailyRateOverride}
        profileDailyRate={summary.daily_rate}
        overtimeHourlyRate={summary.overtime_hourly_rate}
        overtimeHours={overtimeHours}
        overtimeMode={overtimeMode}
        manualOvertimeAmount={manualOvertimeAmount}
        note={note}
        isPending={upsertMutation.isPending}
        onClose={() => setModalOpen(false)}
        onWorkDateChange={setWorkDate}
        onAttendanceStatusChange={setAttendanceStatus}
        onDailyRateOverrideChange={setDailyRateOverride}
        onOvertimeHoursChange={setOvertimeHours}
        onOvertimeModeChange={setOvertimeMode}
        onManualOvertimeAmountChange={setManualOvertimeAmount}
        onNoteChange={setNote}
        onSubmit={handleSubmitModal}
      />

      <SettleSalaryModal
        open={settleOpen}
        summary={summary}
        incomeCategories={incomeCategories}
        settleBonus={settleBonus}
        settleDeduction={settleDeduction}
        parsedBonus={parsedBonus}
        parsedDeduction={parsedDeduction}
        computedSettleAmount={computedSettleAmount}
        settleCategoryId={settleCategoryId}
        settleDesc={settleDesc}
        isPending={settleMutation.isPending}
        onClose={() => setSettleOpen(false)}
        onBonusChange={(val) => {
          setSettleBonus(val);
          if (!settleDescEdited) {
            const nextBonus = Math.max(0, Math.floor(Number(val || '0')));
            setSettleDesc(buildSettleDescription(summary, nextBonus, parsedDeduction));
          }
        }}
        onDeductionChange={(val) => {
          setSettleDeduction(val);
          if (!settleDescEdited) {
            const nextDed = Math.max(0, Math.floor(Number(val || '0')));
            setSettleDesc(buildSettleDescription(summary, parsedBonus, nextDed));
          }
        }}
        onCategoryChange={setSettleCategoryId}
        onDescChange={(val) => {
          setSettleDesc(val);
          setSettleDescEdited(true);
        }}
        onSubmit={() => settleMutation.mutate()}
      />

      <BatchWorkLogModal
        open={batchOpen}
        dailyRate={summary.daily_rate}
        periodDatesUpToToday={periodDatesUpToToday}
        existingDateSet={existingDateSet}
        batchDates={batchDates}
        isPending={batchMutation.isPending}
        onClose={() => setBatchOpen(false)}
        onSelectPreset={selectUnloggedByPreset}
        onClearDates={() => setBatchDates([])}
        onToggleDate={toggleBatchDate}
        onSubmit={() => batchMutation.mutate()}
      />

      <PeriodFilterModal
        open={filterOpen}
        isEn={isEn}
        todayISO={todayISO}
        currentMonth={currentMonth}
        selectedMonth={selectedMonth}
        customRange={customRange}
        onClose={() => setFilterOpen(false)}
        onApplyMonth={(ym) => {
          setSelectedMonth(ym);
          setCustomRange(null);
        }}
        onApplyCustomRange={(start, end) => {
          setCustomRange({ start, end });
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingDate)}
        title={t('feedback.workLogDeleteTitle')}
        description={
          deletingDate
            ? t('feedback.workLogDeleteDesc', { date: formatDateID(deletingDate) })
            : ''
        }
        confirmLabel={t('common.delete')}
        isLoading={deleteMutation.isPending}
        onCancel={() => setDeletingDate(null)}
        onConfirm={() => {
          if (deletingDate) deleteMutation.mutate(deletingDate);
        }}
      />
    </div>
  );
}
