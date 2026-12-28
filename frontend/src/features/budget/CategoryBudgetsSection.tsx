import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useToast } from '@/components/feedback/ToastContext';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { apiRequest, ApiError } from '@/lib/api-client';
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type { Category, CategoryBudgetsSummary } from '@/types/api';

interface CategoryBudgetRow {
  category_id: string;
  limit_amount: string;
  warning_threshold_percent: string;
}

interface CategoryBudgetsSectionProps {
  periodId: string;
  variableBudget: number;
}

export function CategoryBudgetsSection({
  periodId,
  variableBudget,
}: CategoryBudgetsSectionProps) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: catData } = useQuery({
    queryKey: queryKeys.categories,
    queryFn: () => apiRequest<{ categories: Category[] }>('/categories'),
  });

  const { data: summary, isLoading } = useQuery({
    queryKey: queryKeys.categoryBudgets(periodId),
    queryFn: () =>
      apiRequest<CategoryBudgetsSummary>(`/budget-periods/${periodId}/category-budgets`),
    enabled: Boolean(periodId),
  });

  const expenseCategories = (catData?.categories ?? []).filter(
    (c) => c.category_type === 'expense' && !c.is_archived,
  );

  const [rows, setRows] = useState<CategoryBudgetRow[]>([]);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (summary) {
      setRows(
        summary.items.map((it) => ({
          category_id: it.category_id,
          limit_amount: String(it.limit_amount),
          warning_threshold_percent: String(it.warning_threshold_percent),
        })),
      );
      setInitialized(true);
    }
  }, [summary]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiRequest<CategoryBudgetsSummary>(`/budget-periods/${periodId}/category-budgets`, {
        method: 'PUT',
        body: JSON.stringify({
          items: rows
            .filter((r) => r.category_id && Number(r.limit_amount) > 0)
            .map((r) => ({
              category_id: r.category_id,
              limit_amount: Math.floor(Number(r.limit_amount)),
              warning_threshold_percent: Math.min(
                100,
                Math.max(1, Math.floor(Number(r.warning_threshold_percent || '80'))),
              ),
            })),
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.categoryBudgets(periodId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.categoryBudgetsRoot });
      toast.success('Anggaran per kategori berhasil disimpan.');
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan anggaran per kategori.');
    },
  });

  const usedCategoryIds = new Set(rows.map((r) => r.category_id));
  const availableToAdd = expenseCategories.filter((c) => !usedCategoryIds.has(c.id));

  const previewTotalLimit = rows.reduce(
    (sum, r) => sum + Math.max(0, Math.floor(Number(r.limit_amount || '0'))),
    0,
  );
  const previewExceedsVariable = previewTotalLimit > 0 && previewTotalLimit > variableBudget;

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Anggaran per Kategori (Subdivisi)</h2>
          <p className="mt-1 text-xs text-slate-500">
            Tetapkan batas belanja per kategori pengeluaran untuk periode ini. Batas ini bersifat
            pemantauan subdivisi dari Variable Budget dan <strong>tidak</strong> mengurangi limit
            harian Anda dua kali.
          </p>
        </div>
        <button
          type="button"
          disabled={availableToAdd.length === 0}
          onClick={() => {
            if (availableToAdd.length === 0) return;
            setRows([
              ...rows,
              {
                category_id: availableToAdd[0].id,
                limit_amount: '500000',
                warning_threshold_percent: '80',
              },
            ]);
          }}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          Tambah Kategori
        </button>
      </div>

      {/* Live Utilization Overview (saved items) */}
      {summary && summary.items.length > 0 && (
        <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">Realisasi Periode Ini</span>
            <span className="text-slate-500">
              Total batas: <strong className="text-slate-900">{formatIDR(summary.total_category_limit)}</strong> / Variable Budget{' '}
              <strong className="text-slate-900">{formatIDR(variableBudget)}</strong>
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {summary.items.map((item) => {
              const barColor =
                item.status === 'exceeded'
                  ? 'bg-rose-500'
                  : item.status === 'warning'
                    ? 'bg-amber-500'
                    : 'bg-emerald-600';
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {item.category_name}
                    </span>
                    {item.status === 'exceeded' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                        <ShieldAlert className="h-3 w-3" /> {item.utilization_percent}%
                      </span>
                    ) : item.status === 'warning' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        <AlertTriangle className="h-3 w-3" /> {item.utilization_percent}%
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" /> {item.utilization_percent}%
                      </span>
                    )}
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${Math.min(100, item.utilization_percent)}%` }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                    <span>Terpakai: {formatIDR(item.actual_spend)}</span>
                    <span>
                      {item.remaining_amount >= 0
                        ? `Sisa: ${formatIDR(item.remaining_amount)}`
                        : `Lebih: ${formatIDR(Math.abs(item.remaining_amount))}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Warning if sum of category budgets exceeds variable budget */}
      {previewExceedsVariable && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p>
            Total batas kategori ({formatIDR(previewTotalLimit)}) melebihi Variable Budget periode
            ini ({formatIDR(variableBudget)}). Sebaiknya sesuaikan agar rencana belanja tetap
            realistis.
          </p>
        </div>
      )}

      {/* Editor form */}
      {isLoading && !initialized ? (
        <p className="text-xs text-slate-500">Memuat anggaran kategori...</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-3"
        >
          {rows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-5 text-center text-xs text-slate-400">
              Belum ada batas kategori. Klik &ldquo;Tambah Kategori&rdquo; untuk mulai memantau
              pos pengeluaran tertentu.
            </p>
          ) : (
            <div className="space-y-2.5">
              {rows.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 items-center gap-2">
                  <select
                    aria-label="Kategori pengeluaran"
                    value={row.category_id}
                    onChange={(e) => {
                      const next = [...rows];
                      next[idx] = { ...row, category_id: e.target.value };
                      setRows(next);
                    }}
                    className="col-span-5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-5"
                  >
                    {expenseCategories
                      .filter((c) => c.id === row.category_id || !usedCategoryIds.has(c.id))
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>

                  <div className="col-span-4 sm:col-span-4">
                    <CurrencyInput
                      aria-label="Batas nominal kategori"
                      required
                      placeholder="1.500.000"
                      value={row.limit_amount}
                      onValueChange={(val) => {
                        const next = [...rows];
                        next[idx] = { ...row, limit_amount: val };
                        setRows(next);
                      }}
                      className="w-full rounded-xl border border-slate-300 pr-2.5 py-2 text-xs"
                    />
                  </div>

                  <div className="col-span-2 flex items-center gap-1">
                    <input
                      aria-label="Ambang peringatan persen"
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      value={row.warning_threshold_percent}
                      onChange={(e) => {
                        const next = [...rows];
                        next[idx] = { ...row, warning_threshold_percent: e.target.value };
                        setRows(next);
                      }}
                      title="Ambang peringatan (%)"
                      className="w-full rounded-xl border border-slate-300 px-2 py-2 text-center text-xs"
                    />
                    <span className="text-[11px] text-slate-400">%</span>
                  </div>

                  <button
                    type="button"
                    aria-label="Hapus batas kategori"
                    onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                    className="col-span-1 flex items-center justify-center rounded-xl border border-slate-200 py-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-slate-500">
              Total batas kategori: <strong className="text-slate-900">{formatIDR(previewTotalLimit)}</strong>
            </span>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saveMutation.isPending ? 'Menyimpan...' : 'Simpan Anggaran Kategori'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
