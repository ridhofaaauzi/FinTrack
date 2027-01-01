import type { TFunction } from 'i18next';
import { apiRequest } from '@/lib/api-client';
import { formatIDRForCSV } from '@/lib/csv';
import { formatIDR } from '@/lib/money';
import type { Transaction, TransactionListResult } from '@/types/api';

export interface ExportTransactionsExcelParams {
  sortBy: string;
  filterType: string;
  filterCategoryId: string;
  filterPaymentMethod: string;
  filterFrom: string;
  filterTo: string;
  isEn: boolean;
  dateLocale: string;
  t: TFunction;
}

/**
 * Fetches filtered transactions (up to 1,000 rows) and downloads a styled FinTrack Excel workbook.
 * Returns the exported row count (0 if no transactions matched).
 */
export async function exportTransactionsExcel({
  sortBy,
  filterType,
  filterCategoryId,
  filterPaymentMethod,
  filterFrom,
  filterTo,
  isEn,
  dateLocale,
  t,
}: ExportTransactionsExcelParams): Promise<number> {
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
    return 0;
  }

  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  type RowType = import('write-excel-file/browser').Row;

  const totalIncome = allItems
    .filter((tx) => tx.transaction_type === 'income')
    .reduce((sum, tx) => sum + tx.amount, 0);
  const totalExpense = allItems.reduce((sum, tx) => {
    if (tx.transaction_type === 'expense') return sum + tx.amount + (tx.admin_fee ?? 0);
    if (tx.transaction_type === 'transfer') return sum + (tx.admin_fee ?? 0);
    return sum;
  }, 0);
  const netFlow = totalIncome - totalExpense;

  const today = new Date().toISOString().slice(0, 10);
  const activeFilterSummary = [
    filterType
      ? `${isEn ? 'Type' : 'Tipe'}: ${filterType === 'income' ? t('common.income') : t('common.expense')}`
      : `${isEn ? 'Type' : 'Tipe'}: ${t('common.all')}`,
    filterPaymentMethod
      ? `${t('transactions.colMethod')}: ${t(`transactions.methods.${filterPaymentMethod}`, { defaultValue: filterPaymentMethod })}`
      : null,
    filterFrom || filterTo ? `${isEn ? 'Range' : 'Rentang'}: ${filterFrom || '...'} - ${filterTo || '...'}` : null,
  ]
    .filter(Boolean)
    .join(' | ');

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
    columnSpan: 7,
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
        value: isEn ? 'FINTRACK — TRANSACTIONS REPORT' : 'FINTRACK — REKAP TRANSAKSI KEUANGAN',
        type: String,
        fontWeight: 'bold',
        fontSize: 14,
        textColor: '#FFFFFF',
        backgroundColor: '#059669',
        alignVertical: 'center',
        height: 28,
        columnSpan: 7,
      },
    ],
    [
      { value: isEn ? 'Exported at' : 'Diekspor pada', type: String, fontWeight: 'bold', textColor: '#5B736B', columnSpan: 2 },
      null,
      { value: new Date().toLocaleString(dateLocale), type: String, textColor: '#132A23', columnSpan: 5 },
    ],
    [
      { value: isEn ? 'Active Filters' : 'Filter Aktif', type: String, fontWeight: 'bold', textColor: '#5B736B', columnSpan: 2 },
      null,
      { value: activeFilterSummary, type: String, textColor: '#132A23', columnSpan: 5 },
    ],
    [
      { value: isEn ? 'Total Transactions' : 'Jumlah Transaksi', type: String, fontWeight: 'bold', textColor: '#5B736B', columnSpan: 2 },
      null,
      { value: allItems.length, type: Number, align: 'left', textColor: '#132A23', columnSpan: 5 },
    ],
    [],
    [{ value: isEn ? '1. CASH FLOW SUMMARY' : '1. RINGKASAN ARUS KAS', type: String, ...SECTION_STYLE }],
    [
      { value: isEn ? 'Metric' : 'Keterangan', type: String, align: 'left', ...HEADER_STYLE, columnSpan: 4 },
      null,
      null,
      null,
      { value: isEn ? 'Amount' : 'Nominal', type: String, align: 'right', ...HEADER_STYLE, columnSpan: 3 },
    ],
    [
      { value: isEn ? 'Total Income' : 'Total Pemasukan', type: String, textColor: '#132A23', ...BORDER, columnSpan: 4 },
      null,
      null,
      null,
      { value: totalIncome, type: Number, format: IDR_FORMAT, align: 'right', fontWeight: 'bold', textColor: '#047857', ...BORDER, columnSpan: 3 },
    ],
    [
      { value: isEn ? 'Total Expenses' : 'Total Pengeluaran', type: String, textColor: '#132A23', backgroundColor: '#F5FBF8', ...BORDER, columnSpan: 4 },
      null,
      null,
      null,
      { value: totalExpense, type: Number, format: IDR_FORMAT, align: 'right', fontWeight: 'bold', textColor: '#BE123C', backgroundColor: '#F5FBF8', ...BORDER, columnSpan: 3 },
    ],
    [
      { value: isEn ? 'Net Cash Flow' : 'Selisih (Arus Kas Bersih)', type: String, fontWeight: 'bold', textColor: '#132A23', backgroundColor: '#E6F7EF', ...BORDER, columnSpan: 4 },
      null,
      null,
      null,
      {
        value: netFlow,
        type: Number,
        format: IDR_FORMAT,
        align: 'right',
        fontWeight: 'bold',
        textColor: netFlow >= 0 ? '#047857' : '#BE123C',
        backgroundColor: '#E6F7EF',
        ...BORDER,
        columnSpan: 3,
      },
    ],
    [],
    [{ value: isEn ? '2. TRANSACTION DETAILS' : '2. RINCIAN TRANSAKSI', type: String, ...SECTION_STYLE }],
    [
      { value: 'No', type: String, align: 'center', ...HEADER_STYLE },
      { value: t('common.date'), type: String, align: 'left', ...HEADER_STYLE },
      { value: isEn ? 'Type' : 'Tipe', type: String, align: 'center', ...HEADER_STYLE },
      { value: t('common.category'), type: String, align: 'left', ...HEADER_STYLE },
      { value: t('common.note'), type: String, align: 'left', ...HEADER_STYLE },
      { value: t('transactions.colMethod'), type: String, align: 'left', ...HEADER_STYLE },
      { value: t('transactions.colAmount'), type: String, align: 'right', ...HEADER_STYLE },
    ],
    ...allItems.map((tx, idx): RowType => {
      const bg = idx % 2 === 1 ? '#F5FBF8' : '#FFFFFF';
      const isInc = tx.transaction_type === 'income';
      const isTransfer = tx.transaction_type === 'transfer';
      const isAdj = tx.transaction_type === 'adjustment';
      const fee = isInc || isAdj ? 0 : (tx.admin_fee ?? 0);
      const totalVal = tx.amount + fee;
      const signedAmount = isInc
        ? totalVal
        : isTransfer
          ? -fee
          : isAdj
            ? tx.adjustment_direction === 'in'
              ? tx.amount
              : -tx.amount
            : -totalVal;
      const typeLabel = isInc
        ? t('common.income')
        : isTransfer
          ? t('wallets.transferLabel')
          : isAdj
            ? t('wallets.adjustmentLabel')
            : t('common.expense');
      const typeColor = isInc ? '#047857' : isTransfer ? '#0369A1' : isAdj ? '#B45309' : '#BE123C';
      const categoryLabel = isTransfer
        ? `${tx.wallet_name ?? '-'} → ${tx.destination_wallet_name ?? '-'}`
        : isAdj
          ? (tx.wallet_name ?? t('wallets.adjustmentLabel'))
          : (tx.category_name ?? t('common.noCategory'));
      const noteText =
        fee > 0
          ? `${tx.description ? `${tx.description} ` : ''}(${t('transactions.inclAdminFee', { fee: formatIDR(fee) })})`
          : (tx.description ?? '-');
      return [
        { value: idx + 1, type: Number, align: 'center', textColor: '#5B736B', backgroundColor: bg, ...BORDER },
        { value: new Date(tx.occurred_at).toLocaleDateString(dateLocale), type: String, textColor: '#132A23', backgroundColor: bg, ...BORDER },
        {
          value: typeLabel,
          type: String,
          align: 'center',
          fontWeight: 'bold',
          textColor: typeColor,
          backgroundColor: bg,
          ...BORDER,
        },
        { value: categoryLabel, type: String, textColor: '#132A23', backgroundColor: bg, ...BORDER },
        { value: noteText, type: String, textColor: '#132A23', backgroundColor: bg, ...BORDER },
        {
          value: isTransfer
            ? t('wallets.transferLabel')
            : isAdj
              ? t('wallets.adjustmentLabel')
              : tx.payment_method
                ? t(`transactions.methods.${tx.payment_method}`, { defaultValue: tx.payment_method })
                : '-',
          type: String,
          textColor: '#5B736B',
          backgroundColor: bg,
          ...BORDER,
        },
        {
          value: signedAmount,
          type: Number,
          format: IDR_FORMAT,
          align: 'right',
          fontWeight: 'bold',
          textColor: typeColor,
          backgroundColor: bg,
          ...BORDER,
        },
      ];
    }),
    [
      { value: 'TOTAL', type: String, align: 'left', ...TOTAL_STYLE, columnSpan: 6 },
      null,
      null,
      null,
      null,
      null,
      {
        value: netFlow,
        type: Number,
        format: IDR_FORMAT,
        align: 'right',
        ...TOTAL_STYLE,
        textColor: netFlow >= 0 ? '#047857' : '#BE123C',
      },
    ],
  ];

  const colWidths = [7, 15, 15, 20, 30, 18, 22];
  for (const row of rows) {
    row.forEach((cell, cIdx) => {
      if (!cell || typeof cell !== 'object' || cell instanceof Date || cIdx >= colWidths.length) return;
      if (cell.columnSpan && cell.columnSpan > 1) return;
      const textLen =
        cell.type === Number && cell.format
          ? formatIDRForCSV(Number(cell.value ?? 0)).length + 4
          : String(cell.value ?? '').length + 4;
      if (textLen > colWidths[cIdx]) {
        colWidths[cIdx] = Math.min(44, textLen);
      }
    });
  }

  await writeXlsxFile(
    rows,
    {
      columns: colWidths.map((width) => ({ width })),
      sheet: isEn ? 'Transactions' : 'Rekap Transaksi',
    },
    {
      fontFamily: 'Calibri',
      fontSize: 11,
    },
  ).toFile(`fintrack-transaksi-${today}.xlsx`);

  return allItems.length;
}
