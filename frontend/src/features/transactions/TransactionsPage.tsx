import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import { formatIDR } from '@/lib/money';
import type { Category, CategoryType, PaymentMethod, Transaction, TransactionListResult } from '@/types/api';

const PAYMENT_METHODS: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'qris', label: 'QRIS' },
  { value: 'e-wallet', label: 'E-Wallet' },
  { value: 'cash', label: 'Tunai (Cash)' },
  { value: 'debit', label: 'Kartu Debit' },
  { value: 'transfer', label: 'Transfer Bank' },
  { value: 'credit', label: 'Kartu Kredit' },
  { value: 'other', label: 'Lainnya' },
];

export function TransactionsPage() {
  const queryClient = useQueryClient();

  const [filterType, setFilterType] = useState<string>('');
  const [page, setPage] = useState(1);

  // Create form state
  const [txType, setTxType] = useState<CategoryType>('expense');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('e-wallet');
  const [description, setDescription] = useState('');
  const [occurredDate, setOccurredDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [countsTowardVariable, setCountsTowardVariable] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: catData } = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiRequest<{ categories: Category[] }>('/categories'),
  });

  const { data: txData, isLoading } = useQuery({
    queryKey: ['transactions', filterType, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), page_size: '15' });
      if (filterType) params.set('type', filterType);
      return apiRequest<TransactionListResult>(`/transactions?${params.toString()}`);
    },
  });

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
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['budget-current'] });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : 'Gagal menyimpan transaksi.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/transactions/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['budget-current'] });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : 'Gagal menghapus transaksi.');
    },
  });

  const filteredCategories = (catData?.categories ?? []).filter((c) => c.category_type === txType);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Transaksi</h1>
        <p className="mt-1 text-sm text-slate-600">
          Catat pemasukan dan pengeluaran Anda. Perubahan otomatis memperbarui sisa budget dan limit harian.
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
            <input
              id="tx-amount"
              type="number"
              min={1}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="50000"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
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
              {filteredCategories.map((c) => (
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

      {/* Filter & List */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Riwayat Transaksi</h2>
          <select
            aria-label="Filter tipe transaksi"
            value={filterType}
            onChange={(e) => {
              setFilterType(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="">Semua Tipe</option>
            <option value="expense">Pengeluaran</option>
            <option value="income">Pemasukan</option>
          </select>
        </div>

        {isLoading ? (
          <p className="py-8 text-center text-sm text-slate-500">Memuat transaksi...</p>
        ) : !txData || txData.items.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">Belum ada transaksi ditemukan.</p>
        ) : (
          <>
            <div className="mt-4 overflow-x-auto">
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
                        {tx.payment_method === 'qris' ? 'QRIS' : tx.payment_method ? tx.payment_method.replace('-', ' ') : '-'}
                      </td>
                      <td
                        className={`whitespace-nowrap py-3 pr-4 text-right font-semibold ${
                          tx.transaction_type === 'income' ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {tx.transaction_type === 'income' ? '+' : '-'}
                        {formatIDR(tx.amount)}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          aria-label="Hapus transaksi"
                          disabled={deleteMutation.isPending}
                          onClick={() => {
                            if (window.confirm('Hapus transaksi ini? Sisa budget dan limit harian akan dihitung ulang.')) {
                              deleteMutation.mutate(tx.id);
                            }
                          }}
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
    </div>
  );
}
