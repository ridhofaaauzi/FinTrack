import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, History, Pencil, Plus, RotateCcw, SlidersHorizontal, Trash2, Upload, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { TransactionsSkeleton } from '@/components/feedback/PageSkeleton';
import { useToast } from '@/components/feedback/ToastContext';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { apiRequest, ApiError } from '@/lib/api-client';
import { downloadCSVRows, formatIDRForCSV, type CSVCell } from '@/lib/csv';
import { formatIDR } from '@/lib/money';
import type { Category, CategoryType, PaymentMethod, Transaction, TransactionListResult } from '@/types/api';
import { AuditLogModal } from './AuditLogModal';
import { CsvImportModal } from './CsvImportModal';

const PAYMENT_METHODS: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'qris', label: 'QRIS' },
  { value: 'e-wallet', label: 'E-Wallet' },
  { value: 'cash', label: 'Tunai (Cash)' },
  { value: 'debit', label: 'Kartu Debit' },
  { value: 'transfer', label: 'Transfer Bank' },
  { value: 'credit', label: 'Kartu Kredit' },
  { value: 'other', label: 'Lainnya' },
];

const SORT_OPTIONS = [
  { value: 'occurred_at_desc', label: 'Terbaru' },
  { value: 'occurred_at_asc', label: 'Terlama' },
  { value: 'amount_desc', label: 'Nominal Terbesar' },
  { value: 'amount_asc', label: 'Nominal Terkecil' },
];

export function TransactionsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();

  // Filters & pagination
  const [showImportModal, setShowImportModal] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [filterType, setFilterType] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState('');
  const [filterPaymentMethod, setFilterPaymentMethod] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [sortBy, setSortBy] = useState('occurred_at_desc');
  const [page, setPage] = useState(1);

  // Create form state
  const [txType, setTxType] = useState<CategoryType>('expense');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('qris');
  const [description, setDescription] = useState('');
  const [occurredDate, setOccurredDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [countsTowardVariable, setCountsTowardVariable] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit modal state
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editPaymentMethod, setEditPaymentMethod] = useState<PaymentMethod>('qris');
  const [editDescription, setEditDescription] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editCountsVariable, setEditCountsVariable] = useState(true);

  // Delete dialog state
  const [deletingTx, setDeletingTx] = useState<Transaction | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const { data: catData } = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiRequest<{ categories: Category[] }>('/categories'),
  });

  const { data: txData, isLoading } = useQuery({
    queryKey: ['transactions', filterType, filterCategoryId, filterPaymentMethod, filterFrom, filterTo, sortBy, page],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        page_size: '15',
        sort: sortBy,
      });
      if (filterType) params.set('type', filterType);
      if (filterCategoryId) params.set('category_id', filterCategoryId);
      if (filterPaymentMethod) params.set('payment_method', filterPaymentMethod);
      if (filterFrom) params.set('from', filterFrom);
      if (filterTo) params.set('to', filterTo);
      return apiRequest<TransactionListResult>(`/transactions?${params.toString()}`);
    },
  });

  const invalidateFinanceQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ['transactions'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['budget-current'] });
    void queryClient.invalidateQueries({ queryKey: ['category-budgets'] });
    void queryClient.invalidateQueries({ queryKey: ['reports'] });
  };

  const createMutation = useMutation({
    mutationFn: () => {
      const numAmount = Math.floor(Number(amount));
      const isoTime = new Date(`${occurredDate}T12:00:00`).toISOString();
      return apiRequest<{ transaction: Transaction }>('/transactions', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({
          transaction_type: txType,
          amount: numAmount,
          category_id: categoryId || null,
          description: description.trim() || null,
          payment_method: txType === 'expense' ? paymentMethod : null,
          occurred_at: isoTime,
          counts_toward_variable_budget: txType === 'expense' ? countsTowardVariable : false,
        }),
      });
    },
    onSuccess: () => {
      setFormError(null);
      setAmount('');
      setDescription('');
      invalidateFinanceQueries();
      toast.success('Transaksi berhasil disimpan.');
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Gagal menyimpan transaksi.';
      setFormError(msg);
      toast.error(msg);
    },
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editingTx) throw new Error('Transaksi tidak ditemukan');
      const numAmount = Math.floor(Number(editAmount));
      const isoTime = new Date(`${editDate}T12:00:00`).toISOString();
      return apiRequest<{ transaction: Transaction }>(`/transactions/${editingTx.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          amount: numAmount,
          category_id: editCategoryId || null,
          clear_category: editCategoryId === '',
          description: editDescription.trim(),
          payment_method: editingTx.transaction_type === 'expense' ? editPaymentMethod : null,
          occurred_at: isoTime,
          counts_toward_variable_budget: editingTx.transaction_type === 'expense' ? editCountsVariable : false,
        }),
      });
    },
    onSuccess: () => {
      setEditingTx(null);
      invalidateFinanceQueries();
      toast.success('Transaksi berhasil diperbarui.');
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui transaksi.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/transactions/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeletingTx(null);
      invalidateFinanceQueries();
      toast.success('Transaksi berhasil dihapus.');
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menghapus transaksi.');
    },
  });

  const openEditModal = (tx: Transaction) => {
    setEditingTx(tx);
    setEditAmount(String(tx.amount));
    setEditCategoryId(tx.category_id ?? '');
    setEditPaymentMethod(tx.payment_method ?? 'qris');
    setEditDescription(tx.description ?? '');
    setEditDate(new Date(tx.occurred_at).toISOString().slice(0, 10));
    setEditCountsVariable(tx.counts_toward_variable_budget);
  };

  const resetFilters = () => {
    setFilterType('');
    setFilterCategoryId('');
    setFilterPaymentMethod('');
    setFilterFrom('');
    setFilterTo('');
    setSortBy('occurred_at_desc');
    setPage(1);
  };

  const handleExportCSV = async () => {
    setIsExporting(true);
    try {
      const allItems: Transaction[] = [];
      let currentPage = 1;
      const maxPages = 10; // Cap at 1,000 rows per export

      while (currentPage <= maxPages) {
        const params = new URLSearchParams({
          page: String(currentPage),
          page_size: '100',
          sort: sortBy,
        });
        if (filterType) params.set('type', filterType);
        if (filterCategoryId) params.set('category_id', filterCategoryId);
        if (filterPaymentMethod) params.set('payment_method', filterPaymentMethod);
        if (filterFrom) params.set('from', filterFrom);
        if (filterTo) params.set('to', filterTo);

        const res = await apiRequest<TransactionListResult>(`/transactions?${params.toString()}`);
        allItems.push(...res.items);
        if (currentPage >= res.total_pages || res.items.length === 0) break;
        currentPage++;
      }

      if (allItems.length === 0) {
        toast.info('Tidak ada transaksi untuk diekspor.');
        return;
      }

      const paymentLabelMap: Record<string, string> = {
        qris: 'QRIS',
        'e-wallet': 'E-Wallet',
        cash: 'Tunai (Cash)',
        debit: 'Kartu Debit',
        transfer: 'Transfer Bank',
        credit: 'Kartu Kredit',
        other: 'Lainnya',
      };

      const totalIncome = allItems
        .filter((tx) => tx.transaction_type === 'income')
        .reduce((sum, tx) => sum + tx.amount, 0);
      const totalExpense = allItems
        .filter((tx) => tx.transaction_type === 'expense')
        .reduce((sum, tx) => sum + tx.amount, 0);
      const netFlow = totalIncome - totalExpense;

      const today = new Date().toISOString().slice(0, 10);
      const activeFilterSummary = [
        filterType ? `Tipe: ${filterType === 'income' ? 'Pemasukan' : 'Pengeluaran'}` : 'Tipe: Semua',
        filterPaymentMethod ? `Metode: ${paymentLabelMap[filterPaymentMethod] ?? filterPaymentMethod}` : null,
        filterFrom || filterTo ? `Rentang: ${filterFrom || '...'} s/d ${filterTo || '...'}` : null,
      ]
        .filter(Boolean)
        .join(' | ');

      const csvRows: CSVCell[][] = [
        ['FINTRACK - REKAP TRANSAKSI KEUANGAN'],
        ['Diekspor pada', new Date().toLocaleString('id-ID')],
        ['Filter Aktif', activeFilterSummary],
        ['Jumlah Transaksi', allItems.length],
        [],
        ['RINGKASAN', 'Nominal (Format Rp)', 'Nominal (Angka)'],
        ['Total Pemasukan', formatIDR(totalIncome), totalIncome],
        ['Total Pengeluaran', formatIDR(totalExpense), totalExpense],
        ['Arus Kas Bersih (Net)', formatIDR(netFlow), netFlow],
        [],
        [
          'No',
          'Tanggal',
          'Tipe',
          'Kategori',
          'Catatan',
          'Metode Bayar',
          'Masuk Variable Budget',
          'Nominal (Format Rp)',
          'Nominal (Angka)',
        ],
        ...allItems.map((tx, idx): CSVCell[] => [
          idx + 1,
          new Date(tx.occurred_at).toLocaleDateString('id-ID'),
          tx.transaction_type === 'income' ? 'Pemasukan' : 'Pengeluaran',
          tx.category_name ?? 'Tanpa Kategori',
          tx.description ?? '-',
          tx.payment_method ? (paymentLabelMap[tx.payment_method] ?? tx.payment_method) : '-',
          tx.transaction_type === 'income' ? '-' : tx.counts_toward_variable_budget ? 'Ya' : 'Tidak',
          formatIDRForCSV(tx.transaction_type === 'income' ? tx.amount : -tx.amount),
          tx.transaction_type === 'income' ? tx.amount : -tx.amount,
        ]),
      ];

      downloadCSVRows(`fintrack-transaksi-${today}.csv`, csvRows);
      toast.success(`${allItems.length} transaksi berhasil diekspor ke CSV.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Gagal mengekspor transaksi.');
    } finally {
      setIsExporting(false);
    }
  };

  const hasActiveFilters = Boolean(
    filterType || filterCategoryId || filterPaymentMethod || filterFrom || filterTo || sortBy !== 'occurred_at_desc',
  );

  const allCategories = catData?.categories ?? [];
  const createCategories = allCategories.filter((c) => c.category_type === txType);
  const editCategories = editingTx ? allCategories.filter((c) => c.category_type === editingTx.transaction_type) : [];
  const filterCategories = filterType ? allCategories.filter((c) => c.category_type === filterType) : allCategories;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Transaksi</h1>
        <p className="mt-1 text-sm text-slate-600">
          Catat, edit, dan filter pemasukan maupun pengeluaran Anda. Perubahan otomatis memperbarui sisa budget dan limit harian.
        </p>
      </div>

      {/* Quick Entry Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate();
        }}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Catat Transaksi Baru</h2>
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setTxType('expense');
                setCategoryId('');
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                txType === 'expense' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Pengeluaran
            </button>
            <button
              type="button"
              onClick={() => {
                setTxType('income');
                setCategoryId('');
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                txType === 'income' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Pemasukan
            </button>
          </div>
        </div>

        {formError && (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
            {formError}
          </div>
        )}

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="tx-amount" className="block text-xs font-medium text-slate-700">
              Nominal (IDR)
            </label>
            <CurrencyInput
              id="tx-amount"
              required
              value={amount}
              onValueChange={setAmount}
              placeholder="50.000"
              className="mt-1 w-full rounded-xl border border-slate-300 pr-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="tx-category" className="block text-xs font-medium text-slate-700">
              Kategori
            </label>
            <select
              id="tx-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="">-- Pilih Kategori --</option>
              {createCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tx-date" className="block text-xs font-medium text-slate-700">
              Tanggal
            </label>
            <input
              id="tx-date"
              type="date"
              required
              value={occurredDate}
              onChange={(e) => setOccurredDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {txType === 'expense' ? (
            <div>
              <label htmlFor="tx-pm" className="block text-xs font-medium text-slate-700">
                Metode Bayar
              </label>
              <select
                id="tx-pm"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm.value} value={pm.value}>
                    {pm.label}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div />
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <input
            type="text"
            placeholder="Catatan (opsional), mis. Makan siang"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="min-w-[220px] flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          />

          {txType === 'expense' && (
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={countsTowardVariable}
                onChange={(e) => setCountsTowardVariable(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600"
              />
              Hitung ke variable budget
            </label>
          )}

          <button
            type="submit"
            disabled={createMutation.isPending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {createMutation.isPending ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </form>

      {/* Filter Bar & List */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="text-base font-semibold text-slate-900">Riwayat Transaksi</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMobileFilters((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold sm:hidden ${
                showMobileFilters || hasActiveFilters
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filter{hasActiveFilters ? ' •' : ''}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAuditModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <History className="h-3.5 w-3.5" />
              Audit
            </button>
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Import
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleExportCSV()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {isExporting ? 'Mengekspor...' : 'Export CSV'}
            </button>
          </div>
        </div>

        <div className={`mt-3 gap-2.5 sm:grid sm:grid-cols-2 lg:grid-cols-6 ${showMobileFilters ? 'grid grid-cols-1' : 'hidden'}`}>
          <select
            aria-label="Filter tipe"
            value={filterType}
            onChange={(e) => {
              setFilterType(e.target.value);
              setFilterCategoryId('');
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="">Semua Tipe</option>
            <option value="expense">Pengeluaran</option>
            <option value="income">Pemasukan</option>
          </select>

          <select
            aria-label="Filter kategori"
            value={filterCategoryId}
            onChange={(e) => {
              setFilterCategoryId(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="">Semua Kategori</option>
            {filterCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter metode bayar"
            value={filterPaymentMethod}
            onChange={(e) => {
              setFilterPaymentMethod(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="">Semua Metode</option>
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm.value} value={pm.value}>
                {pm.label}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="Dari tanggal"
            value={filterFrom}
            onChange={(e) => {
              setFilterFrom(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          />

          <input
            type="date"
            aria-label="Sampai tanggal"
            value={filterTo}
            onChange={(e) => {
              setFilterTo(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          />

          <select
            aria-label="Urutkan"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                Urut: {opt.label}
              </option>
            ))}
          </select>
        </div>

        {isLoading ? (
          <TransactionsSkeleton />
        ) : !txData || txData.items.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">Belum ada transaksi ditemukan.</p>
        ) : (
          <>
            {/* Mobile Card List (no horizontal scroll) */}
            <div className="mt-4 space-y-2.5 sm:hidden">
              {txData.items.map((tx) => (
                <div
                  key={tx.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {tx.description || tx.category_name || '-'}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {tx.category_name ?? 'Tanpa Kategori'} •{' '}
                        {new Date(tx.occurred_at).toLocaleDateString('id-ID')}
                        {tx.payment_method
                          ? ` • ${tx.payment_method === 'qris' ? 'QRIS' : tx.payment_method.replace('-', ' ')}`
                          : ''}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-sm font-bold ${
                        tx.transaction_type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {tx.transaction_type === 'income' ? '+' : '-'}
                      {formatIDR(tx.amount)}
                    </span>
                  </div>
                  <div className="mt-2.5 flex justify-end gap-2 border-t border-slate-200/60 pt-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(tx)}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-slate-600 shadow-2xs ring-1 ring-slate-200"
                    >
                      <Pencil className="h-3 w-3" /> Edit
                    </button>
                    <button
                      type="button"
                      disabled={deleteMutation.isPending}
                      onClick={() => setDeletingTx(tx)}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-rose-600 shadow-2xs ring-1 ring-rose-200 disabled:opacity-40"
                    >
                      <Trash2 className="h-3 w-3" /> Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="mt-4 hidden overflow-x-auto sm:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Tanggal</th>
                    <th className="py-2.5 pr-4 font-medium">Kategori & Catatan</th>
                    <th className="py-2.5 pr-4 font-medium">Metode</th>
                    <th className="py-2.5 pr-4 text-right font-medium">Nominal</th>
                    <th className="py-2.5 text-right font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {txData.items.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap py-3 pr-4 text-xs text-slate-600">
                        {new Date(tx.occurred_at).toLocaleDateString('id-ID')}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-slate-900">{tx.description || tx.category_name || '-'}</p>
                        <p className="text-xs text-slate-500">{tx.category_name ?? 'Tanpa Kategori'}</p>
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 text-xs text-slate-600">
                        {tx.payment_method === 'qris'
                          ? 'QRIS'
                          : tx.payment_method
                            ? tx.payment_method.replace('-', ' ')
                            : '-'}
                      </td>
                      <td
                        className={`whitespace-nowrap py-3 pr-4 text-right font-semibold ${
                          tx.transaction_type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {tx.transaction_type === 'income' ? '+' : '-'}
                        {formatIDR(tx.amount)}
                      </td>
                      <td className="whitespace-nowrap py-3 text-right">
                        <button
                          type="button"
                          aria-label="Edit transaksi"
                          onClick={() => openEditModal(tx)}
                          className="mr-1 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Hapus transaksi"
                          disabled={deleteMutation.isPending}
                          onClick={() => setDeletingTx(tx)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {txData.total_pages > 1 && (
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-600">
                <span>
                  Halaman {txData.page} dari {txData.total_pages} ({txData.total_items} transaksi)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={page >= txData.total_pages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Edit Transaction Modal */}
      {editingTx && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-tx-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateMutation.mutate();
            }}
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 id="edit-tx-title" className="text-base font-semibold text-slate-900">
                Edit Transaksi ({editingTx.transaction_type === 'income' ? 'Pemasukan' : 'Pengeluaran'})
              </h3>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setEditingTx(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-amount" className="block text-xs font-medium text-slate-700">
                  Nominal (IDR)
                </label>
                <input
                  id="edit-amount"
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-date" className="block text-xs font-medium text-slate-700">
                  Tanggal
                </label>
                <input
                  id="edit-date"
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-category" className="block text-xs font-medium text-slate-700">
                  Kategori
                </label>
                <select
                  id="edit-category"
                  value={editCategoryId}
                  onChange={(e) => setEditCategoryId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                >
                  <option value="">-- Tanpa Kategori --</option>
                  {editCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {editingTx.transaction_type === 'expense' && (
                <div>
                  <label htmlFor="edit-pm" className="block text-xs font-medium text-slate-700">
                    Metode Bayar
                  </label>
                  <select
                    id="edit-pm"
                    value={editPaymentMethod}
                    onChange={(e) => setEditPaymentMethod(e.target.value as PaymentMethod)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm.value} value={pm.value}>
                        {pm.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="mt-4">
              <label htmlFor="edit-desc" className="block text-xs font-medium text-slate-700">
                Catatan
              </label>
              <input
                id="edit-desc"
                type="text"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {editingTx.transaction_type === 'expense' && (
              <label className="mt-3 flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={editCountsVariable}
                  onChange={(e) => setEditCountsVariable(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600"
                />
                Hitung ke variable budget
              </label>
            )}

            <div className="mt-6 flex justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={updateMutation.isPending}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {updateMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deletingTx)}
        title="Hapus Transaksi?"
        description={
          deletingTx
            ? `Transaksi "${deletingTx.description || deletingTx.category_name || 'Tanpa catatan'}" sebesar ${formatIDR(deletingTx.amount)} akan dihapus dan sisa budget akan dihitung ulang.`
            : ''
        }
        confirmLabel="Ya, Hapus"
        isLoading={deleteMutation.isPending}
        onCancel={() => setDeletingTx(null)}
        onConfirm={() => {
          if (deletingTx) deleteMutation.mutate(deletingTx.id);
        }}
      />

      {/* CSV Import Modal */}
      <CsvImportModal
        open={showImportModal}
        categories={allCategories}
        onClose={() => setShowImportModal(false)}
        onSuccess={() => invalidateFinanceQueries()}
      />

      {/* Transaction Audit Log Modal */}
      <AuditLogModal
        open={showAuditModal}
        onClose={() => setShowAuditModal(false)}
      />
    </div>
  );
}
