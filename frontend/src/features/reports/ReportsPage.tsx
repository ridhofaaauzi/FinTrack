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
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#132A23]">Laporan Keuangan</h1>
          <p className="mt-1 text-sm text-[#5B736B]">
            Bandingkan ringkasan berdasarkan siklus gajian (payday period) atau bulan kalender.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="grid grid-cols-2 rounded-2xl bg-[#E6F7EF]/80 p-1 sm:inline-flex">
            <button
              type="button"
              onClick={() => setMode('payday_period')}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:py-1.5 ${
                mode === 'payday_period'
                  ? 'bg-white text-[#132A23] shadow-xs'
                  : 'text-[#5B736B] hover:text-[#132A23]'
              }`}
            >
              Periode Gajian
            </button>
            <button
              type="button"
              onClick={() => setMode('calendar_month')}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:py-1.5 ${
                mode === 'calendar_month'
                  ? 'bg-white text-[#132A23] shadow-xs'
                  : 'text-[#5B736B] hover:text-[#132A23]'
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
              className="w-full rounded-2xl border border-[#DCEBE4] bg-white px-3.5 py-2 text-xs font-medium text-[#132A23] sm:w-auto sm:py-1.5"
            />
          )}

          {summary && (
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <button
                type="button"
                onClick={handleExportReportCSV}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#DCEBE4] bg-white px-3.5 py-2 text-xs font-semibold text-[#132A23] transition hover:bg-[#E6F7EF]/60 sm:py-1.5"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
              <button
                type="button"
                onClick={handleExportReportPDF}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#DCEBE4] bg-white px-3.5 py-2 text-xs font-semibold text-[#132A23] transition hover:bg-[#E6F7EF]/60 sm:py-1.5"
              >
                <Printer className="h-3.5 w-3.5" /> Export PDF
              </button>
            </div>
          )}
        </div>
      </div>

      {sumLoading ? (
        <ReportsSkeleton />
      ) : !summary ? (
        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 text-sm text-[#5B736B]">
          Laporan belum tersedia. Pastikan jadwal gajian sudah dikonfigurasi.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#5B736B]">
            <span>Mode aktif:</span>
            <span className="rounded-full bg-[#E6F7EF] px-2.5 py-0.5 font-semibold text-emerald-800">
              {summary.report_mode === 'payday_period' ? 'Periode Gajian' : 'Bulan Kalender'}
            </span>
            <span>• {summary.start_date} s/d {summary.end_date}</span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <div className="min-w-0 rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
              <p className="text-[11px] font-medium text-[#5B736B] sm:text-xs">Total Pemasukan</p>
              <p className="mt-1 truncate text-base font-extrabold text-emerald-700 sm:text-xl">
                {formatIDR(summary.total_income)}
              </p>
            </div>
            <div className="min-w-0 rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
              <p className="text-[11px] font-medium text-[#5B736B] sm:text-xs">Total Pengeluaran</p>
              <p className="mt-1 truncate text-base font-extrabold text-rose-700 sm:text-xl">
                {formatIDR(summary.total_expenses)}
              </p>
            </div>
            <div className="min-w-0 rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
              <p className="text-[11px] font-medium text-[#5B736B] sm:text-xs">Pengeluaran Variabel</p>
              <p className="mt-1 truncate text-base font-extrabold text-[#132A23] sm:text-xl">
                {formatIDR(summary.variable_expenses)}
              </p>
            </div>
            <div className="min-w-0 rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
              <p className="text-[11px] font-medium text-[#5B736B] sm:text-xs">Arus Kas Bersih</p>
              <p
                className={`mt-1 truncate text-base font-extrabold sm:text-xl ${
                  summary.net_cash_flow >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatIDR(summary.net_cash_flow)}
              </p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="min-w-0 rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs sm:p-6">
              <h2 className="text-base font-bold text-[#132A23]">Pengeluaran per Kategori</h2>
              <CategoryDonutChart items={byCategory?.categories ?? []} />
            </section>

            <section className="min-w-0 rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs sm:p-6">
              <h2 className="text-base font-bold text-[#132A23]">Grafik Tren Harian (Masuk vs Keluar)</h2>
              <CashFlowBarChart points={trends?.points ?? []} />
              {trends && trends.points.length > 0 && (
                <>
                  {/* Mobile stacked list (prevents horizontal overflow) */}
                  <div className="mt-4 max-h-64 space-y-2 overflow-y-auto sm:hidden">
                    {trends.points.map((pt) => (
                      <div
                        key={pt.date}
                        className="rounded-2xl border border-[#DCEBE4]/70 bg-[#F5FBF8]/70 px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#132A23]">{pt.date}</span>
                          <span
                            className={`font-bold ${
                              pt.net_cash_flow >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            Net: {formatIDR(pt.net_cash_flow)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-[#5B736B]">
                          <span>
                            Masuk:{' '}
                            <strong className="text-emerald-700">{formatIDR(pt.total_income)}</strong>
                          </span>
                          <span>
                            Keluar:{' '}
                            <strong className="text-rose-700">{formatIDR(pt.total_expenses)}</strong>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop table */}
                  <div className="mt-4 hidden max-h-48 overflow-y-auto overflow-x-auto sm:block">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#DCEBE4]/70 text-[#5B736B]">
                          <th className="py-2 pr-3 font-medium">Tanggal</th>
                          <th className="py-2 pr-3 text-right font-medium">Masuk</th>
                          <th className="py-2 pr-3 text-right font-medium">Keluar</th>
                          <th className="py-2 text-right font-medium">Net</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DCEBE4]/50">
                        {trends.points.map((pt) => (
                          <tr key={pt.date}>
                            <td className="py-2 pr-3 font-medium text-[#132A23]">{pt.date}</td>
                            <td className="py-2 pr-3 text-right text-emerald-700">{formatIDR(pt.total_income)}</td>
                            <td className="py-2 pr-3 text-right text-rose-700">{formatIDR(pt.total_expenses)}</td>
                            <td className="py-2 text-right font-semibold text-[#132A23]">{formatIDR(pt.net_cash_flow)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
