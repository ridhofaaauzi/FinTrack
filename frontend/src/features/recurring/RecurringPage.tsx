import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { useToast } from '@/components/feedback/ToastContext';
import { apiRequest, ApiError } from '@/lib/api-client';
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type {
  Category,
  CategoryType,
  PaymentMethod,
  ProcessDueResult,
  RecurringFrequency,
  RecurringGeneratedResult,
  RecurringTemplate,
} from '@/types/api';

const FREQ_LABELS: Record<RecurringFrequency, string> = {
  monthly: 'Bulanan',
  weekly: 'Mingguan',
  biweekly: '2 Mingguan',
};

const PAYMENT_OPTIONS: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'transfer', label: 'Transfer Bank' },
  { value: 'qris', label: 'QRIS' },
  { value: 'debit', label: 'Kartu Debit' },
  { value: 'e-wallet', label: 'E-Wallet' },
  { value: 'cash', label: 'Tunai' },
  { value: 'credit', label: 'Kartu Kredit' },
  { value: 'other', label: 'Lainnya' },
];

function todayISODate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function RecurringPage() {
  const queryClient = useQueryClient();
  const toast = useToast();

  // Modal state (shared for create & edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTpl, setEditingTpl] = useState<RecurringTemplate | null>(null);
  const [txType, setTxType] = useState<CategoryType>('expense');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('transfer');
  const [countsTowardVariable, setCountsTowardVariable] = useState(false);
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [dayOfMonth, setDayOfMonth] = useState('25');
  const [nextRunDate, setNextRunDate] = useState(todayISODate());

  const [deletingTpl, setDeletingTpl] = useState<RecurringTemplate | null>(null);

  const { data: tplData, isLoading } = useQuery({
    queryKey: queryKeys.recurringTemplates,
    queryFn: () => apiRequest<{ templates: RecurringTemplate[] }>('/recurring-templates'),
  });

  const { data: catData } = useQuery({
    queryKey: queryKeys.categories,
    queryFn: () => apiRequest<{ categories: Category[] }>('/categories'),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.recurringTemplates });
    void queryClient.invalidateQueries({ queryKey: queryKeys.transactionsRoot });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
    void queryClient.invalidateQueries({ queryKey: queryKeys.budgetCurrent });
    void queryClient.invalidateQueries({ queryKey: queryKeys.categoryBudgetsRoot });
    void queryClient.invalidateQueries({ queryKey: queryKeys.reportsRoot });
  };

  const openCreateModal = () => {
    setEditingTpl(null);
    setTxType('expense');
    setDescription('');
    setAmount('');
    setCategoryId('');
    setPaymentMethod('transfer');
    setCountsTowardVariable(false);
    setFrequency('monthly');
    setDayOfMonth(String(new Date().getDate()));
    setNextRunDate(todayISODate());
    setModalOpen(true);
  };

  const openEditModal = (tpl: RecurringTemplate) => {
    setEditingTpl(tpl);
    setTxType(tpl.transaction_type);
    setDescription(tpl.description);
    setAmount(String(tpl.amount));
    setCategoryId(tpl.category_id ?? '');
    setPaymentMethod(tpl.payment_method ?? 'transfer');
    setCountsTowardVariable(tpl.counts_toward_variable_budget);
    setFrequency(tpl.frequency);
    setDayOfMonth(tpl.day_of_month ? String(tpl.day_of_month) : '1');
    setNextRunDate(tpl.next_run_date);
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload: Record<string, unknown> = {
        category_id: categoryId || null,
        amount: Math.floor(Number(amount)),
        description: description.trim(),
        payment_method: txType === 'expense' ? paymentMethod : null,
        counts_toward_variable_budget: txType === 'expense' ? countsTowardVariable : false,
        frequency,
        day_of_month: frequency === 'monthly' ? Math.min(31, Math.max(1, Number(dayOfMonth || '1'))) : null,
        next_run_date: nextRunDate,
      };
      if (editingTpl) {
        return apiRequest<{ template: RecurringTemplate }>(
          `/recurring-templates/${editingTpl.id}`,
          { method: 'PATCH', body: JSON.stringify(payload) },
        );
      }
      return apiRequest<{ template: RecurringTemplate }>('/recurring-templates', {
        method: 'POST',
        body: JSON.stringify({ ...payload, transaction_type: txType }),
      });
    },
    onSuccess: () => {
      setModalOpen(false);
      invalidateAll();
      toast.success(
        editingTpl
          ? 'Template transaksi rutin berhasil diperbarui.'
          : 'Template transaksi rutin baru berhasil dibuat.',
      );
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan template.');
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (tpl: RecurringTemplate) =>
      apiRequest<{ template: RecurringTemplate }>(`/recurring-templates/${tpl.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !tpl.is_active }),
      }),
    onSuccess: (_, tpl) => {
      invalidateAll();
      toast.success(tpl.is_active ? 'Template dijeda.' : 'Template diaktifkan kembali.');
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal mengubah status template.');
    },
  });

  const generateNowMutation = useMutation({
    mutationFn: (tplId: string) =>
      apiRequest<RecurringGeneratedResult>(`/recurring-templates/${tplId}/generate-now`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      invalidateAll();
      if (res.already_exists) {
        toast.info(`Transaksi untuk jadwal ${res.scheduled_date} sudah tercatat sebelumnya. Jadwal dimajukan.`);
      } else {
        toast.success(
          `Transaksi "${res.template.description}" (${res.scheduled_date}) berhasil dicatat!`,
        );
      }
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal mencatat transaksi rutin.');
    },
  });

  const processDueMutation = useMutation({
    mutationFn: () =>
      apiRequest<ProcessDueResult>('/recurring-templates/process-due', { method: 'POST' }),
    onSuccess: (res) => {
      invalidateAll();
      if (res.processed_count === 0) {
        toast.info('Tidak ada transaksi rutin yang jatuh tempo hari ini.');
      } else {
        toast.success(`${res.processed_count} transaksi rutin jatuh tempo berhasil diproses!`);
      }
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal memproses transaksi jatuh tempo.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<void>(`/recurring-templates/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeletingTpl(null);
      invalidateAll();
      toast.success('Template transaksi rutin berhasil dihapus.');
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menghapus template.');
    },
  });

  const templates = tplData?.templates ?? [];
  const today = todayISODate();
  const dueCount = templates.filter((t) => t.is_active && t.next_run_date <= today).length;
  const filteredCategories = (catData?.categories ?? []).filter(
    (c) => c.category_type === txType && !c.is_archived,
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Transaksi Rutin</h1>
          <p className="mt-1 text-sm text-slate-500">
            Kelola pemasukan rutin (gaji) dan tagihan tetap (kos, listrik, internet) tanpa input
            berulang, dijaga anti-duplikasi per tanggal jadwal.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dueCount > 0 && (
            <button
              type="button"
              disabled={processDueMutation.isPending}
              onClick={() => processDueMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-amber-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${processDueMutation.isPending ? 'animate-spin' : ''}`} />
              Proses Jatuh Tempo ({dueCount})
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Template Baru
          </button>
        </div>
      </div>

      {/* Templates List */}
      {isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Memuat template transaksi rutin...
        </div>
      ) : templates.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <Repeat className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            Belum ada template transaksi rutin
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Tambahkan jadwal Gaji bulanan, Bayar Kos, Internet, atau langganan rutin agar tinggal
            1 klik catat saat jatuh tempo.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Buat Template Pertama
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {templates.map((tpl) => {
            const isIncome = tpl.transaction_type === 'income';
            const isDue = tpl.is_active && tpl.next_run_date <= today;
            return (
              <div
                key={tpl.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-xs ${
                  !tpl.is_active
                    ? 'border-slate-200 opacity-70'
                    : isDue
                      ? 'border-amber-300 bg-amber-50/20'
                      : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-lg px-2 py-0.5 text-xs font-semibold ${
                          isIncome
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {isIncome ? 'Pemasukan' : 'Pengeluaran'}
                      </span>
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {FREQ_LABELS[tpl.frequency]}
                        {tpl.frequency === 'monthly' && tpl.day_of_month
                          ? ` (tgl ${tpl.day_of_month})`
                          : ''}
                      </span>
                      {tpl.category_name && (
                        <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                          {tpl.category_name}
                        </span>
                      )}
                    </div>
                    {!tpl.is_active ? (
                      <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                        Dijeda
                      </span>
                    ) : isDue ? (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        Jatuh Tempo
                      </span>
                    ) : null}
                  </div>

                  <h3 className="mt-3 text-base font-bold text-slate-900">{tpl.description}</h3>
                  <p
                    className={`mt-1 text-xl font-extrabold ${
                      isIncome ? 'text-emerald-700' : 'text-slate-900'
                    }`}
                  >
                    {isIncome ? '+' : '-'}
                    {formatIDR(tpl.amount)}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="h-3.5 w-3.5" />
                      Jadwal berikutnya: <strong className="text-slate-700">{tpl.next_run_date}</strong>
                    </span>
                    {tpl.generated_count > 0 && (
                      <span>
                        Tercatat {tpl.generated_count}x
                        {tpl.last_generated_date ? ` (terakhir ${tpl.last_generated_date})` : ''}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  {tpl.is_active && (
                    <button
                      type="button"
                      disabled={generateNowMutation.isPending}
                      onClick={() => generateNowMutation.mutate(tpl.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Catat Sekarang
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditModal(tpl)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleActiveMutation.mutate(tpl)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    {tpl.is_active ? (
                      <>
                        <Pause className="h-3.5 w-3.5" /> Jeda
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" /> Aktifkan
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingTpl(tpl)}
                    aria-label="Hapus template"
                    className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingTpl ? 'Edit Template Rutin' : 'Buat Template Rutin Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              className="mt-4 space-y-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate();
              }}
            >
              {!editingTpl && (
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('expense');
                      setCategoryId('');
                    }}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      txType === 'expense'
                        ? 'bg-white text-rose-700 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Pengeluaran Rutin
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('income');
                      setCategoryId('');
                    }}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      txType === 'income'
                        ? 'bg-white text-emerald-700 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Pemasukan Rutin
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700">Deskripsi</label>
                <input
                  type="text"
                  required
                  maxLength={255}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Contoh: Gaji Bulanan, Bayar Kos, Internet"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Nominal (IDR)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    step={1}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="1200000"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Kategori</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  >
                    <option value="">-- Opsional --</option>
                    {filteredCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {txType === 'expense' && (
                <div className="grid grid-cols-2 items-center gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Metode Pembayaran
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    >
                      {PAYMENT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="mt-4 flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={countsTowardVariable}
                      onChange={(e) => setCountsTowardVariable(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    Potong Variable Budget
                  </label>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Frekuensi</label>
                  <select
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  >
                    <option value="monthly">Bulanan</option>
                    <option value="weekly">Mingguan</option>
                    <option value="biweekly">2 Mingguan</option>
                  </select>
                </div>
                {frequency === 'monthly' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Tanggal (1–31)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      step={1}
                      value={dayOfMonth}
                      onChange={(e) => setDayOfMonth(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Jadwal Eksekusi Berikutnya
                </label>
                <input
                  type="date"
                  required
                  value={nextRunDate}
                  onChange={(e) => setNextRunDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saveMutation.isPending ? 'Menyimpan...' : 'Simpan Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingTpl)}
        title="Hapus Template Rutin?"
        description={`Template "${deletingTpl?.description ?? ''}" akan dihapus. Transaksi yang sudah pernah tercatat sebelumnya tetap aman di riwayat transaksi.`}
        confirmLabel="Hapus"
        isLoading={deleteMutation.isPending}
        onCancel={() => setDeletingTpl(null)}
        onConfirm={() => {
          if (deletingTpl) deleteMutation.mutate(deletingTpl.id);
        }}
      />
    </div>
  );
}
