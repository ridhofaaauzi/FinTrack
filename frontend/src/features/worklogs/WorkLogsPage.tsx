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
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { WorkLogsSkeleton } from '@/components/feedback/PageSkeleton';
import { PageHeader } from '@/components/layout/PageHeader';
import { useToast } from '@/components/feedback/ToastContext';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { apiRequest, ApiError } from '@/lib/api-client';
import { getHolidaysInRange } from '@/lib/holidays-id';
import { formatIDR } from '@/lib/money';
import { computeOvertimeByMode, type OvertimeFormulaMode } from '@/lib/overtime';
import { queryKeys } from '@/lib/query-keys';
import type { AttendanceStatus, Category, PeriodWorkSummary, WorkLog } from '@/types/api';

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function listDatesInRange(
  startISO: string,
  endISO: string,
  isEn = false,
): Array<{ iso: string; day: number; monthShort: string; dayName: string; dow: number }> {
  const result: Array<{ iso: string; day: number; monthShort: string; dayName: string; dow: number }> = [];
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return result;
  const months = isEn ? MONTHS_EN : MONTHS_ID;
  const days = isEn ? DAYS_EN : DAYS_ID;
  const cur = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  while (cur <= end && result.length < 35) {
    const y = cur.getUTCFullYear();
    const mIdx = cur.getUTCMonth();
    const m = String(mIdx + 1).padStart(2, '0');
    const d = cur.getUTCDate();
    const dow = cur.getUTCDay();
    result.push({
      iso: `${y}-${m}-${String(d).padStart(2, '0')}`,
      day: d,
      monthShort: months[mIdx] ?? '',
      dayName: days[dow] ?? '',
      dow,
    });
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return result;
}

function formatDateLocale(iso: string, isEn = false): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  if (m < 0 || m > 11 || Number.isNaN(d)) return iso;
  const months = isEn ? MONTHS_EN : MONTHS_ID;
  return `${d} ${months[m]} ${parts[0]}`;
}

function getLocalTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const d = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatYearMonthLabel(ym: string, isEn = false): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  const months = isEn ? MONTHS_EN : MONTHS_ID;
  return `${months[m - 1]} ${y}`;
}

function getMonthDateBounds(ym: string): { start: string; end: string } {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return { start: `${ym}-01`, end: `${ym}-28` };
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${y}-${String(m).padStart(2, '0')}-01`,
    end: `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

function formatShortRangeLabel(startISO: string, endISO: string, isEn = false): string {
  const sp = startISO.split('-');
  const ep = endISO.split('-');
  if (sp.length !== 3 || ep.length !== 3) return `${startISO} - ${endISO}`;
  const months = isEn ? MONTHS_EN : MONTHS_ID;
  const sm = months[Number(sp[1]) - 1] ?? sp[1];
  const em = months[Number(ep[1]) - 1] ?? ep[1];
  const sd = Number(sp[2]);
  const ed = Number(ep[2]);
  if (sp[0] === ep[0] && sp[1] === ep[1]) {
    return `${sd}–${ed} ${sm}`;
  }
  return `${sd} ${sm} – ${ed} ${em}`;
}

function buildCalendarCells(ym: string): Array<{ iso: string; day: number; inMonth: boolean }> {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return [];
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0 = Sun
  const daysInCurr = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const prevMonthDays = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];

  // Leading days from previous month
  const prevYM = shiftYearMonth(ym, -1);
  for (let i = firstDow - 1; i >= 0; i--) {
    const d = prevMonthDays - i;
    cells.push({ iso: `${prevYM}-${String(d).padStart(2, '0')}`, day: d, inMonth: false });
  }
  // Days of current month
  for (let d = 1; d <= daysInCurr; d++) {
    cells.push({ iso: `${ym}-${String(d).padStart(2, '0')}`, day: d, inMonth: true });
  }
  // Trailing days from next month to fill complete weeks
  const nextYM = shiftYearMonth(ym, 1);
  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    cells.push({ iso: `${nextYM}-${String(nextDay).padStart(2, '0')}`, day: nextDay, inMonth: false });
    nextDay++;
  }
  return cells;
}

function formatOvertimeDuration(minutes: number, hrUnit = 'jam', minUnit = 'mnt'): string {
  if (minutes <= 0) return `0 ${hrUnit}`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) return `${hrs} ${hrUnit}`;
  if (hrs === 0) return `${mins} ${minUnit}`;
  return `${hrs} ${hrUnit} ${mins} ${minUnit}`;
}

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
  const [filterTab, setFilterTab] = useState<'month' | 'custom'>('month');
  const [draftYear, setDraftYear] = useState(() => Number(currentMonth.slice(0, 4)));
  const [draftMonth, setDraftMonth] = useState(currentMonth);
  const [draftStart, setDraftStart] = useState(() => getMonthDateBounds(currentMonth).start);
  const [draftEnd, setDraftEnd] = useState(() => getMonthDateBounds(currentMonth).end);
  const [calendarMonth, setCalendarMonth] = useState(currentMonth);
  const [pickingBound, setPickingBound] = useState<'start' | 'end'>('start');
  const [filterError, setFilterError] = useState<string | null>(null);

  const openFilterModal = () => {
    setFilterError(null);
    setPickingBound('start');
    if (customRange) {
      setFilterTab('custom');
      setDraftStart(customRange.start);
      setDraftEnd(customRange.end);
      setDraftMonth(customRange.start.slice(0, 7));
      setDraftYear(Number(customRange.start.slice(0, 4)));
      setCalendarMonth(customRange.start.slice(0, 7));
    } else {
      const bounds = getMonthDateBounds(selectedMonth);
      setFilterTab('month');
      setDraftMonth(selectedMonth);
      setDraftYear(Number(selectedMonth.slice(0, 4)));
      setCalendarMonth(selectedMonth);
      setDraftStart(bounds.start);
      setDraftEnd(bounds.end);
    }
    setFilterOpen(true);
  };

  const selectDraftMonth = (ym: string) => {
    const b = getMonthDateBounds(ym);
    setDraftMonth(ym);
    setDraftYear(Number(ym.slice(0, 4)));
    setCalendarMonth(ym);
    setDraftStart(b.start);
    setDraftEnd(b.end);
    setPickingBound('start');
    setFilterError(null);
  };

  const handleCalendarDayClick = (iso: string) => {
    setFilterError(null);
    if (pickingBound === 'start') {
      setDraftStart(iso);
      if (draftEnd && iso > draftEnd) {
        setDraftEnd(iso);
      }
      setPickingBound('end');
    } else {
      if (iso < draftStart) {
        setDraftStart(iso);
        setDraftEnd(iso);
        setPickingBound('end');
      } else {
        setDraftEnd(iso);
        setPickingBound('start');
      }
    }
  };

  const applyFilterModal = () => {
    if (filterTab === 'month') {
      setSelectedMonth(draftMonth);
      setCustomRange(null);
      setFilterOpen(false);
      return;
    }
    if (!draftStart || !draftEnd || draftEnd < draftStart) {
      setFilterError(t('worklogs.filterDateOrderErr'));
      return;
    }
    setFilterError(null);
    const fullMonthBounds = getMonthDateBounds(draftStart.slice(0, 7));
    if (draftStart === fullMonthBounds.start && draftEnd === fullMonthBounds.end) {
      setSelectedMonth(draftStart.slice(0, 7));
      setCustomRange(null);
    } else {
      setCustomRange({ start: draftStart, end: draftEnd });
    }
    setFilterOpen(false);
  };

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

      {/* Upsert Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#132A23]">{t('worklogs.modalTitle')}</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitModal} className="mt-4 space-y-4">
              <div>
                <label htmlFor="wl-date" className="block text-xs font-semibold text-slate-700">
                  {t('worklogs.workDateLabel')}
                </label>
                <input
                  id="wl-date"
                  type="date"
                  required
                  value={workDate}
                  onChange={(e) => setWorkDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700">{t('worklogs.statusLabel')}</span>
                <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      { id: 'full', label: t('worklogs.statusFull'), sub: t('worklogs.fullSub') },
                      { id: 'half', label: t('worklogs.statusHalf'), sub: t('worklogs.halfSub') },
                      { id: 'absent', label: t('worklogs.statusAbsent'), sub: t('worklogs.absentSub') },
                      { id: 'holiday', label: t('worklogs.statusHoliday'), sub: t('worklogs.holidaySub') },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAttendanceStatus(opt.id)}
                      className={`rounded-xl border px-2.5 py-2 text-center transition ${
                        attendanceStatus === opt.id
                          ? opt.id === 'holiday'
                            ? 'border-rose-500 bg-rose-50 text-rose-700'
                            : 'border-emerald-500 bg-[#E6F7EF] text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span className="block text-xs font-bold">{opt.label}</span>
                      <span className="block text-[10px] opacity-75">{opt.sub}</span>
                    </button>
                  ))}
                </div>
              </div>

              {attendanceStatus !== 'absent' && attendanceStatus !== 'holiday' && (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="wl-daily-rate" className="block text-xs font-semibold text-slate-700">
                      {t('worklogs.dailyRateDateLabel')}
                    </label>
                    {summary.daily_rate > 0 && Number(dailyRateOverride || 0) !== summary.daily_rate && (
                      <button
                        type="button"
                        onClick={() => setDailyRateOverride(String(summary.daily_rate))}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline"
                      >
                        {t('worklogs.useCurrentRate')}
                      </button>
                    )}
                  </div>
                  <CurrencyInput
                    id="wl-daily-rate"
                    value={dailyRateOverride}
                    onValueChange={setDailyRateOverride}
                    placeholder={String(summary.daily_rate)}
                    className="mt-1 w-full rounded-xl border border-slate-300 py-2.5 pr-3.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                  {summary.daily_rate > 0 && Number(dailyRateOverride || 0) !== summary.daily_rate && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      {t('worklogs.dailyRateProfileHint', { rate: formatIDR(summary.daily_rate) })}
                    </p>
                  )}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="wl-ot-hrs" className="block text-xs font-semibold text-slate-700">
                    {t('worklogs.overtimeHrsLabel')}
                  </label>
                  <input
                    id="wl-ot-hrs"
                    type="number"
                    step="0.5"
                    min="0"
                    max="16"
                    value={overtimeHours}
                    onChange={(e) => setOvertimeHours(e.target.value)}
                    placeholder="2 / 1.5"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                  {summary.overtime_hourly_rate > 0 && Number(overtimeHours || 0) > 0 && !manualOvertimeAmount && (() => {
                    const preview = computeOvertimeByMode(
                      Number(overtimeHours.replace(',', '.') || 0),
                      summary.overtime_hourly_rate,
                      overtimeMode,
                    );
                    return (
                      <p className="mt-1 text-[11px] font-medium text-emerald-700">
                        Auto ({preview.effectiveHours}×): {formatIDR(preview.amount)}
                      </p>
                    );
                  })()}
                </div>

                <div>
                  <label htmlFor="wl-ot-amt" className="block text-xs font-semibold text-slate-700">
                    {t('worklogs.overtimeAmtLabel')}
                  </label>
                  <CurrencyInput
                    id="wl-ot-amt"
                    value={manualOvertimeAmount}
                    onValueChange={setManualOvertimeAmount}
                    placeholder="75.000"
                    className="mt-1 w-full rounded-xl border border-slate-300 py-2.5 pr-3.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {summary.overtime_hourly_rate > 0 && Number(overtimeHours.replace(',', '.') || 0) > 0 && !manualOvertimeAmount && (
                <div>
                  <span className="block text-xs font-semibold text-slate-700">
                    {t('worklogs.overtimeFormulaLabel')}
                  </span>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'flat', label: t('worklogs.formulaFlat') },
                        { id: 'workday_pp35', label: t('worklogs.formulaWorkday') },
                        { id: 'holiday_pp35', label: t('worklogs.formulaHoliday') },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setOvertimeMode(opt.id)}
                        className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                          overtimeMode === opt.id
                            ? 'border-emerald-500 bg-[#E6F7EF] text-emerald-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="wl-note" className="block text-xs font-semibold text-slate-700">
                  {t('worklogs.noteLabel')}
                </label>
                <input
                  id="wl-note"
                  type="text"
                  maxLength={160}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t('worklogs.notePlaceholder')}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={upsertMutation.isPending}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {upsertMutation.isPending ? t('common.saving') : t('worklogs.saveLogBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Settle Salary Modal */}
      {settleOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#132A23]">{t('worklogs.settleTitle')}</h2>
              <button
                type="button"
                onClick={() => setSettleOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                settleMutation.mutate();
              }}
              className="mt-4 space-y-4"
            >
              <div className="space-y-1.5 rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8] p-3.5 text-xs">
                <div className="flex items-center justify-between text-[#5B736B]">
                  <span>
                    {t('worklogs.basePlusOvertime', { days: summary.totals.worked_days })}
                  </span>
                  <span className="font-semibold text-[#132A23]">
                    {formatIDR(summary.totals.accrued_total_pay)}
                  </span>
                </div>
                {parsedBonus > 0 && (
                  <div className="flex items-center justify-between text-emerald-700">
                    <span>{t('worklogs.bonusLabel')}</span>
                    <span className="font-semibold">+{formatIDR(parsedBonus)}</span>
                  </div>
                )}
                {parsedDeduction > 0 && (
                  <div className="flex items-center justify-between text-rose-600">
                    <span>{t('worklogs.deductionLabel')}</span>
                    <span className="font-semibold">-{formatIDR(parsedDeduction)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-[#DCEBE4] pt-2 text-sm font-extrabold text-[#132A23]">
                  <span>{t('worklogs.totalReceived')}</span>
                  <span className="text-emerald-700">
                    <AnimatedIDR value={computedSettleAmount} />
                  </span>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="settle-bonus" className="block text-xs font-semibold text-emerald-800">
                    {t('worklogs.bonusLabel')}
                  </label>
                  <CurrencyInput
                    id="settle-bonus"
                    value={settleBonus}
                    onValueChange={(val) => {
                      setSettleBonus(val);
                      if (!settleDescEdited) {
                        const nextBonus = Math.max(0, Math.floor(Number(val || '0')));
                        setSettleDesc(buildSettleDescription(summary, nextBonus, parsedDeduction));
                      }
                    }}
                    placeholder="500.000"
                    className="mt-1 w-full rounded-xl border border-slate-300 py-2.5 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="settle-deduction" className="block text-xs font-semibold text-rose-700">
                    {t('worklogs.deductionLabel')}
                  </label>
                  <CurrencyInput
                    id="settle-deduction"
                    value={settleDeduction}
                    onValueChange={(val) => {
                      setSettleDeduction(val);
                      if (!settleDescEdited) {
                        const nextDed = Math.max(0, Math.floor(Number(val || '0')));
                        setSettleDesc(buildSettleDescription(summary, parsedBonus, nextDed));
                      }
                    }}
                    placeholder="150.000"
                    className="mt-1 w-full rounded-xl border border-slate-300 py-2.5 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {incomeCategories.length > 0 && (
                <div>
                  <label htmlFor="settle-cat" className="block text-xs font-semibold text-slate-700">
                    {t('worklogs.incomeCategoryLabel')}
                  </label>
                  <select
                    id="settle-cat"
                    value={settleCategoryId}
                    onChange={(e) => setSettleCategoryId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    {incomeCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="settle-desc" className="block text-xs font-semibold text-slate-700">
                  {t('worklogs.txDescLabel')}
                </label>
                <input
                  id="settle-desc"
                  type="text"
                  value={settleDesc}
                  onChange={(e) => {
                    setSettleDesc(e.target.value);
                    setSettleDescEdited(true);
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSettleOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={settleMutation.isPending || computedSettleAmount <= 0}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {settleMutation.isPending ? t('common.processing') : t('worklogs.confirmSettleBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Batch Multi-Date Check-In Modal */}
      {batchOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-3xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#132A23]">{t('worklogs.batchTitle')}</h2>
                <p className="mt-0.5 text-xs text-[#5B736B]">
                  {t('worklogs.batchDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatchOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => selectUnloggedByPreset(5)}
                className="rounded-xl bg-[#E6F7EF] px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
              >
                {t('worklogs.presetMonFri')}
              </button>
              <button
                type="button"
                onClick={() => selectUnloggedByPreset(6)}
                className="rounded-xl bg-[#E6F7EF] px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
              >
                {t('worklogs.presetMonSat')}
              </button>
              <button
                type="button"
                onClick={() => setBatchDates([])}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                {t('worklogs.clearBtn')}
              </button>
            </div>

            {/* Calendar Grid */}
            <div className="mt-4 flex-1 overflow-y-auto pr-1">
              {periodDatesUpToToday.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  {t('worklogs.emptyHistory')}
                </p>
              ) : (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                  {periodDatesUpToToday.map((d) => {
                    const alreadyLogged = existingDateSet.has(d.iso);
                    const isPicked = batchDates.includes(d.iso);
                    const isWeekend = d.dow === 0 || d.dow === 6;

                    return (
                      <button
                        key={d.iso}
                        type="button"
                        disabled={alreadyLogged}
                        onClick={() => toggleBatchDate(d.iso)}
                        className={`flex flex-col items-center rounded-2xl border px-2 py-2 text-center transition ${
                          alreadyLogged
                            ? 'cursor-not-allowed border-emerald-200 bg-emerald-50/70 text-emerald-700 opacity-75'
                            : isPicked
                              ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                              : isWeekend
                                ? 'border-slate-200 bg-slate-50/80 text-slate-500 hover:border-emerald-300'
                                : 'border-slate-200 bg-white text-[#132A23] hover:border-emerald-400 hover:bg-[#F5FBF8]'
                        }`}
                      >
                        <span className={`text-[10px] font-medium ${isPicked ? 'text-emerald-100' : 'opacity-70'}`}>
                          {d.dayName}
                        </span>
                        <span className="text-sm font-extrabold leading-tight">{d.day}</span>
                        <span className={`text-[10px] ${isPicked ? 'text-emerald-100' : 'opacity-65'}`}>
                          {alreadyLogged ? t('worklogs.alreadyLogged') : d.monthShort}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer Preview & Submit */}
            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#5B736B]">
                  {t('worklogs.selectedDays', { count: batchDates.length })} ({t('worklogs.statusFull')})
                </span>
                <span className="font-bold text-emerald-700">
                  +{formatIDR(batchDates.length * summary.daily_rate)}
                </span>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBatchOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={batchMutation.isPending || batchDates.length === 0}
                  onClick={() => batchMutation.mutate()}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  {batchMutation.isPending
                    ? t('common.saving')
                    : t('worklogs.saveBatchBtn', { count: batchDates.length })}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Period / Date Range Filter Modal */}
      {filterOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#132A23]/45 p-4 backdrop-blur-[2px]"
          onClick={() => setFilterOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-3xl border border-[#DCEBE4] bg-white p-6 shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E6F7EF] text-emerald-700">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#132A23]">{t('worklogs.filterModalTitle')}</h2>
                  <p className="mt-0.5 text-xs text-[#5B736B]">{t('worklogs.filterModalDesc')}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label={t('common.close')}
                onClick={() => setFilterOpen(false)}
                className="rounded-xl p-1.5 text-[#5B736B] transition hover:bg-[#F5FBF8]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Segmented Mode Tabs */}
            <div className="mt-5 grid grid-cols-2 rounded-2xl bg-[#F5FBF8] p-1 ring-1 ring-[#DCEBE4]/80">
              <button
                type="button"
                onClick={() => {
                  setFilterTab('month');
                  setFilterError(null);
                }}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  filterTab === 'month'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-[#5B736B] hover:text-[#132A23]'
                }`}
              >
                {t('worklogs.filterTabMonth')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilterTab('custom');
                  setFilterError(null);
                }}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  filterTab === 'custom'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-[#5B736B] hover:text-[#132A23]'
                }`}
              >
                {t('worklogs.filterTabCustom')}
              </button>
            </div>

            {/* Tab 1: Custom Interactive Month Grid */}
            {filterTab === 'month' ? (
              <div className="mt-4 space-y-4">
                <div className="flex items-center justify-between rounded-2xl border border-[#DCEBE4]/80 bg-[#F5FBF8]/70 px-3 py-2">
                  <button
                    type="button"
                    aria-label="Previous year"
                    onClick={() => setDraftYear((y) => y - 1)}
                    className="rounded-xl p-1.5 text-[#5B736B] transition hover:bg-white hover:text-[#132A23]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-sm font-extrabold tracking-wide text-[#132A23]">{draftYear}</span>
                  <button
                    type="button"
                    aria-label="Next year"
                    onClick={() => setDraftYear((y) => y + 1)}
                    className="rounded-xl p-1.5 text-[#5B736B] transition hover:bg-white hover:text-[#132A23]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {(isEn ? MONTHS_EN : MONTHS_ID).map((label, idx) => {
                    const ym = `${draftYear}-${String(idx + 1).padStart(2, '0')}`;
                    const isSelected = draftMonth === ym;
                    const isCurrent = currentMonth === ym;
                    return (
                      <button
                        key={ym}
                        type="button"
                        onClick={() => selectDraftMonth(ym)}
                        className={`relative rounded-xl border py-2.5 text-xs font-semibold transition ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs shadow-emerald-600/25'
                            : isCurrent
                              ? 'border-emerald-300 bg-[#E6F7EF]/60 text-emerald-800 hover:bg-[#E6F7EF]'
                              : 'border-[#DCEBE4]/80 bg-white text-[#132A23] hover:border-emerald-300 hover:bg-[#F5FBF8]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {/* Selected month summary pill */}
                <div className="flex items-center justify-between rounded-2xl border border-[#DCEBE4]/80 bg-[#F5FBF8] px-3.5 py-2.5 text-xs">
                  <span className="font-medium text-[#5B736B]">
                    {formatDateID(draftStart)} – {formatDateID(draftEnd)}
                  </span>
                  <button
                    type="button"
                    onClick={() => selectDraftMonth(currentMonth)}
                    className="font-semibold text-emerald-700 hover:underline"
                  >
                    {t('worklogs.filterThisMonth')}
                  </button>
                </div>
              </div>
            ) : (
              /* Tab 2: Custom Inline Range Calendar */
              <div className="mt-4 space-y-3.5">
                {/* Active Start / End Selector Pills */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPickingBound('start');
                      if (draftStart) setCalendarMonth(draftStart.slice(0, 7));
                    }}
                    className={`rounded-2xl border px-3 py-2 text-left transition ${
                      pickingBound === 'start'
                        ? 'border-emerald-500 bg-[#E6F7EF]/70 ring-2 ring-emerald-500/20'
                        : 'border-[#DCEBE4] bg-[#F5FBF8]/60 hover:border-emerald-300'
                    }`}
                  >
                    <p className="text-[10px] font-semibold text-[#5B736B]">
                      {t('worklogs.filterStartDate')}
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-[#132A23]">
                      {formatDateID(draftStart)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPickingBound('end');
                      if (draftEnd) setCalendarMonth(draftEnd.slice(0, 7));
                    }}
                    className={`rounded-2xl border px-3 py-2 text-left transition ${
                      pickingBound === 'end'
                        ? 'border-emerald-500 bg-[#E6F7EF]/70 ring-2 ring-emerald-500/20'
                        : 'border-[#DCEBE4] bg-[#F5FBF8]/60 hover:border-emerald-300'
                    }`}
                  >
                    <p className="text-[10px] font-semibold text-[#5B736B]">
                      {t('worklogs.filterEndDate')}
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-[#132A23]">
                      {formatDateID(draftEnd)}
                    </p>
                  </button>
                </div>

                {/* Inline Calendar Box */}
                <div className="rounded-2xl border border-[#DCEBE4]/80 bg-[#F5FBF8]/60 p-3">
                  <div className="mb-2.5 flex items-center justify-between">
                    <button
                      type="button"
                      aria-label="Previous calendar month"
                      onClick={() => setCalendarMonth((m) => shiftYearMonth(m, -1))}
                      className="rounded-xl p-1.5 text-[#5B736B] transition hover:bg-white hover:text-[#132A23]"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="text-xs font-extrabold tracking-wide text-[#132A23]">
                      {formatYearMonthLabel(calendarMonth, isEn)}
                    </span>
                    <button
                      type="button"
                      aria-label="Next calendar month"
                      onClick={() => setCalendarMonth((m) => shiftYearMonth(m, 1))}
                      className="rounded-xl p-1.5 text-[#5B736B] transition hover:bg-white hover:text-[#132A23]"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Weekday headers */}
                  <div className="grid grid-cols-7 gap-y-1 text-center">
                    {(isEn ? DAYS_EN : DAYS_ID).map((dayLabel) => (
                      <span
                        key={dayLabel}
                        className="py-1 text-[10px] font-semibold text-[#5B736B]"
                      >
                        {dayLabel}
                      </span>
                    ))}

                    {buildCalendarCells(calendarMonth).map((cell) => {
                      const isStart = cell.iso === draftStart;
                      const isEnd = cell.iso === draftEnd;
                      const isInRange =
                        Boolean(draftStart && draftEnd) &&
                        cell.iso > draftStart &&
                        cell.iso < draftEnd;
                      const isToday = cell.iso === todayISO;
                      const isSingleDay = isStart && isEnd;

                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          onClick={() => handleCalendarDayClick(cell.iso)}
                          className={`relative mx-auto flex h-8 w-full items-center justify-center text-xs font-semibold transition ${
                            isStart || isEnd
                              ? `bg-emerald-600 text-white shadow-xs ${
                                  isSingleDay
                                    ? 'rounded-xl'
                                    : isStart
                                      ? 'rounded-l-xl'
                                      : 'rounded-r-xl'
                                }`
                              : isInRange
                                ? 'bg-[#E6F7EF] text-emerald-800 hover:bg-emerald-100'
                                : cell.inMonth
                                  ? 'rounded-xl text-[#132A23] hover:bg-white'
                                  : 'rounded-xl text-[#5B736B]/40 hover:bg-white/60'
                          }`}
                        >
                          <span>{cell.day}</span>
                          {isToday && !isStart && !isEnd && (
                            <span className="absolute bottom-1 h-1 w-1 rounded-full bg-emerald-500" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Shortcuts & Selected Days Counter */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#DCEBE4]/80 bg-[#F5FBF8] px-3.5 py-2 text-xs">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => selectDraftMonth(currentMonth)}
                      className="font-semibold text-emerald-700 hover:underline"
                    >
                      {t('worklogs.filterThisMonth')}
                    </button>
                    <span className="text-[#5B736B]/50">·</span>
                    <button
                      type="button"
                      onClick={() => selectDraftMonth(shiftYearMonth(currentMonth, -1))}
                      className="font-semibold text-[#5B736B] hover:text-[#132A23] hover:underline"
                    >
                      {t('worklogs.filterPrevMonth')}
                    </button>
                  </div>
                  {draftStart && draftEnd && draftEnd >= draftStart && (
                    <span className="font-bold text-emerald-700">
                      {t('worklogs.filterDaysSelected', {
                        count:
                          Math.round(
                            (new Date(`${draftEnd}T00:00:00Z`).getTime() -
                              new Date(`${draftStart}T00:00:00Z`).getTime()) /
                              86_400_000,
                          ) + 1,
                      })}
                    </span>
                  )}
                </div>
              </div>
            )}

            {filterError && (
              <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {filterError}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2 border-t border-[#DCEBE4]/80 pt-4">
              <button
                type="button"
                onClick={() => setFilterOpen(false)}
                className="rounded-xl border border-[#DCEBE4] bg-white px-4 py-2 text-xs font-semibold text-[#5B736B] transition hover:bg-[#F5FBF8]"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={applyFilterModal}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
              >
                {t('worklogs.filterApply')}
              </button>
            </div>
          </div>
        </div>
      )}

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
