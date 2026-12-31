import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowDownLeft, ArrowUpRight, Download, Printer, Receipt, Scale, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { CashFlowBarChart, CategoryDonutChart } from '@/components/charts/FinanceCharts';
import { ReportsSkeleton } from '@/components/feedback/PageSkeleton';
import { useToast } from '@/components/feedback/ToastContext';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { apiRequest } from '@/lib/api-client';
import { formatIDRForCSV } from '@/lib/csv';
import { formatDisplayDate } from '@/lib/date';
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type { MetricDelta, ReportsOverview } from '@/types/api';

function DeltaBadge({
  delta,
  invertGood = false,
  vsLabel,
  newLabel,
}: {
  delta?: MetricDelta;
  invertGood?: boolean;
  vsLabel: string;
  newLabel: string;
}) {
  if (!delta) return null;
  if (delta.change_percent === null) {
    if (delta.current === 0) return null;
    return (
      <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
        {newLabel}
      </span>
    );
  }
  const pct = delta.change_percent;
  const isUp = pct > 0;
  const isFlat = pct === 0;
  const isGood = isFlat ? null : invertGood ? !isUp : isUp;
  const colorClass =
    isGood === null
      ? 'bg-slate-100 text-slate-600'
      : isGood
        ? 'bg-emerald-50 text-emerald-700'
        : 'bg-rose-50 text-rose-700';

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1">
      <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${colorClass}`}>
        {!isFlat && (isUp ? <TrendingUp className="h-2.5 w-2.5" /> : <TrendingDown className="h-2.5 w-2.5" />)}
        {isUp ? '+' : ''}
        {pct}%
      </span>
      <span className="text-[10px] text-[#5B736B]">{vsLabel}</span>
    </div>
  );
}

export function ReportsPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [mode, setMode] = useState<'payday_period' | 'calendar_month'>('payday_period');
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPDF, setExportingPDF] = useState(false);

  const queryParams = mode === 'calendar_month' ? `mode=calendar_month&month=${month}` : 'mode=payday_period';

  const { data, isLoading: sumLoading } = useQuery({
    queryKey: queryKeys.reportOverview(mode, month),
    queryFn: () => apiRequest<ReportsOverview>(`/reports/overview?granularity=daily&${queryParams}`),
    retry: false,
  });

  const summary = data?.summary;
  const byCategory = data?.expenses_by_category;
  const trends = data?.trends;
  const comparison = data?.comparison;

  const handleExportReportExcel = async () => {
    if (!summary || exportingExcel) return;
    setExportingExcel(true);
    try {
      const { default: writeXlsxFile } = await import('write-excel-file/browser');
      type RowType = import('write-excel-file/browser').Row;

      const modeLabel = summary.report_mode === 'payday_period' ? 'Periode Gajian' : 'Bulan Kalender';
      const points = trends?.points ?? [];
      const categories = byCategory?.categories ?? [];
      const totalCatExpense = byCategory?.total ?? 0;
      const totalCatCount = categories.reduce((sum, c) => sum + c.transaction_count, 0);
      const totalDailyIncome = points.reduce((sum, pt) => sum + pt.total_income, 0);
      const totalDailyExpense = points.reduce((sum, pt) => sum + pt.total_expenses, 0);
      const totalDailyNet = points.reduce((sum, pt) => sum + pt.net_cash_flow, 0);

      const IDR_FORMAT = '"Rp "#,##0;-"Rp "#,##0;"Rp "0';
      const BORDER = { borderColor: '#DCEBE4', borderStyle: 'thin' as const };
      const HEADER_STYLE = {
        fontWeight: 'bold' as const,
        textColor: '#FFFFFF',
        backgroundColor: '#059669',
        alignVertical: 'center' as const,
        height: 22,
        ...BORDER,
      };
      const SECTION_STYLE = {
        fontWeight: 'bold' as const,
        textColor: '#132A23',
        backgroundColor: '#E6F7EF',
        alignVertical: 'center' as const,
        height: 20,
        columnSpan: 4,
      };
      const TOTAL_STYLE = {
        fontWeight: 'bold' as const,
        textColor: '#132A23',
        backgroundColor: '#E6F7EF',
        ...BORDER,
      };

      const rows: RowType[] = [
        [
          {
            value: 'FINTRACK — LAPORAN KEUANGAN',
            type: String,
            fontWeight: 'bold',
            fontSize: 14,
            textColor: '#FFFFFF',
            backgroundColor: '#059669',
            alignVertical: 'center',
            height: 28,
            columnSpan: 4,
          },
        ],
        [
          { value: 'Mode Laporan', type: String, fontWeight: 'bold', textColor: '#5B736B' },
          { value: modeLabel, type: String, textColor: '#132A23', columnSpan: 3 },
        ],
        [
          { value: 'Rentang Tanggal', type: String, fontWeight: 'bold', textColor: '#5B736B' },
          { value: `${summary.start_date} s/d ${summary.end_date}`, type: String, textColor: '#132A23', columnSpan: 3 },
        ],
        [
          { value: 'Diekspor pada', type: String, fontWeight: 'bold', textColor: '#5B736B' },
          { value: new Date().toLocaleString('id-ID'), type: String, textColor: '#132A23', columnSpan: 3 },
        ],
        [],
        // 1. Ringkasan Arus Kas
        [{ value: '1. RINGKASAN ARUS KAS', type: String, ...SECTION_STYLE }],
        [
          { value: 'Keterangan', type: String, align: 'left', ...HEADER_STYLE },
          { value: 'Nominal', type: String, align: 'right', ...HEADER_STYLE },
          { value: '', type: String, ...HEADER_STYLE },
          { value: '', type: String, ...HEADER_STYLE },
        ],
        [
          { value: 'Total Uang Masuk', type: String, textColor: '#132A23', ...BORDER },
          { value: summary.total_income, type: Number, format: IDR_FORMAT, align: 'right', fontWeight: 'bold', textColor: '#047857', ...BORDER },
          { value: '', type: String, ...BORDER },
          { value: '', type: String, ...BORDER },
        ],
        [
          { value: 'Total Uang Keluar', type: String, textColor: '#132A23', backgroundColor: '#F5FBF8', ...BORDER },
          { value: summary.total_expenses, type: Number, format: IDR_FORMAT, align: 'right', fontWeight: 'bold', textColor: '#BE123C', backgroundColor: '#F5FBF8', ...BORDER },
          { value: '', type: String, backgroundColor: '#F5FBF8', ...BORDER },
          { value: '', type: String, backgroundColor: '#F5FBF8', ...BORDER },
        ],
        [
          { value: 'Pengeluaran Variabel', type: String, textColor: '#132A23', ...BORDER },
          { value: summary.variable_expenses, type: Number, format: IDR_FORMAT, align: 'right', fontWeight: 'bold', textColor: '#132A23', ...BORDER },
          { value: '', type: String, ...BORDER },
          { value: '', type: String, ...BORDER },
        ],
        [
          { value: 'Selisih (Arus Kas Bersih)', type: String, fontWeight: 'bold', textColor: '#132A23', backgroundColor: '#E6F7EF', ...BORDER },
          {
            value: summary.net_cash_flow,
            type: Number,
            format: IDR_FORMAT,
            align: 'right',
            fontWeight: 'bold',
            textColor: summary.net_cash_flow >= 0 ? '#047857' : '#BE123C',
            backgroundColor: '#E6F7EF',
            ...BORDER,
          },
          { value: '', type: String, backgroundColor: '#E6F7EF', ...BORDER },
          { value: '', type: String, backgroundColor: '#E6F7EF', ...BORDER },
        ],
        [
          { value: 'Jumlah Transaksi', type: String, textColor: '#132A23', ...BORDER },
          { value: `${summary.transaction_count} transaksi`, type: String, align: 'right', textColor: '#132A23', ...BORDER },
          { value: '', type: String, ...BORDER },
          { value: '', type: String, ...BORDER },
        ],
        [],
        // 2. Rincian Arus Kas Harian
        [{ value: '2. RINCIAN ARUS KAS HARIAN', type: String, ...SECTION_STYLE }],
        [
          { value: 'Tanggal', type: String, align: 'left', ...HEADER_STYLE },
          { value: 'Uang Masuk', type: String, align: 'right', ...HEADER_STYLE },
          { value: 'Uang Keluar', type: String, align: 'right', ...HEADER_STYLE },
          { value: 'Selisih (Net)', type: String, align: 'right', ...HEADER_STYLE },
        ],
        ...points.map((pt, idx): RowType => {
          const bg = idx % 2 === 1 ? '#F5FBF8' : '#FFFFFF';
          return [
            { value: pt.date, type: String, textColor: '#132A23', backgroundColor: bg, ...BORDER },
            { value: pt.total_income, type: Number, format: IDR_FORMAT, align: 'right', textColor: '#047857', backgroundColor: bg, ...BORDER },
            { value: pt.total_expenses, type: Number, format: IDR_FORMAT, align: 'right', textColor: '#BE123C', backgroundColor: bg, ...BORDER },
            {
              value: pt.net_cash_flow,
              type: Number,
              format: IDR_FORMAT,
              align: 'right',
              fontWeight: 'bold',
              textColor: pt.net_cash_flow >= 0 ? '#047857' : '#BE123C',
              backgroundColor: bg,
              ...BORDER,
            },
          ];
        }),
        [
          { value: 'TOTAL', type: String, align: 'left', ...TOTAL_STYLE },
          { value: totalDailyIncome, type: Number, format: IDR_FORMAT, align: 'right', ...TOTAL_STYLE, textColor: '#047857' },
          { value: totalDailyExpense, type: Number, format: IDR_FORMAT, align: 'right', ...TOTAL_STYLE, textColor: '#BE123C' },
          {
            value: totalDailyNet,
            type: Number,
            format: IDR_FORMAT,
            align: 'right',
            ...TOTAL_STYLE,
            textColor: totalDailyNet >= 0 ? '#047857' : '#BE123C',
          },
        ],
        [],
        // 3. Pengeluaran per Kategori
        [{ value: '3. PENGELUARAN PER KATEGORI', type: String, ...SECTION_STYLE }],
        [
          { value: 'Kategori', type: String, align: 'left', ...HEADER_STYLE },
          { value: 'Jumlah Transaksi', type: String, align: 'center', ...HEADER_STYLE },
          { value: 'Porsi (%)', type: String, align: 'right', ...HEADER_STYLE },
          { value: 'Total', type: String, align: 'right', ...HEADER_STYLE },
        ],
        ...categories.map((cat, idx): RowType => {
          const bg = idx % 2 === 1 ? '#F5FBF8' : '#FFFFFF';
          const pct = totalCatExpense > 0 ? Math.round((cat.total_amount / totalCatExpense) * 100) : 0;
          return [
            { value: cat.category_name, type: String, textColor: '#132A23', backgroundColor: bg, ...BORDER },
            { value: cat.transaction_count, type: Number, align: 'center', textColor: '#132A23', backgroundColor: bg, ...BORDER },
            { value: `${pct}%`, type: String, align: 'right', textColor: '#5B736B', backgroundColor: bg, ...BORDER },
            { value: cat.total_amount, type: Number, format: IDR_FORMAT, align: 'right', fontWeight: 'bold', textColor: '#132A23', backgroundColor: bg, ...BORDER },
          ];
        }),
        [
          { value: 'TOTAL', type: String, align: 'left', ...TOTAL_STYLE },
          { value: totalCatCount, type: Number, align: 'center', ...TOTAL_STYLE },
          { value: totalCatExpense > 0 ? '100%' : '0%', type: String, align: 'right', ...TOTAL_STYLE },
          { value: totalCatExpense, type: Number, format: IDR_FORMAT, align: 'right', ...TOTAL_STYLE },
        ],
      ];

      // Auto-calculate generous column widths based on actual content lengths
      const colWidths = [28, 22, 22, 22];
      for (const row of rows) {
        row.forEach((cell, cIdx) => {
          if (!cell || typeof cell !== 'object' || cell instanceof Date || cIdx >= colWidths.length) return;
          if (cell.columnSpan && cell.columnSpan > 1) return;
          const textLen =
            cell.type === Number && cell.format
              ? formatIDRForCSV(Number(cell.value ?? 0)).length + 4
              : String(cell.value ?? '').length + 4;
          if (textLen > colWidths[cIdx]) {
            colWidths[cIdx] = Math.min(42, textLen);
          }
        });
      }

      await writeXlsxFile(
        rows,
        {
          columns: colWidths.map((width) => ({ width })),
          sheet: 'Laporan Keuangan',
        },
        {
          fontFamily: 'Calibri',
          fontSize: 11,
        },
      ).toFile(`fintrack-laporan-${summary.report_mode}-${summary.start_date}_${summary.end_date}.xlsx`);

      toast.success(t('feedback.reportExcelSuccess'));
    } catch {
      toast.error(t('feedback.reportExcelFailed'));
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportReportPDF = async () => {
    if (!summary || exportingPDF) return;
    setExportingPDF(true);
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);

      const modeLabel = summary.report_mode === 'payday_period' ? 'Periode Gajian' : 'Bulan Kalender';
      const points = trends?.points ?? [];
      const categories = byCategory?.categories ?? [];
      const totalCatExpense = byCategory?.total ?? 0;
      const totalCatCount = categories.reduce((sum, c) => sum + c.transaction_count, 0);
      const totalDailyIncome = points.reduce((sum, pt) => sum + pt.total_income, 0);
      const totalDailyExpense = points.reduce((sum, pt) => sum + pt.total_expenses, 0);
      const totalDailyNet = points.reduce((sum, pt) => sum + pt.net_cash_flow, 0);

      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();

      // Header Banner
      doc.setFillColor(5, 150, 105);
      doc.rect(0, 0, pageWidth, 28, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.text('FinTrack — Laporan Keuangan', 14, 13);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text(
        `Mode: ${modeLabel}  |  Periode: ${summary.start_date} s/d ${summary.end_date}  |  Dicetak: ${new Date().toLocaleString('id-ID')}`,
        14,
        21,
      );

      // 1. Ringkasan Arus Kas
      doc.setTextColor(19, 42, 35);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('1. Ringkasan Arus Kas', 14, 38);

      autoTable(doc, {
        startY: 41,
        theme: 'grid',
        head: [[{ content: 'Keterangan', styles: { halign: 'left' } }, { content: 'Nominal', styles: { halign: 'right' } }]],
        body: [
          ['Total Uang Masuk', formatIDRForCSV(summary.total_income)],
          ['Total Uang Keluar', formatIDRForCSV(summary.total_expenses)],
          ['Pengeluaran Variabel', formatIDRForCSV(summary.variable_expenses)],
          ['Selisih (Arus Kas Bersih)', formatIDRForCSV(summary.net_cash_flow)],
          ['Jumlah Transaksi', `${summary.transaction_count} transaksi`],
        ],
        headStyles: { fillColor: [230, 247, 239], textColor: [19, 42, 35], fontStyle: 'bold' },
        styles: { fontSize: 9.5, cellPadding: 3 },
        columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
      });

      const afterSummaryY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 85;

      // 2. Rincian Arus Kas Harian
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('2. Rincian Arus Kas Harian', 14, afterSummaryY + 10);

      autoTable(doc, {
        startY: afterSummaryY + 13,
        theme: 'striped',
        head: [
          [
            { content: 'Tanggal', styles: { halign: 'left' } },
            { content: 'Uang Masuk', styles: { halign: 'right' } },
            { content: 'Uang Keluar', styles: { halign: 'right' } },
            { content: 'Selisih (Net)', styles: { halign: 'right' } },
          ],
        ],
        body:
          points.length > 0
            ? points.map((pt) => [
                pt.date,
                formatIDRForCSV(pt.total_income),
                formatIDRForCSV(pt.total_expenses),
                formatIDRForCSV(pt.net_cash_flow),
              ])
            : [['Belum ada transaksi harian pada periode ini', '-', '-', '-']],
        foot:
          points.length > 0
            ? [
                [
                  { content: 'TOTAL', styles: { halign: 'left' } },
                  { content: formatIDRForCSV(totalDailyIncome), styles: { halign: 'right' } },
                  { content: formatIDRForCSV(totalDailyExpense), styles: { halign: 'right' } },
                  { content: formatIDRForCSV(totalDailyNet), styles: { halign: 'right' } },
                ],
              ]
            : undefined,
        headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontStyle: 'bold' },
        footStyles: { fillColor: [230, 247, 239], textColor: [19, 42, 35], fontStyle: 'bold' },
        styles: { fontSize: 9, cellPadding: 2.8 },
        columnStyles: {
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right', fontStyle: 'bold' },
        },
      });

      const afterDailyY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 140;

      // 3. Pengeluaran per Kategori
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('3. Pengeluaran per Kategori', 14, afterDailyY + 10);

      autoTable(doc, {
        startY: afterDailyY + 13,
        theme: 'striped',
        head: [
          [
            { content: 'Kategori', styles: { halign: 'left' } },
            { content: 'Transaksi', styles: { halign: 'center' } },
            { content: 'Porsi (%)', styles: { halign: 'right' } },
            { content: 'Total', styles: { halign: 'right' } },
          ],
        ],
        body:
          categories.length > 0
            ? categories.map((cat) => {
                const pct = totalCatExpense > 0 ? Math.round((cat.total_amount / totalCatExpense) * 100) : 0;
                return [cat.category_name, String(cat.transaction_count), `${pct}%`, formatIDRForCSV(cat.total_amount)];
              })
            : [['Belum ada pengeluaran pada periode ini', '-', '-', '-']],
        foot:
          categories.length > 0
            ? [
                [
                  { content: 'TOTAL', styles: { halign: 'left' } },
                  { content: String(totalCatCount), styles: { halign: 'center' } },
                  { content: '100%', styles: { halign: 'right' } },
                  { content: formatIDRForCSV(totalCatExpense), styles: { halign: 'right' } },
                ],
              ]
            : undefined,
        headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontStyle: 'bold' },
        footStyles: { fillColor: [230, 247, 239], textColor: [19, 42, 35], fontStyle: 'bold' },
        styles: { fontSize: 9, cellPadding: 2.8 },
        columnStyles: {
          1: { halign: 'center' },
          2: { halign: 'right' },
          3: { halign: 'right', fontStyle: 'bold' },
        },
      });

      doc.save(`fintrack-laporan-${summary.report_mode}-${summary.start_date}_${summary.end_date}.pdf`);
      toast.success(t('feedback.reportPdfSuccess'));
    } catch {
      toast.error(t('feedback.reportPdfFailed'));
    } finally {
      setExportingPDF(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#132A23]">{t('reports.title')}</h1>
          <p className="mt-1 text-sm text-[#5B736B]">{t('reports.subtitle')}</p>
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
              {t('reports.paydayMode')}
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
              {t('reports.calendarMode')}
            </button>
          </div>

          {mode === 'calendar_month' && (
            <input
              type="month"
              aria-label={t('reports.calendarMode')}
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-full rounded-2xl border border-[#DCEBE4] bg-white px-3.5 py-2 text-xs font-medium text-[#132A23] sm:w-auto sm:py-1.5"
            />
          )}

          {summary && (
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <button
                type="button"
                disabled={exportingExcel}
                onClick={() => void handleExportReportExcel()}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#DCEBE4] bg-white px-3.5 py-2 text-xs font-semibold text-[#132A23] transition hover:bg-[#E6F7EF]/60 disabled:opacity-60 sm:py-1.5"
              >
                <Download className="h-3.5 w-3.5" /> {exportingExcel ? t('reports.exportingExcel') : t('reports.exportExcel')}
              </button>
              <button
                type="button"
                disabled={exportingPDF}
                onClick={() => void handleExportReportPDF()}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#DCEBE4] bg-white px-3.5 py-2 text-xs font-semibold text-[#132A23] transition hover:bg-[#E6F7EF]/60 disabled:opacity-60 sm:py-1.5"
              >
                <Printer className="h-3.5 w-3.5" /> {exportingPDF ? t('reports.exportingPDF') : t('reports.exportPDF')}
              </button>
            </div>
          )}
        </div>
      </div>

      {sumLoading ? (
        <ReportsSkeleton />
      ) : !summary ? (
        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 text-sm text-[#5B736B]">
          {t('reports.noDailyData')}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#5B736B]">
            <span>{t('reports.activeMode')}</span>
            <span className="rounded-full bg-[#E6F7EF] px-2.5 py-0.5 font-semibold text-emerald-800">
              {summary.report_mode === 'payday_period' ? t('reports.paydayMode') : t('reports.calendarMode')}
            </span>
            <span>
              • {formatDisplayDate(summary.start_date, i18n.language)} {t('reports.dateRangeSep')}{' '}
              {formatDisplayDate(summary.end_date, i18n.language)}
            </span>
          </div>

          {/* Smart Period Comparison Insight Banner */}
          {comparison?.has_previous_data && (() => {
            const expDelta = comparison.expenses;
            const pctAbs = Math.abs(expDelta.change_percent ?? 0);
            const diffAbs = Math.abs(expDelta.diff);
            const isSaving = expDelta.diff < 0;
            const isHigher = expDelta.diff > 0;

            const topSaver = comparison.categories
              .filter((c) => c.diff < 0)
              .sort((a, b) => a.diff - b.diff)[0];
            const topSpender = comparison.categories
              .filter((c) => c.diff > 0)
              .sort((a, b) => b.diff - a.diff)[0];

            const headline = isSaving
              ? t('reports.insightExpenseDown', { pct: pctAbs, amount: formatIDR(diffAbs) })
              : isHigher
                ? t('reports.insightExpenseUp', { pct: pctAbs, amount: formatIDR(diffAbs) })
                : t('reports.insightExpenseFlat');

            const detail =
              isSaving && topSaver
                ? t('reports.insightTopSaver', {
                    cat: topSaver.category_name,
                    amount: formatIDR(Math.abs(topSaver.diff)),
                  })
                : isHigher && topSpender
                  ? t('reports.insightTopSpender', {
                      cat: topSpender.category_name,
                      amount: formatIDR(topSpender.diff),
                    })
                  : null;

            return (
              <div
                className={`flex items-start gap-3 rounded-3xl border p-4 shadow-xs sm:p-5 ${
                  isSaving
                    ? 'border-emerald-200/90 bg-emerald-50/50'
                    : isHigher
                      ? 'border-amber-200/90 bg-amber-50/50'
                      : 'border-[#DCEBE4] bg-white'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl ${
                    isSaving
                      ? 'bg-emerald-100 text-emerald-700'
                      : isHigher
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-[#E6F7EF] text-emerald-700'
                  }`}
                >
                  <Sparkles className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <p className="text-xs font-bold text-[#132A23]">{t('reports.insightTitle')}</p>
                    <span className="text-[11px] text-[#5B736B]">
                      •{' '}
                      {t('reports.insightPeriodMeta', {
                        start: formatDisplayDate(comparison.previous_start_date, i18n.language),
                        end: formatDisplayDate(comparison.previous_end_date, i18n.language),
                      })}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#132A23] sm:text-sm">
                    {headline} {detail && <span className="font-semibold">{detail}</span>}
                  </p>
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <div className="min-w-0 rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-[#5B736B] sm:text-xs">{t('reports.totalIncome')}</p>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <ArrowDownLeft className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 truncate text-base font-extrabold text-emerald-700 sm:text-xl">
                <AnimatedIDR value={summary.total_income} />
              </p>
              {comparison?.has_previous_data && (
                <DeltaBadge
                  delta={comparison.income}
                  vsLabel={t('reports.vsPrevPeriod')}
                  newLabel={t('reports.newBadge')}
                />
              )}
            </div>

            <div className="min-w-0 rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-[#5B736B] sm:text-xs">{t('reports.totalExpenses')}</p>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 truncate text-base font-extrabold text-rose-700 sm:text-xl">
                <AnimatedIDR value={summary.total_expenses} />
              </p>
              {comparison?.has_previous_data && (
                <DeltaBadge
                  delta={comparison.expenses}
                  invertGood
                  vsLabel={t('reports.vsPrevPeriod')}
                  newLabel={t('reports.newBadge')}
                />
              )}
            </div>

            <div className="min-w-0 rounded-3xl border border-[#DCEBE4]/80 bg-white p-4 shadow-xs sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-[#5B736B] sm:text-xs">{t('reports.variableExpenses')}</p>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <Receipt className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 truncate text-base font-extrabold text-[#132A23] sm:text-xl">
                <AnimatedIDR value={summary.variable_expenses} />
              </p>
              {comparison?.has_previous_data && (
                <DeltaBadge
                  delta={comparison.variable_expenses}
                  invertGood
                  vsLabel={t('reports.vsPrevPeriod')}
                  newLabel={t('reports.newBadge')}
                />
              )}
            </div>

            <div
              className={`min-w-0 rounded-3xl border p-4 shadow-xs sm:p-5 ${
                summary.net_cash_flow >= 0
                  ? 'border-emerald-200/90 bg-emerald-50/40'
                  : 'border-rose-200/90 bg-rose-50/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-medium text-[#5B736B] sm:text-xs">{t('reports.netCashFlow')}</p>
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
                    summary.net_cash_flow >= 0
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  <Scale className="h-3.5 w-3.5" />
                </span>
              </div>
              <p
                className={`mt-2 truncate text-base font-extrabold sm:text-xl ${
                  summary.net_cash_flow >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                <AnimatedIDR value={summary.net_cash_flow} />
              </p>
              {comparison?.has_previous_data ? (
                <DeltaBadge
                  delta={comparison.net_cash_flow}
                  vsLabel={t('reports.vsPrevPeriod')}
                  newLabel={t('reports.newBadge')}
                />
              ) : (
                summary.total_income > 0 && (
                  <p className="mt-1 text-[11px] font-medium text-[#5B736B]">
                    {t('reports.savingsRate', {
                      pct: Math.round((summary.net_cash_flow / summary.total_income) * 100),
                    })}
                  </p>
                )
              )}
            </div>
          </div>

          {/* Category-by-Category Comparison Card */}
          {comparison?.has_previous_data && comparison.categories.length > 0 && (
            <section className="min-w-0 rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#132A23]">
                  {t('reports.categoryCompareTitle')}
                </h2>
                <span className="text-xs font-medium text-[#5B736B]">
                  {t('reports.categoryCompareSub', {
                    start: formatDisplayDate(comparison.previous_start_date, i18n.language),
                    end: formatDisplayDate(comparison.previous_end_date, i18n.language),
                  })}
                </span>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {comparison.categories.slice(0, 6).map((cat) => {
                  const isDown = cat.diff < 0;
                  const isUp = cat.diff > 0;
                  return (
                    <div
                      key={cat.category_id ?? cat.category_name}
                      className="rounded-2xl border border-[#DCEBE4]/80 bg-[#F5FBF8]/60 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-[#132A23]">
                          {cat.category_name}
                        </span>
                        {cat.change_percent === null ? (
                          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                            {t('reports.newBadge')}
                          </span>
                        ) : (
                          <span
                            className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                              isDown
                                ? 'bg-emerald-50 text-emerald-700'
                                : isUp
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {isUp ? '+' : ''}
                            {cat.change_percent}%
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-sm font-extrabold text-[#132A23] tabular-nums">
                        {formatIDR(cat.current)}
                      </p>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-[#5B736B]">
                        <span>
                          {t('reports.prevPeriodShort')} {formatIDR(cat.previous)}
                        </span>
                        <span
                          className={`font-semibold tabular-nums ${
                            isDown ? 'text-emerald-700' : isUp ? 'text-rose-700' : 'text-[#5B736B]'
                          }`}
                        >
                          {isUp ? '+' : ''}
                          {formatIDR(cat.diff)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Full-width Trend Chart so daily bars have full breathing room */}
          <section className="min-w-0 rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs sm:p-6">
            <h2 className="text-base font-bold text-[#132A23]">{t('reports.dailyTrendChart')}</h2>
            <CashFlowBarChart points={trends?.points ?? []} />
          </section>

          {/* Balanced 2-column row: Category Donut + Daily Cash-Flow Table */}
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="min-w-0 rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs sm:p-6">
              <h2 className="text-base font-bold text-[#132A23]">{t('reports.expensesByCategory')}</h2>
              <CategoryDonutChart items={byCategory?.categories ?? []} />
            </section>

            <section className="min-w-0 rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#132A23]">{t('reports.dailyBreakdown')}</h2>
                {trends && trends.points.length > 0 && (
                  <span className="text-xs font-medium text-[#5B736B]">
                    {t('reports.daysRecorded', { count: trends.points.length })}
                  </span>
                )}
              </div>

              {!trends || trends.points.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-[#DCEBE4] bg-[#F5FBF8]/60 px-4 py-8 text-center">
                  <p className="text-sm font-medium text-[#5B736B]">{t('reports.noDailyData')}</p>
                </div>
              ) : (
                <>
                  {/* Mobile stacked list */}
                  <div className="mt-4 max-h-64 space-y-2 overflow-y-auto sm:hidden">
                    {trends.points.map((pt) => (
                      <div
                        key={pt.date}
                        className="rounded-2xl border border-[#DCEBE4]/70 bg-[#F5FBF8]/70 px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#132A23]">{pt.date}</span>
                          <span
                            className={`font-bold tabular-nums ${
                              pt.net_cash_flow >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {t('charts.netLabel')}: {formatIDR(pt.net_cash_flow)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-[#5B736B] tabular-nums">
                          <span>
                            {t('charts.inLabel')}: <strong className="text-emerald-700">{formatIDR(pt.total_income)}</strong>
                          </span>
                          <span>
                            {t('charts.outLabel')}: <strong className="text-rose-700">{formatIDR(pt.total_expenses)}</strong>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop table (overflow-x-hidden prevents NumberFlow/scrollbar artifacts) */}
                  <div className="mt-4 hidden max-h-64 overflow-y-auto overflow-x-hidden sm:block">
                    <table className="w-full table-fixed text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#DCEBE4]/80 text-[#5B736B]">
                          <th className="w-[26%] py-2 pr-2 font-medium">{t('reports.dateCol')}</th>
                          <th className="w-[24%] py-2 pr-2 text-right font-medium">{t('reports.inCol')}</th>
                          <th className="w-[24%] py-2 pr-2 text-right font-medium">{t('reports.outCol')}</th>
                          <th className="w-[26%] py-2 text-right font-medium">{t('reports.netCol')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DCEBE4]/50 tabular-nums">
                        {trends.points.map((pt) => (
                          <tr key={pt.date} className="hover:bg-[#F5FBF8]/70">
                            <td className="truncate py-2.5 pr-2 font-medium text-[#132A23]">{pt.date}</td>
                            <td className="truncate py-2.5 pr-2 text-right text-emerald-700">
                              {formatIDR(pt.total_income)}
                            </td>
                            <td className="truncate py-2.5 pr-2 text-right text-rose-700">
                              {formatIDR(pt.total_expenses)}
                            </td>
                            <td
                              className={`truncate py-2.5 text-right font-semibold ${
                                pt.net_cash_flow >= 0 ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {formatIDR(pt.net_cash_flow)}
                            </td>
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
