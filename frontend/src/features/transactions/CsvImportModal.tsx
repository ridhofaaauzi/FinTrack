import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import { useToast } from '@/components/feedback/ToastContext';
import { apiRequest, ApiError } from '@/lib/api-client';
import { downloadCSVRows } from '@/lib/csv';
import { formatIDR } from '@/lib/money';
import type { BatchImportResponse, Category, PaymentMethod } from '@/types/api';

interface CsvImportModalProps {
  open: boolean;
  categories: Category[];
  onClose: () => void;
  onSuccess: () => void;
}

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_ROWS = 200;

const VALID_METHODS = new Set<PaymentMethod>([
  'cash',
  'debit',
  'credit',
  'transfer',
  'e-wallet',
  'qris',
  'other',
]);

function parseCsvText(raw: string): { headers: string[]; rows: string[][] } {
  const cleaned = raw.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return { headers: [], rows: [] };

  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('sep='));
  if (lines.length === 0) return { headers: [], rows: [] };

  // Auto-detect delimiter (semicolon vs comma)
  const first = lines[0];
  const delimiter = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]);
  const rows = lines.slice(1).map(splitLine);
  return { headers, rows };
}

function guessColumn(headers: string[], patterns: string[]): string {
  const lower = headers.map((h) => h.toLowerCase());
  for (const p of patterns) {
    const idx = lower.findIndex((h) => h.includes(p));
    if (idx >= 0) return String(idx);
  }
  return '';
}

function normalizeDateToISO(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  // YYYY-MM-DD or YYYY-MM-DD ...
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}T12:00:00Z`;
  }
  // DD/MM/YYYY or DD-MM-YYYY
  const idMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (idMatch) {
    const d = idMatch[1].padStart(2, '0');
    const m = idMatch[2].padStart(2, '0');
    const y = idMatch[3];
    return `${y}-${m}-${d}T12:00:00Z`;
  }
  return null;
}

function parseAmountIDR(raw: string): number {
  const cleaned = raw.replace(/[^\d-]/g, '');
  const n = Number.parseInt(cleaned, 10);
  return Number.isFinite(n) ? Math.abs(n) : 0;
}

function parseType(raw: string, fallbackAmountRaw: string): 'income' | 'expense' {
  const s = raw.trim().toLowerCase();
  if (s.includes('in') || s.includes('masuk') || s.includes('kredit') || s.includes('cr')) {
    return 'income';
  }
  if (s.includes('exp') || s.includes('keluar') || s.includes('debit') || s.includes('db')) {
    return 'expense';
  }
  if (fallbackAmountRaw.trim().startsWith('-')) return 'expense';
  return 'expense';
}

export function CsvImportModal({ open, categories, onClose, onSuccess }: CsvImportModalProps) {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === 'en';
  const toast = useToast();
  const [fileName, setFileName] = useState('');

  const handleDownloadTemplate = () => {
    const today = new Date().toISOString().slice(0, 10);
    const activeExpCat =
      categories.find((c) => c.category_type === 'expense' && !c.is_archived)?.name ??
      'Food & Beverage';
    const activeIncCat =
      categories.find((c) => c.category_type === 'income' && !c.is_archived)?.name ??
      'Salary';

    const templateRows = isEn
      ? [
          ['Date', 'Type', 'Amount', 'Description', 'Category', 'Method'],
          [today, 'income', 5500000, 'Monthly Salary', activeIncCat, 'transfer'],
          [today, 'expense', 45000, 'Coffee & Lunch', activeExpCat, 'qris'],
          [today, 'expense', 120000, 'Groceries', activeExpCat, 'debit'],
        ]
      : [
          ['Tanggal', 'Tipe', 'Nominal', 'Deskripsi', 'Kategori', 'Metode'],
          [today, 'income', 5500000, 'Gaji Bulanan', activeIncCat, 'transfer'],
          [today, 'expense', 45000, 'Kopi & Makan Siang', activeExpCat, 'qris'],
          [today, 'expense', 120000, 'Belanja Harian', activeExpCat, 'debit'],
        ];

    downloadCSVRows(
      isEn ? 'fintrack-transactions-template.csv' : 'fintrack-template-transaksi.csv',
      templateRows,
    );
    toast.success(
      isEn
        ? 'CSV template downloaded. Fill in your rows and upload it back.'
        : 'Template CSV berhasil diunduh. Isi data transaksi lalu unggah kembali.',
    );
  };
  const [fileError, setFileError] = useState<string | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);

  const [colDate, setColDate] = useState('');
  const [colType, setColType] = useState('');
  const [colAmount, setColAmount] = useState('');
  const [colDesc, setColDesc] = useState('');
  const [colCategory, setColCategory] = useState('');
  const [colMethod, setColMethod] = useState('');

  const catLookup = useMemo(() => {
    const map = new Map<string, Category>();
    for (const c of categories) {
      if (!c.is_archived) {
        map.set(`${c.category_type}:${c.name.toLowerCase()}`, c);
      }
    }
    return map;
  }, [categories]);

  const parsedPreview = useMemo(() => {
    if (headers.length === 0 || colDate === '' || colAmount === '') return [];
    const dateIdx = Number(colDate);
    const amountIdx = Number(colAmount);
    const typeIdx = colType === '' ? -1 : Number(colType);
    const descIdx = colDesc === '' ? -1 : Number(colDesc);
    const catIdx = colCategory === '' ? -1 : Number(colCategory);
    const methodIdx = colMethod === '' ? -1 : Number(colMethod);

    return rows.slice(0, MAX_ROWS).map((r, i) => {
      const rawDate = r[dateIdx] ?? '';
      const rawAmt = r[amountIdx] ?? '';
      const rawType = typeIdx >= 0 ? (r[typeIdx] ?? '') : '';
      const rawDesc = descIdx >= 0 ? (r[descIdx] ?? '') : '';
      const rawCat = catIdx >= 0 ? (r[catIdx] ?? '') : '';
      const rawMethod = methodIdx >= 0 ? (r[methodIdx] ?? '').toLowerCase() : '';

      const occurred_at = normalizeDateToISO(rawDate);
      const amount = parseAmountIDR(rawAmt);
      const transaction_type = parseType(rawType, rawAmt);
      const matchedCat = rawCat
        ? catLookup.get(`${transaction_type}:${rawCat.trim().toLowerCase()}`)
        : undefined;
      const payment_method =
        transaction_type === 'expense' && VALID_METHODS.has(rawMethod as PaymentMethod)
          ? (rawMethod as PaymentMethod)
          : null;

      const valid = Boolean(occurred_at) && amount > 0;
      return {
        rowNum: i + 2,
        valid,
        occurred_at,
        transaction_type,
        amount,
        description: rawDesc.trim() || null,
        category_id: matchedCat?.id ?? null,
        category_name: matchedCat?.name ?? null,
        payment_method,
        idempotency_key: `csv-${fileName.slice(0, 32)}-${i + 2}-${rawDate}-${amount}`,
      };
    });
  }, [headers, rows, colDate, colType, colAmount, colDesc, colCategory, colMethod, catLookup, fileName]);

  const validRows = parsedPreview.filter((p) => p.valid);

  const importMutation = useMutation({
    mutationFn: () =>
      apiRequest<BatchImportResponse>('/transactions/import', {
        method: 'POST',
        body: JSON.stringify({
          transactions: validRows.map((v) => ({
            transaction_type: v.transaction_type,
            amount: v.amount,
            description: v.description,
            category_id: v.category_id,
            occurred_at: v.occurred_at,
            payment_method: v.payment_method,
            counts_toward_variable_budget: v.transaction_type === 'expense',
            idempotency_key: v.idempotency_key,
          })),
        }),
      }),
    onSuccess: (res) => {
      toast.success(
        `Import selesai: ${res.imported_count} transaksi masuk${res.skipped_count > 0 ? `, ${res.skipped_count} duplikat dilewati` : ''}.`,
      );
      onSuccess();
      onClose();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal mengimpor file CSV.');
    },
  });

  if (!open) return null;

  const handleFileChange = (file: File | null) => {
    setFileError(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setFileError('Hanya file dengan ekstensi .csv yang diperbolehkan.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFileError('Ukuran file maksimal 2 MB.');
      return;
    }
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseCsvText(text);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        setFileError('File CSV kosong atau tidak memiliki baris data.');
        return;
      }
      setHeaders(parsed.headers);
      setRows(parsed.rows);
      setColDate(guessColumn(parsed.headers, ['tanggal', 'date', 'waktu', 'occurred']));
      setColType(guessColumn(parsed.headers, ['tipe', 'type', 'jenis']));
      setColAmount(guessColumn(parsed.headers, ['nominal', 'amount', 'jumlah', 'idr']));
      setColDesc(guessColumn(parsed.headers, ['deskripsi', 'description', 'catatan', 'keterangan']));
      setColCategory(guessColumn(parsed.headers, ['kategori', 'category']));
      setColMethod(guessColumn(parsed.headers, ['metode', 'method', 'pembayaran']));
    };
    reader.readAsText(file);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            <h2 className="text-lg font-bold text-slate-900">{t('transactions.importModalTitle')}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-4 overflow-y-auto">
          {/* Download Template Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-[#E6F7EF]/60 px-4 py-3">
            <p className="text-xs text-[#132A23]">
              {t('transactions.templateHint')}
            </p>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 shadow-2xs ring-1 ring-emerald-200 transition hover:bg-emerald-50"
            >
              <Download className="h-3.5 w-3.5" />
              {t('transactions.downloadTemplate')}
            </button>
          </div>

          {/* File Upload */}
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition hover:border-emerald-400 hover:bg-emerald-50/30">
            <Upload className="h-6 w-6 text-slate-400" />
            <span className="mt-2 text-sm font-semibold text-slate-700">
              {fileName || t('transactions.dropCsvPrompt')}
            </span>
            <span className="mt-0.5 text-xs text-slate-500">
              {t('transactions.dropCsvHint')}
            </span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
            />
          </label>

          {fileError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {fileError}
            </div>
          )}

          {/* Column Mapping */}
          {headers.length > 0 && (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { label: `${t('common.date')} *`, val: colDate, set: setColDate },
                  { label: `${t('common.amount')} *`, val: colAmount, set: setColAmount },
                  { label: `${t('categories.typeLabel')} (${t('common.optional')})`, val: colType, set: setColType },
                  { label: `${t('common.note')} (${t('common.optional')})`, val: colDesc, set: setColDesc },
                  { label: `${t('common.category')} (${t('common.optional')})`, val: colCategory, set: setColCategory },
                  { label: `${t('transactions.colMethod')} (${t('common.optional')})`, val: colMethod, set: setColMethod },
                ].map((f) => (
                  <div key={f.label}>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      {f.label}
                    </label>
                    <select
                      value={f.val}
                      onChange={(e) => f.set(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="">{t('transactions.notSelected')}</option>
                      {headers.map((h, i) => (
                        <option key={i} value={String(i)}>
                          {h || `#${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              {/* Preview Table */}
              {parsedPreview.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">
                      {t('transactions.previewCount', { valid: validRows.length, total: parsedPreview.length })}
                    </span>
                    {rows.length > MAX_ROWS && (
                      <span className="text-amber-700">
                        Max {MAX_ROWS} rows / batch
                      </span>
                    )}
                  </div>
                  <div className="max-h-52 overflow-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">{t('common.date')}</th>
                          <th className="px-3 py-2">{t('categories.typeLabel')}</th>
                          <th className="px-3 py-2">{t('common.amount')}</th>
                          <th className="px-3 py-2">{t('common.note')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedPreview.slice(0, 15).map((p) => (
                          <tr key={p.rowNum} className={p.valid ? '' : 'bg-rose-50/60'}>
                            <td className="px-3 py-1.5">
                              {p.valid ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
                              )}
                            </td>
                            <td className="px-3 py-1.5">{p.occurred_at?.slice(0, 10) ?? '-'}</td>
                            <td className="px-3 py-1.5">
                              {p.transaction_type === 'income' ? t('common.income') : t('common.expense')}
                            </td>
                            <td className="px-3 py-1.5 font-medium">{formatIDR(p.amount)}</td>
                            <td className="max-w-[180px] truncate px-3 py-1.5">
                              {p.description ?? '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={validRows.length === 0 || importMutation.isPending}
            onClick={() => importMutation.mutate()}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {importMutation.isPending
              ? t('transactions.importing')
              : t('transactions.importBtn', { count: validRows.length })}
          </button>
        </div>
      </div>
    </div>
  );
}
