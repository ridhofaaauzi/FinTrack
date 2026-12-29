import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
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
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type { AttendanceStatus, Category, PeriodWorkSummary, WorkLog } from '@/types/api';

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DAYS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function listDatesInRange(
  startISO: string,
  endISO: string,
): Array<{ iso: string; day: number; monthShort: string; dayName: string; dow: number }> {
  const result: Array<{ iso: string; day: number; monthShort: string; dayName: string; dow: number }> = [];
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return result;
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
      monthShort: MONTHS_ID[mIdx] ?? '',
      dayName: DAYS_ID[dow] ?? '',
      dow,
    });
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return result;
}

function formatDateID(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  if (m < 0 || m > 11 || Number.isNaN(d)) return iso;
  return `${d} ${MONTHS_ID[m]} ${parts[0]}`;
}

function getLocalTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatOvertimeDuration(minutes: number): string {
  if (minutes <= 0) return '0 jam';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) return `${hrs} jam`;
  if (hrs === 0) return `${mins} mnt`;
  return `${hrs} jam ${mins} mnt`;
}

function StatusBadge({ status }: { status: AttendanceStatus }) {
  if (status === 'full') {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
        Masuk Penuh
      </span>
    );
  }
  if (status === 'half') {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
        Setengah Hari
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
      Tidak Masuk
    </span>
  );
}

export function WorkLogsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const todayISO = useMemo(() => getLocalTodayISO(), []);

  const { data: summary, isPending, isFetching, error, refetch } = useQuery({
    queryKey: queryKeys.workLogsSummary(),
    queryFn: () => apiRequest<PeriodWorkSummary>('/work-logs/summary'),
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
  const [overtimeHours, setOvertimeHours] = useState('');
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
    return listDatesInRange(summary.period_start, upper);
  }, [summary, todayISO]);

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
      overtime_minutes: number;
      overtime_amount?: number;
      note?: string;
    }) =>
      apiRequest<{ work_log: WorkLog }>(`/work-logs/${payload.date}`, {
        method: 'PUT',
        body: JSON.stringify({
          attendance_status: payload.attendance_status,
          overtime_minutes: payload.overtime_minutes,
          ...(payload.overtime_amount !== undefined ? { overtime_amount: payload.overtime_amount } : {}),
          note: payload.note ?? null,
        }),
      }),
    onSuccess: (_, vars) => {
      setModalOpen(false);
      invalidateWorkQueries();
      toast.success(`Catatan kerja ${formatDateID(vars.date)} berhasil disimpan.`);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan catatan kerja.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (date: string) => apiRequest<void>(`/work-logs/${date}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeletingDate(null);
      invalidateWorkQueries();
      toast.success('Catatan kerja berhasil dihapus.');
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menghapus catatan kerja.');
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
      toast.success(`${res.saved_count} hari kerja berhasil dicatat sekaligus.`);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan banyak tanggal.');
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
      toast.success('Gaji cair berhasil dicatat sebagai transaksi pemasukan.');
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal mencatat gaji cair.');
    },
  });

  const openCreateModal = (date = todayISO) => {
    const existing = summary?.logs.find((l) => l.work_date === date);
    setWorkDate(date);
    if (existing) {
      setAttendanceStatus(existing.attendance_status);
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
    const manualVal = manualOvertimeAmount.trim()
      ? Math.max(0, Math.floor(Number(manualOvertimeAmount)))
      : undefined;

    upsertMutation.mutate({
      date: workDate,
      attendance_status: attendanceStatus,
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
        title="Hari Kerja & Lembur"
        description={
          <>
            Periode {formatDateID(summary.period_start)} s/d {formatDateID(summary.period_end)} · Tarif{' '}
            <strong>{formatIDR(summary.daily_rate)}/hari</strong>
            {summary.overtime_hourly_rate > 0 && (
              <> · Lembur <strong>{formatIDR(summary.overtime_hourly_rate)}/jam</strong></>
            )}
          </>
        }
        actions={
          <>
            {!todayLogged && (
              <button
                type="button"
                disabled={upsertMutation.isPending}
                onClick={handleQuickCheckIn}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                Catat Masuk Hari Ini
              </button>
            )}
            <button
              type="button"
              onClick={openBatchModal}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-[#E6F7EF] px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100"
            >
              <CalendarDays className="h-4 w-4" />
              Isi Banyak Tanggal
            </button>
            <button
              type="button"
              onClick={() => openCreateModal(todayISO)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#DCEBE4] bg-white px-4 py-2.5 text-sm font-semibold text-[#132A23] transition hover:bg-[#F5FBF8]"
            >
              <CalendarPlus className="h-4 w-4 text-emerald-600" />
              {todayLogged ? 'Catat / Edit Tanggal' : 'Tambah Lembur'}
            </button>
          </>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
          <p className="text-xs font-medium text-[#5B736B]">Hari Masuk</p>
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
            {summary.totals.full_days_count} penuh · {summary.totals.half_days_count} ½ hari
          </p>
        </div>

        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
          <p className="text-xs font-medium text-[#5B736B]">Gaji Pokok Terkumpul</p>
          <p className="mt-1.5 text-lg font-extrabold text-[#132A23] sm:text-xl">
            <AnimatedIDR value={summary.totals.accrued_base_pay} />
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            Berdasarkan kehadiran tercatat
          </p>
        </div>

        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
          <p className="text-xs font-medium text-[#5B736B]">Total Lembur</p>
          <p className="mt-1.5 text-lg font-extrabold text-amber-700 sm:text-xl">
            <AnimatedIDR value={summary.totals.accrued_overtime_pay} />
          </p>
          <p className="mt-2 inline-flex items-center gap-1 text-[11px] text-slate-500">
            <Clock className="h-3 w-3" /> {formatOvertimeDuration(summary.totals.total_overtime_minutes)}
          </p>
        </div>

        <div className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-[#E6F7EF] to-white p-4 shadow-xs sm:p-5">
          <p className="text-xs font-semibold text-emerald-800">Estimasi Gaji Cair</p>
          <p className="mt-1.5 text-lg font-extrabold text-emerald-900 sm:text-xl">
            <AnimatedIDR value={summary.totals.accrued_total_pay} />
          </p>
          <p className="mt-2 text-[11px] font-medium text-emerald-700">
            Proyeksi {summary.target_work_days} hr:{' '}
            <AnimatedIDR value={summary.totals.projected_total_pay} />
          </p>
        </div>
      </div>

      {/* Settlement Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DCEBE4] bg-white p-5 shadow-xs">
        {summary.settlement ? (
          <>
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#132A23]">Gaji Periode Ini Sudah Dicairkan</p>
                <p className="mt-0.5 text-xs text-[#5B736B]">
                  Dicatat sebagai transaksi pemasukan sebesar{' '}
                  <strong>{formatIDR(summary.settlement.settled_amount)}</strong> ({summary.settlement.worked_days} hari kerja).
                </p>
              </div>
            </div>
            <Link
              to="/transactions"
              className="rounded-xl border border-[#DCEBE4] px-4 py-2 text-xs font-semibold text-[#132A23] hover:bg-[#F5FBF8]"
            >
              Lihat di Transaksi →
            </Link>
          </>
        ) : (
          <>
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E6F7EF] text-emerald-700">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-[#132A23]">Siap Mencatat Gajian Periode Ini?</p>
                <p className="mt-0.5 text-xs text-[#5B736B]">
                  Saat gaji sudah masuk rekening, klik tombol di kanan untuk otomatis mencatat 1 transaksi Pemasukan (bisa disesuaikan jika ada potongan BPJS/bonus).
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/budget"
                className="rounded-xl border border-[#DCEBE4] px-3.5 py-2 text-xs font-semibold text-[#132A23] hover:bg-[#F5FBF8]"
              >
                Atur Budget
              </Link>
              <button
                type="button"
                disabled={summary.totals.accrued_total_pay <= 0}
                onClick={openSettleModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Catat Gaji Cair
              </button>
            </div>
          </>
        )}
      </div>

      {/* Work Logs List */}
      <section className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#132A23]">Riwayat Kehadiran & Lembur</h2>
          <span className="text-xs font-medium text-slate-400">{summary.logs.length} catatan</span>
        </div>

        {summary.logs.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#DCEBE4] bg-[#F5FBF8]/60 px-4 py-8 text-center">
            <p className="text-sm font-medium text-[#5B736B]">Belum ada catatan hari kerja di periode ini.</p>
            <p className="mt-1 text-xs text-slate-400">
              Klik <strong>Catat Masuk Hari Ini</strong> di atas untuk mulai menghitung gaji harian Anda.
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
                        {log.overtime_minutes > 0 ? `${formatOvertimeDuration(log.overtime_minutes)} · ` : ''}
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
                      Pokok {formatIDR(log.base_pay_amount)}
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
                      aria-label={`Hapus ${log.work_date}`}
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
              <h2 className="text-base font-bold text-[#132A23]">Catat Hari Kerja & Lembur</h2>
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
                  Tanggal Kerja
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
                <span className="block text-xs font-semibold text-slate-700">Status Kehadiran</span>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'full', label: 'Masuk Penuh', sub: '1 hari' },
                      { id: 'half', label: 'Setengah Hari', sub: '0,5 hari' },
                      { id: 'absent', label: 'Tidak Masuk', sub: '0 hari' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAttendanceStatus(opt.id)}
                      className={`rounded-xl border px-2.5 py-2 text-center transition ${
                        attendanceStatus === opt.id
                          ? 'border-emerald-500 bg-[#E6F7EF] text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span className="block text-xs font-bold">{opt.label}</span>
                      <span className="block text-[10px] opacity-75">{opt.sub}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="wl-ot-hrs" className="block text-xs font-semibold text-slate-700">
                    Durasi Lembur (Jam)
                  </label>
                  <input
                    id="wl-ot-hrs"
                    type="number"
                    step="0.5"
                    min="0"
                    max="16"
                    value={overtimeHours}
                    onChange={(e) => setOvertimeHours(e.target.value)}
                    placeholder="Contoh: 2 atau 1.5"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                  {summary.overtime_hourly_rate > 0 && Number(overtimeHours || 0) > 0 && !manualOvertimeAmount && (
                    <p className="mt-1 text-[11px] text-emerald-700">
                      Otomatis: {formatIDR(Math.floor(Number(overtimeHours) * summary.overtime_hourly_rate))}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="wl-ot-amt" className="block text-xs font-semibold text-slate-700">
                    Atau Nominal Lembur (Opsional)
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

              <div>
                <label htmlFor="wl-note" className="block text-xs font-semibold text-slate-700">
                  Catatan (Opsional)
                </label>
                <input
                  id="wl-note"
                  type="text"
                  maxLength={160}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Contoh: Shift malam / lembur kejar target"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={upsertMutation.isPending}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {upsertMutation.isPending ? 'Menyimpan...' : 'Simpan Catatan'}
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
              <h2 className="text-base font-bold text-[#132A23]">Catat Gaji Cair Periode Ini</h2>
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
                    Gaji Pokok ({summary.totals.worked_days} hr) + Lembur
                  </span>
                  <span className="font-semibold text-[#132A23]">
                    {formatIDR(summary.totals.accrued_total_pay)}
                  </span>
                </div>
                {parsedBonus > 0 && (
                  <div className="flex items-center justify-between text-emerald-700">
                    <span>Bonus / Tunjangan</span>
                    <span className="font-semibold">+{formatIDR(parsedBonus)}</span>
                  </div>
                )}
                {parsedDeduction > 0 && (
                  <div className="flex items-center justify-between text-rose-600">
                    <span>Potongan</span>
                    <span className="font-semibold">-{formatIDR(parsedDeduction)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-[#DCEBE4] pt-2 text-sm font-extrabold text-[#132A23]">
                  <span>Total Gaji Diterima</span>
                  <span className="text-emerald-700">
                    <AnimatedIDR value={computedSettleAmount} />
                  </span>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="settle-bonus" className="block text-xs font-semibold text-emerald-800">
                    Bonus / Tunjangan (+)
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
                    Potongan BPJS / Lainnya (-)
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
                    Kategori Pemasukan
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
                  Deskripsi Transaksi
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
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={settleMutation.isPending || computedSettleAmount <= 0}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {settleMutation.isPending ? 'Mencatat...' : 'Konfirmasi Gaji Cair'}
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
                <h2 className="text-base font-bold text-[#132A23]">Isi Banyak Tanggal Sekaligus</h2>
                <p className="mt-0.5 text-xs text-[#5B736B]">
                  Pilih hari kerja yang sudah terlewat di periode ini. Tanggal yang sudah tercatat tidak akan tertimpa.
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
                Sen–Jum s/d Hari Ini
              </button>
              <button
                type="button"
                onClick={() => selectUnloggedByPreset(6)}
                className="rounded-xl bg-[#E6F7EF] px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
              >
                Sen–Sab s/d Hari Ini
              </button>
              <button
                type="button"
                onClick={() => setBatchDates([])}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                Bersihkan
              </button>
            </div>

            {/* Calendar Grid */}
            <div className="mt-4 flex-1 overflow-y-auto pr-1">
              {periodDatesUpToToday.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  Belum ada tanggal yang dapat dipilih pada periode ini.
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
                          {alreadyLogged ? '✓ Ada' : d.monthShort}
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
                  Dipilih: <strong className="text-[#132A23]">{batchDates.length} hari</strong> (Masuk Penuh)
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
                  Batal
                </button>
                <button
                  type="button"
                  disabled={batchMutation.isPending || batchDates.length === 0}
                  onClick={() => batchMutation.mutate()}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  {batchMutation.isPending
                    ? 'Menyimpan...'
                    : `Simpan ${batchDates.length} Hari Sekaligus`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingDate)}
        title="Hapus Catatan Hari Kerja?"
        description={
          deletingDate
            ? `Catatan kehadiran tanggal ${formatDateID(deletingDate)} akan dihapus dari perhitungan estimasi gaji periode ini.`
            : ''
        }
        confirmLabel="Hapus"
        isLoading={deleteMutation.isPending}
        onCancel={() => setDeletingDate(null)}
        onConfirm={() => {
          if (deletingDate) deleteMutation.mutate(deletingDate);
        }}
      />
    </div>
  );
}
