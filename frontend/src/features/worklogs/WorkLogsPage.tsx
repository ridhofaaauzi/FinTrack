import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Briefcase,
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
import { useToast } from '@/components/feedback/ToastContext';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { apiRequest, ApiError } from '@/lib/api-client';
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type { AttendanceStatus, Category, PeriodWorkSummary, WorkLog } from '@/types/api';

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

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

  // Settle modal state
  const [settleOpen, setSettleOpen] = useState(false);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleCategoryId, setSettleCategoryId] = useState('');
  const [settleDesc, setSettleDesc] = useState('');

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

  const settleMutation = useMutation({
    mutationFn: () =>
      apiRequest('/work-logs/settle', {
        method: 'POST',
        body: JSON.stringify({
          period_id: summary?.period_id,
          category_id: settleCategoryId || null,
          settled_amount: Math.max(0, Math.floor(Number(settleAmount || '0'))),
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
    setSettleAmount(String(summary.totals.accrued_total_pay));
    const defaultCat = incomeCategories[0]?.id ?? '';
    setSettleCategoryId(defaultCat);
    setSettleDesc(
      summary.totals.total_overtime_minutes > 0
        ? `Gaji ${summary.totals.worked_days} hari kerja + lembur ${formatOvertimeDuration(summary.totals.total_overtime_minutes)}`
        : `Gaji ${summary.totals.worked_days} hari kerja (${summary.period_start} s/d ${summary.period_end})`,
    );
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#132A23]">Hari Kerja & Lembur</h1>
          <p className="mt-1 text-sm text-[#5B736B]">
            Periode {formatDateID(summary.period_start)} s/d {formatDateID(summary.period_end)} · Tarif{' '}
            <strong>{formatIDR(summary.daily_rate)}/hari</strong>
            {summary.overtime_hourly_rate > 0 && (
              <> · Lembur <strong>{formatIDR(summary.overtime_hourly_rate)}/jam</strong></>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            onClick={() => openCreateModal(todayISO)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#DCEBE4] bg-white px-4 py-2.5 text-sm font-semibold text-[#132A23] transition hover:bg-[#F5FBF8]"
          >
            <CalendarPlus className="h-4 w-4 text-emerald-600" />
            {todayLogged ? 'Catat / Edit Tanggal' : 'Tambah Lembur / Tanggal Lain'}
          </button>
        </div>
      </div>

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
            {formatIDR(summary.totals.accrued_base_pay)}
          </p>
          <p className="mt-2 text-[11px] text-slate-500">
            Berdasarkan kehadiran tercatat
          </p>
        </div>

        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
          <p className="text-xs font-medium text-[#5B736B]">Total Lembur</p>
          <p className="mt-1.5 text-lg font-extrabold text-amber-700 sm:text-xl">
            {formatIDR(summary.totals.accrued_overtime_pay)}
          </p>
          <p className="mt-2 inline-flex items-center gap-1 text-[11px] text-slate-500">
            <Clock className="h-3 w-3" /> {formatOvertimeDuration(summary.totals.total_overtime_minutes)}
          </p>
        </div>

        <div className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-[#E6F7EF] to-white p-4 shadow-xs sm:p-5">
          <p className="text-xs font-semibold text-emerald-800">Estimasi Gaji Cair</p>
          <p className="mt-1.5 text-lg font-extrabold text-emerald-900 sm:text-xl">
            {formatIDR(summary.totals.accrued_total_pay)}
          </p>
          <p className="mt-2 text-[11px] font-medium text-emerald-700">
            Proyeksi {summary.target_work_days} hr: {formatIDR(summary.totals.projected_total_pay)}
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
                      {formatIDR(log.daily_total_amount)}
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
              <div className="rounded-2xl bg-[#F5FBF8] p-3.5 text-xs text-[#5B736B]">
                Rekap periode: <strong>{summary.totals.worked_days} hari kerja</strong> (Pokok{' '}
                {formatIDR(summary.totals.accrued_base_pay)} + Lembur{' '}
                {formatIDR(summary.totals.accrued_overtime_pay)}).
              </div>

              <div>
                <label htmlFor="settle-amt" className="block text-xs font-semibold text-slate-700">
                  Nominal Gaji Diterima (IDR)
                </label>
                <CurrencyInput
                  id="settle-amt"
                  required
                  value={settleAmount}
                  onValueChange={setSettleAmount}
                  className="mt-1 w-full rounded-xl border border-slate-300 py-2.5 pr-3.5 text-sm focus:border-emerald-500 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Bisa disesuaikan jika ada potongan BPJS, kasbon, atau bonus tambahan.
                </p>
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
                  onChange={(e) => setSettleDesc(e.target.value)}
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
                  disabled={settleMutation.isPending}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {settleMutation.isPending ? 'Mencatat...' : 'Konfirmasi Gaji Cair'}
                </button>
              </div>
            </form>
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
