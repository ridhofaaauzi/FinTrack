import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { formatIDR } from '@/lib/money';
import type { CategoryReport, SummaryReport, TrendsReport } from '@/types/api';

export function ReportsPage() {
  const [mode, setMode] = useState<'payday_period' | 'calendar_month'>('payday_period');
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const queryParams = mode === 'calendar_month' ? `mode=calendar_month&month=${month}` : 'mode=payday_period';

  const { data: summary, isLoading: sumLoading } = useQuery({
    queryKey: ['reports', 'summary', mode, month],
    queryFn: () => apiRequest<SummaryReport>(`/reports/summary?${queryParams}`),
    retry: false,
  });

  const { data: byCategory } = useQuery({
    queryKey: ['reports', 'by-category', mode, month],
    queryFn: () => apiRequest<CategoryReport>(`/reports/expenses-by-category?${queryParams}`),
    retry: false,
  });

  const { data: trends } = useQuery({
    queryKey: ['reports', 'trends', mode, month],
    queryFn: () => apiRequest<TrendsReport>(`/reports/trends?granularity=daily&${queryParams}`),
    retry: false,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Laporan Keuangan</h1>
          <p className="mt-1 text-sm text-slate-600">
            Bandingkan ringkasan berdasarkan siklus gajian (payday period) atau bulan kalender.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => setMode('payday_period')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                mode === 'payday_period' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Periode Gajian
            </button>
            <button
              type="button"
              onClick={() => setMode('calendar_month')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                mode === 'calendar_month' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Bulan Kalender
            </button>
          </div>

          {mode === 'calendar_month' && (
            <input
              type="month"
              aria-label="Pilih bulan kalender"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
            />
          )}
        </div>
      </div>

      {sumLoading ? (
        <p className="py-12 text-center text-sm text-slate-500">Memuat laporan...</p>
      ) : !summary ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Laporan belum tersedia. Pastikan jadwal gajian sudah dikonfigurasi.
        </div>
      ) : (
        <>
          <div className="text-xs font-medium text-slate-500">
            Mode aktif:{' '}
            <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 font-semibold text-slate-800">
              {summary.report_mode === 'payday_period' ? 'Periode Gajian' : 'Bulan Kalender'}
            </span>{' '}
            • Rentang: {summary.start_date} s/d {summary.end_date}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs text-slate-500">Total Pemasukan</p>
              <p className="mt-1 text-xl font-bold text-emerald-700">{formatIDR(summary.total_income)}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs text-slate-500">Total Pengeluaran</p>
              <p className="mt-1 text-xl font-bold text-rose-700">{formatIDR(summary.total_expenses)}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs text-slate-500">Pengeluaran Variabel</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{formatIDR(summary.variable_expenses)}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs text-slate-500">Arus Kas Bersih (Net)</p>
              <p className={`mt-1 text-xl font-bold ${summary.net_cash_flow >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {formatIDR(summary.net_cash_flow)}
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-base font-semibold text-slate-900">Pengeluaran per Kategori</h2>
              {!byCategory || byCategory.categories.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">Belum ada pengeluaran pada rentang ini.</p>
              ) : (
                <ul className="mt-4 divide-y divide-slate-100">
                  {byCategory.categories.map((item, i) => (
                    <li key={item.category_id ?? i} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <p className="font-medium text-slate-800">{item.category_name}</p>
                        <p className="text-xs text-slate-500">{item.transaction_count} transaksi</p>
                      </div>
                      <span className="font-semibold text-slate-900">{formatIDR(item.total_amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-base font-semibold text-slate-900">Tren Harian</h2>
              {!trends || trends.points.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">Belum ada data tren harian.</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 text-slate-500">
                        <th className="py-2 pr-3 font-medium">Tanggal</th>
                        <th className="py-2 pr-3 text-right font-medium">Masuk</th>
                        <th className="py-2 pr-3 text-right font-medium">Keluar</th>
                        <th className="py-2 text-right font-medium">Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {trends.points.map((pt) => (
                        <tr key={pt.date}>
                          <td className="py-2 pr-3 font-medium text-slate-700">{pt.date}</td>
                          <td className="py-2 pr-3 text-right text-emerald-700">{formatIDR(pt.total_income)}</td>
                          <td className="py-2 pr-3 text-right text-rose-700">{formatIDR(pt.total_expenses)}</td>
                          <td className="py-2 text-right font-semibold text-slate-900">{formatIDR(pt.net_cash_flow)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
