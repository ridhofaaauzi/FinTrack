import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Plus } from 'lucide-react';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { CategoriesSkeleton } from '@/components/feedback/PageSkeleton';
import { useToast } from '@/components/feedback/ToastContext';
import { apiRequest, ApiError } from '@/lib/api-client';
import type { Category, CategoryType } from '@/types/api';

export function CategoriesPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const [categoryType, setCategoryType] = useState<CategoryType>('expense');
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [archivingCat, setArchivingCat] = useState<Category | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiRequest<{ categories: Category[] }>('/categories'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ category: Category }>('/categories', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), category_type: categoryType }),
      }),
    onSuccess: () => {
      setErrMsg(null);
      setName('');
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
      toast.success('Kategori baru berhasil ditambahkan.');
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Gagal membuat kategori.';
      setErrMsg(msg);
      toast.error(msg);
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiRequest<{ category: Category }>(`/categories/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setErrMsg(null);
      setArchivingCat(null);
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
      toast.success('Kategori berhasil diarsipkan.');
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Gagal mengarsipkan kategori.';
      setErrMsg(msg);
      toast.error(msg);
    },
  });

  const expenseCategories = (data?.categories ?? []).filter((c) => c.category_type === 'expense');
  const incomeCategories = (data?.categories ?? []).filter((c) => c.category_type === 'income');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Kategori Transaksi</h1>
        <p className="mt-1 text-sm text-slate-600">
          Kelola kategori pemasukan dan pengeluaran kustom. Kategori yang diarsip tetap tersimpan untuk riwayat transaksi lama.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) createMutation.mutate();
        }}
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="min-w-[200px] flex-1">
          <label htmlFor="cat-name" className="block text-xs font-medium text-slate-700">
            Nama Kategori Baru
          </label>
          <input
            id="cat-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Contoh: Kopi & Jajan"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="cat-type" className="block text-xs font-medium text-slate-700">
            Tipe
          </label>
          <select
            id="cat-type"
            value={categoryType}
            onChange={(e) => setCategoryType(e.target.value as CategoryType)}
            className="mt-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
          >
            <option value="expense">Pengeluaran</option>
            <option value="income">Pemasukan</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={createMutation.isPending}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <Plus className="h-4 w-4" /> Tambah
        </button>
        {errMsg && <p className="w-full text-xs text-rose-600">{errMsg}</p>}
      </form>

      {isLoading ? (
        <CategoriesSkeleton />
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {[
            { title: 'Kategori Pengeluaran', items: expenseCategories },
            { title: 'Kategori Pemasukan', items: incomeCategories },
          ].map((group) => (
            <section key={group.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="text-base font-semibold text-slate-900">{group.title}</h2>
              <ul className="mt-3 divide-y divide-slate-100">
                {group.items.map((c) => (
                  <li key={c.id} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="font-medium text-slate-800">{c.name}</span>
                    {c.is_default ? (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
                        Bawaan Sistem
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={archiveMutation.isPending}
                        onClick={() => setArchivingCat(c)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                      >
                        <Archive className="h-3.5 w-3.5" /> Arsipkan
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(archivingCat)}
        title="Arsipkan Kategori?"
        description={
          archivingCat
            ? `Kategori "${archivingCat.name}" akan disembunyikan dari pilihan transaksi baru. Riwayat transaksi lama tetap aman.`
            : ''
        }
        confirmLabel="Ya, Arsipkan"
        isLoading={archiveMutation.isPending}
        onCancel={() => setArchivingCat(null)}
        onConfirm={() => {
          if (archivingCat) archiveMutation.mutate(archivingCat.id);
        }}
      />
    </div>
  );
}
