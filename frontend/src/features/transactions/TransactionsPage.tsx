import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, History, Plus, RotateCcw, ScanLine, SlidersHorizontal, Sparkles, Upload, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { PageHeader } from '@/components/layout/PageHeader';
import { useToast } from '@/components/feedback/ToastContext';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { apiRequest, ApiError } from '@/lib/api-client';
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type { Category, CategoryType, PaymentMethod, ScannedReceipt, Transaction, TransactionListResult, WalletsOverview } from '@/types/api';
import { AuditLogModal } from './AuditLogModal';
import { CsvImportModal } from './CsvImportModal';
import { EditTransactionModal } from './EditTransactionModal';
import { exportTransactionsExcel } from './export-excel';
import { ReceiptScanModal } from './ReceiptScanModal';
import { TransactionHistoryList } from './TransactionHistoryList';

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

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function getCurrentYearMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getMonthBounds(ym: string): { from: string; to: string } {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return { from: '', to: '' };
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    from: `${y}-${String(m).padStart(2, '0')}-01`,
    to: `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(ym: string, isEn: boolean): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${(isEn ? MONTHS_EN : MONTHS_ID)[m - 1]} ${y}`;
}

export function TransactionsPage() {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const dateLocale = i18n.language === 'en' ? 'en-US' : 'id-ID';
  const queryClient = useQueryClient();
  const toast = useToast();

  // Filters & pagination
  const [showImportModal, setShowImportModal] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [showScanModal, setShowScanModal] = useState(false);
  const [scanNotice, setScanNotice] = useState<'high' | 'medium' | 'low' | null>(null);

  useEffect(() => {
    if (searchParams.get('scan') === '1') {
      setShowScanModal(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [filterType, setFilterType] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState('');
  const [filterPaymentMethod, setFilterPaymentMethod] = useState('');
  const defaultMonth = getCurrentYearMonth();
  const defaultBounds = getMonthBounds(defaultMonth);
  const [activeMonth, setActiveMonth] = useState<string | null>(defaultMonth);
  const [filterFrom, setFilterFrom] = useState(() => defaultBounds.from);
  const [filterTo, setFilterTo] = useState(() => defaultBounds.to);
  const [sortBy, setSortBy] = useState('occurred_at_desc');
  const [page, setPage] = useState(1);

  const selectMonthFilter = (ym: string) => {
    const b = getMonthBounds(ym);
    setActiveMonth(ym);
    setFilterFrom(b.from);
    setFilterTo(b.to);
    setPage(1);
  };

  const selectAllTime = () => {
    setActiveMonth(null);
    setFilterFrom('');
    setFilterTo('');
    setPage(1);
  };

  // Create form state
  const [txType, setTxType] = useState<CategoryType>('expense');
  const [amount, setAmount] = useState('');
  const [adminFee, setAdminFee] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [walletId, setWalletId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('qris');
  const [description, setDescription] = useState('');
  const [occurredDate, setOccurredDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [countsTowardVariable, setCountsTowardVariable] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  // Edit modal state
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editAdminFee, setEditAdminFee] = useState('');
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

  const { data: walletsOverview } = useQuery({
    queryKey: queryKeys.wallets(false),
    queryFn: () => apiRequest<WalletsOverview>('/wallets'),
    staleTime: 60_000,
    retry: false,
  });
  const activeWallets = walletsOverview?.wallets ?? [];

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
    void queryClient.invalidateQueries({ queryKey: queryKeys.walletsRoot });
  };

  const createMutation = useMutation({
    mutationFn: () => {
      const numAmount = Math.floor(Number(amount));
      const numAdminFee = txType === 'expense' ? Math.max(0, Math.floor(Number(adminFee || '0'))) : 0;
      const isoTime = new Date(`${occurredDate}T12:00:00`).toISOString();
      return apiRequest<{ transaction: Transaction }>('/transactions', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({
          transaction_type: txType,
          amount: numAmount,
          admin_fee: numAdminFee,
          category_id: categoryId || null,
          wallet_id: walletId || null,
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
      setAdminFee('');
      setDescription('');
      setScanNotice(null);
      invalidateFinanceQueries();
      toast.success(t('feedback.txSaved'));
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : t('feedback.txSaveFailed');
      setFormError(msg);
      toast.error(msg);
    },
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editingTx) throw new Error('Transaction not found');
      const numAmount = Math.floor(Number(editAmount));
      const numAdminFee = editingTx.transaction_type === 'expense' ? Math.max(0, Math.floor(Number(editAdminFee || '0'))) : 0;
      const isoTime = new Date(`${editDate}T12:00:00`).toISOString();
      return apiRequest<{ transaction: Transaction }>(`/transactions/${editingTx.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          amount: numAmount,
          admin_fee: numAdminFee,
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
      toast.success(t('feedback.txUpdated'));
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('feedback.txUpdateFailed'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/transactions/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeletingTx(null);
      invalidateFinanceQueries();
      toast.success(t('feedback.txDeleted'));
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('feedback.txDeleteFailed'));
    },
  });

  const openEditModal = (tx: Transaction) => {
    setEditingTx(tx);
    setEditAmount(String(tx.amount));
    setEditAdminFee(tx.admin_fee && tx.admin_fee > 0 ? String(tx.admin_fee) : '');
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
    setActiveMonth(defaultMonth);
    setFilterFrom(defaultBounds.from);
    setFilterTo(defaultBounds.to);
    setSortBy('occurred_at_desc');
    setPage(1);
  };

  const handleExportCSV = async () => {
    setIsExporting(true);
    try {
      const isEn = i18n.language === 'en';
      const exportedCount = await exportTransactionsExcel({
        sortBy,
        filterType,
        filterCategoryId,
        filterPaymentMethod,
        filterFrom,
        filterTo,
        isEn,
        dateLocale,
        t,
      });

      if (exportedCount === 0) {
        toast.info(t('feedback.txNoneToExport'));
        return;
      }

      toast.success(
        isEn
          ? `${exportedCount} transactions exported to styled Excel (.xlsx).`
          : `${exportedCount} transaksi berhasil diekspor ke Excel (.xlsx) berwarna.`,
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('feedback.txExportFailed'));
    } finally {
      setIsExporting(false);
    }
  };

  const hasActiveFilters = Boolean(
    filterType ||
      filterCategoryId ||
      filterPaymentMethod ||
      filterFrom !== defaultBounds.from ||
      filterTo !== defaultBounds.to ||
      sortBy !== 'occurred_at_desc',
  );

  const handleReceiptScanned = (scan: ScannedReceipt) => {
    setFormError(null);
    setTxType(scan.transaction_type);
    setAmount(scan.amount > 0 ? String(scan.amount) : '');
    setAdminFee(scan.transaction_type === 'expense' && scan.admin_fee > 0 ? String(scan.admin_fee) : '');
    setCategoryId(scan.category_id ?? '');
    if (scan.occurred_date) {
      setOccurredDate(scan.occurred_date);
    }
    if (scan.payment_method) {
      setPaymentMethod(scan.payment_method);
    }
    if (scan.description) {
      setDescription(scan.description);
    }
    setScanNotice(scan.confidence);
  };

  const allCategories = catData?.categories ?? [];
  const createCategories = allCategories.filter((c) => c.category_type === txType);
  const editCategories = editingTx ? allCategories.filter((c) => c.category_type === editingTx.transaction_type) : [];
  const filterCategories = filterType ? allCategories.filter((c) => c.category_type === filterType) : allCategories;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('pages.transactionsTitle')}
        description={t('pages.transactionsDesc')}
      />

      {/* Quick Entry Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate();
        }}
        className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">{t('transactions.newTitle')}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowScanModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-[#E6F7EF] px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
            >
              <ScanLine className="h-3.5 w-3.5" />
              {t('transactions.scanReceipt')}
            </button>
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
                {t('common.expense')}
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
                {t('common.income')}
              </button>
            </div>
          </div>
        </div>

        {scanNotice && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            <span className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                {scanNotice === 'low' ? t('transactions.scanLowConfidence') : t('transactions.scanSuccessBanner')}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setScanNotice(null)}
              aria-label={t('common.close')}
              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {formError && (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
            {formError}
          </div>
        )}

        <div className={`mt-4 grid gap-4 sm:grid-cols-2 ${txType === 'expense' ? 'lg:grid-cols-5' : 'lg:grid-cols-3'}`}>
          <div>
            <label htmlFor="tx-amount" className="block text-xs font-medium text-slate-700">
              {t('transactions.amountLabel')}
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

          {txType === 'expense' && (
            <div>
              <label htmlFor="tx-admin-fee" className="block text-xs font-medium text-slate-700">
                {t('transactions.adminFeeLabel')}
              </label>
              <CurrencyInput
                id="tx-admin-fee"
                value={adminFee}
                onValueChange={setAdminFee}
                placeholder="0"
                className="mt-1 w-full rounded-xl border border-slate-300 pr-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="tx-category" className="block text-xs font-medium text-slate-700">
              {t('transactions.categoryLabel')}
            </label>
            <select
              id="tx-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="">-- {t('transactions.selectCategory')} --</option>
              {createCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {activeWallets.length > 0 && (
            <div>
              <label htmlFor="tx-wallet" className="block text-xs font-medium text-slate-700">
                {t('wallets.walletOptionalLabel')}
              </label>
              <select
                id="tx-wallet"
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                <option value="">{t('wallets.noWallet')}</option>
                {activeWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="tx-date" className="block text-xs font-medium text-slate-700">
              {t('common.date')}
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

          {txType === 'expense' && (
            <div>
              <label htmlFor="tx-pm" className="block text-xs font-medium text-slate-700">
                {t('transactions.paymentMethod')}
              </label>
              <select
                id="tx-pm"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm.value} value={pm.value}>
                    {t(`transactions.methods.${pm.value}`, { defaultValue: pm.label })}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <input
            type="text"
            placeholder={t('transactions.descriptionPlaceholder')}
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
              {t('transactions.countsVariable')}
            </label>
          )}

          {txType === 'expense' && Number(amount || 0) > 0 && Number(adminFee || 0) > 0 && (
            <span className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              {t('transactions.totalDeducted')}{' '}
              {formatIDR(Math.floor(Number(amount || 0)) + Math.floor(Number(adminFee || 0)))}
            </span>
          )}

          <button
            type="submit"
            disabled={createMutation.isPending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {createMutation.isPending ? t('common.saving') : t('common.save')}
          </button>
        </div>
      </form>

      {/* Filter Bar & List */}
      <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-slate-900">{t('transactions.historyTitle')}</h2>
            {/* Quick Month Switcher + All Time toggle */}
            <div className="inline-flex items-center gap-1 rounded-xl border border-[#DCEBE4] bg-[#F5FBF8] p-0.5">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => selectMonthFilter(shiftMonth(activeMonth ?? defaultMonth, -1))}
                className="rounded-lg p-1 text-[#5B736B] transition hover:bg-white hover:text-[#132A23]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => selectMonthFilter(activeMonth ?? defaultMonth)}
                className={`min-w-[82px] rounded-lg px-2 py-1 text-center text-xs font-bold transition ${
                  activeMonth
                    ? 'bg-white text-[#132A23] shadow-2xs'
                    : 'text-[#5B736B] hover:text-[#132A23]'
                }`}
              >
                {formatMonthLabel(activeMonth ?? defaultMonth, i18n.language === 'en')}
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => selectMonthFilter(shiftMonth(activeMonth ?? defaultMonth, 1))}
                className="rounded-lg p-1 text-[#5B736B] transition hover:bg-white hover:text-[#132A23]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <span className="h-4 w-px bg-[#DCEBE4]" aria-hidden="true" />
              <button
                type="button"
                onClick={selectAllTime}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  !activeMonth && !filterFrom && !filterTo
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-[#5B736B] hover:bg-white hover:text-[#132A23]'
                }`}
              >
                {t('transactions.allTime')}
              </button>
            </div>
          </div>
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
              {t('transactions.auditLog')}
            </button>
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {t('transactions.importCSV')}
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleExportCSV()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {isExporting ? t('common.processing') : t('transactions.exportCSV')}
            </button>
          </div>
        </div>

        <div className={`mt-3 gap-2.5 sm:grid sm:grid-cols-2 lg:grid-cols-6 ${showMobileFilters ? 'grid grid-cols-1' : 'hidden'}`}>
          <select
            aria-label="Filter type"
            value={filterType}
            onChange={(e) => {
              setFilterType(e.target.value);
              setFilterCategoryId('');
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="">{t('transactions.allTypes')}</option>
            <option value="expense">{t('common.expense')}</option>
            <option value="income">{t('common.income')}</option>
          </select>

          <select
            aria-label="Filter category"
            value={filterCategoryId}
            onChange={(e) => {
              setFilterCategoryId(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="">{t('transactions.allCategories')}</option>
            {filterCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter payment method"
            value={filterPaymentMethod}
            onChange={(e) => {
              setFilterPaymentMethod(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="">{t('common.all')} {t('transactions.colMethod')}</option>
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm.value} value={pm.value}>
                {pm.label}
              </option>
            ))}
          </select>

          <input
            type="date"
            aria-label="From date"
            value={filterFrom}
            onChange={(e) => {
              setActiveMonth(null);
              setFilterFrom(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          />

          <input
            type="date"
            aria-label="To date"
            value={filterTo}
            onChange={(e) => {
              setActiveMonth(null);
              setFilterTo(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          />

          <select
            aria-label="Sort"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {t(`transactions.sort.${opt.value}`, { defaultValue: opt.label })}
              </option>
            ))}
          </select>
        </div>

        <TransactionHistoryList
          txData={txData}
          isLoading={isLoading}
          dateLocale={dateLocale}
          page={page}
          isDeleting={deleteMutation.isPending}
          onEdit={openEditModal}
          onDelete={setDeletingTx}
          onPageChange={setPage}
        />
      </div>

      <EditTransactionModal
        editingTx={editingTx}
        editAmount={editAmount}
        editAdminFee={editAdminFee}
        editDate={editDate}
        editCategoryId={editCategoryId}
        editPaymentMethod={editPaymentMethod}
        editDescription={editDescription}
        editCountsVariable={editCountsVariable}
        editCategories={editCategories}
        paymentMethods={PAYMENT_METHODS}
        isPending={updateMutation.isPending}
        onClose={() => setEditingTx(null)}
        onAmountChange={setEditAmount}
        onAdminFeeChange={setEditAdminFee}
        onDateChange={setEditDate}
        onCategoryChange={setEditCategoryId}
        onPaymentMethodChange={setEditPaymentMethod}
        onDescriptionChange={setEditDescription}
        onCountsVariableChange={setEditCountsVariable}
        onSubmit={() => updateMutation.mutate()}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deletingTx)}
        title={t('transactions.deleteTitle')}
        description={
          deletingTx
            ? t('feedback.txDeleteDesc', {
                name: deletingTx.description || deletingTx.category_name || t('feedback.txNoNote'),
                amount: formatIDR(deletingTx.amount),
              })
            : ''
        }
        confirmLabel={t('transactions.deleteConfirm')}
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

      {/* AI Receipt Scanner Modal */}
      <ReceiptScanModal
        open={showScanModal}
        onClose={() => setShowScanModal(false)}
        onScanned={handleReceiptScanned}
      />
    </div>
  );
}
