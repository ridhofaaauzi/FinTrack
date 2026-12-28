import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import { CashFlowBarChart, CategoryDonutChart } from '@/components/charts/FinanceCharts';
import { ReportsSkeleton } from '@/components/feedback/PageSkeleton';
import { useToast } from '@/components/feedback/ToastContext';
import { apiRequest } from '@/lib/api-client';
import { downloadCSVRows, formatIDRForCSV, type CSVCell } from '@/lib/csv';
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type { ReportsOverview } from '@/types/api';

export function ReportsPage() {
  const toast = useToast();
  const [mode, setMode] = useState<'payday_period' | 'calendar_month'>('payday_period');
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const queryParams = mode === 'calendar_month' ? `mode=calendar_month&month=${month}` : 'mode=payday_period';

  const { data, isLoading: sumLoading } = useQuery({
    queryKey: queryKeys.reportOverview(mode, month),
    queryFn: () => apiRequest<ReportsOverview>(`/reports/overview?granularity=daily&${queryParams}`),
    retry: false,
  });

  const summary = data?.summary;
  const byCategory = data?.expenses_by_category;
  const trends = data?.trends;

  const handleExportReportCSV = () => {
    if (!summary) return;
    const modeLabel = summary.report_mode === 'payday_period' ? 'Periode Gajian' : 'Bulan Kalender';
    const totalCatExpense = byCategory?.total ?? 0;

    const csvRows: CSVCell[][] = [
      ['FINTRACK - LAPORAN KEUANGAN'],
      ['Mode Laporan', modeLabel],
      ['Rentang Tanggal', `${summary.start_date} s/d ${summary.end_date}`],
      ['Diekspor pada', new Date().toLocaleString('id-ID')],
      [],
      ['1. RINGKASAN ARUS KAS', 'Nominal (Format Rp)', 'Nominal (Angka)'],
      ['Total Pemasukan', formatIDRForCSV(summary.total_income), summary.total_income],
      ['Total Pengeluaran', formatIDRForCSV(summary.total_expenses), summary.total_expenses],
      ['Pengeluaran Variabel', formatIDRForCSV(summary.variable_expenses), summary.variable_expenses],
      ['Arus Kas Bersih (Net)', formatIDRForCSV(summary.net_cash_flow), summary.net_cash_flow],
      ['Jumlah Transaksi', `${summary.transaction_count} transaksi`, summary.transaction_count],
      [],
      ['2. PENGELUARAN PER KATEGORI', 'Jumlah Transaksi', 'Porsi (%)', 'Total (Format Rp)', 'Total (Angka)'],
      ...(byCategory?.categories ?? []).map((cat): CSVCell[] => {
        const pct = totalCatExpense > 0 ? Math.round((cat.total_amount / totalCatExpense) * 100) : 0;
        return [cat.category_name, cat.transaction_count, `${pct}%`, formatIDRForCSV(cat.total_amount), cat.total_amount];
      }),
      [],
      ['3. TREN HARIAN', 'Pemasukan (Rp)', 'Pengeluaran (Rp)', 'Net (Rp)', 'Pemasukan (Angka)', 'Pengeluaran (Angka)', 'Net (Angka)'],
      ...(trends?.points ?? []).map((pt): CSVCell[] => [
        pt.date,
        formatIDRForCSV(pt.total_income),
        formatIDRForCSV(pt.total_expenses),
        formatIDRForCSV(pt.net_cash_flow),
        pt.total_income,
        pt.total_expenses,
        pt.net_cash_flow,
      ]),
    ];

    downloadCSVRows(`fintrack-laporan-${summary.report_mode}-${summary.start_date}_${summary.end_date}.csv`, csvRows);
    toast.success('Laporan lengkap berhasil diekspor ke CSV.');
  };

  const escapeHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const handleExportReportPDF = () => {
    if (!summary) return;
    const modeLabel = summary.report_mode === 'payday_period' ? 'Periode Gajian' : 'Bulan Kalender';
    const totalCatExpense = byCategory?.total ?? 0;
    const catRowsHtml = (byCategory?.categories ?? [])
      .map((cat) => {
        const pct = totalCatExpense > 0 ? Math.round((cat.total_amount / totalCatExpense) * 100) : 0;
        return `<tr><td>${escapeHtml(cat.category_name)}</td><td style="text-align:center">${cat.transaction_count}</td><td style="text-align:right">${pct}%</td><td style="text-align:right">${escapeHtml(formatIDR(cat.total_amount))}</td></tr>`;
      })
      .join('');

    const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>FinTrack Laporan ${escapeHtml(summary.start_date)} - ${escapeHtml(summary.end_date)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 28px; font-size: 13px; }
  h1 { margin: 0; font-size: 20px; color: #047857; }
  .meta { color: #475569; margin: 4px 0 20px; font-size: 12px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
  .card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
  .card-label { font-size: 11px; color: #64748b; text-transform: uppercase; }
  .card-val { font-size: 16px; font-weight: 700; margin-top: 4px; }
  h2 { font-size: 15px; margin: 20px 0 10px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: left; }
  th { background: #f8fafc; font-size: 11px; text-transform: uppercase; color: #475569; }
  @media print { body { margin: 12px; } }
</style>
</head>
<body>
  <h1>FinTrack — Laporan Keuangan</h1>
  <p class="meta">Mode: ${escapeHtml(modeLabel)} | Periode: ${escapeHtml(summary.start_date)} s/d ${escapeHtml(summary.end_date)} | Dicetak: ${escapeHtml(new Date().toLocaleString('id-ID'))}</p>
  <div class="grid">
    <div class="card"><div class="card-label">Total Pemasukan</div><div class="card-val">${escapeHtml(formatIDR(summary.total_income))}</div></div>
    <div class="card"><div class="card-label">Total Pengeluaran</div><div class="card-val">${escapeHtml(formatIDR(summary.total_expenses))}</div></div>
    <div class="card"><div class="card-label">Pengeluaran Variabel</div><div class="card-val">${escapeHtml(formatIDR(summary.variable_expenses))}</div></div>
    <div class="card"><div class="card-label">Arus Kas Bersih</div><div class="card-val">${escapeHtml(formatIDR(summary.net_cash_flow))}</div></div>
  </div>
  <h2>Pengeluaran per Kategori (${summary.transaction_count} transaksi)</h2>
  <table>
    <thead><tr><th>Kategori</th><th style="text-align:center">Transaksi</th><th style="text-align:right">Porsi</th><th style="text-align:right">Total</th></tr></thead>
    <tbody>${catRowsHtml || '<tr><td colspan="4" style="text-align:center;color:#64748b">Belum ada pengeluaran pada periode ini.</td></tr>'}</tbody>
  </table>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      toast.error('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
  };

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

          {summary && (
            <>
              <button
                type="button"
                onClick={handleExportReportCSV}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
              <button
                type="button"
                onClick={handleExportReportPDF}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" /> Export PDF
              </button>
            </>
          )}
        </div>
      </div>

      {sumLoading ? (
        <ReportsSkeleton />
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
              <CategoryDonutChart items={byCategory?.categories ?? []} />
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-base font-semibold text-slate-900">Grafik Tren Harian (Masuk vs Keluar)</h2>
              <CashFlowBarChart points={trends?.points ?? []} />
              {trends && trends.points.length > 0 && (
                <div className="mt-4 max-h-48 overflow-y-auto overflow-x-auto">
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
