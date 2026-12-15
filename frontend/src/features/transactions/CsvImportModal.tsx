import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, FileSpreadsheet, Upload, X } from 'lucide-react';
import { useToast } from '@/components/feedback/ToastContext';
import { apiRequest, ApiError } from '@/lib/api-client';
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
  const toast = useToast();
  const [fileName, setFileName] = useState('');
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
            <h2 className="text-lg font-bold text-slate-900">Import Transaksi dari CSV</h2>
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
          {/* File Upload */}
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition hover:border-emerald-400 hover:bg-emerald-50/30">
            <Upload className="h-6 w-6 text-slate-400" />
            <span className="mt-2 text-sm font-semibold text-slate-700">
              {fileName || 'Pilih file CSV (maks. 2 MB, hingga 200 baris)'}
            </span>
            <span className="mt-0.5 text-xs text-slate-500">
              Mendukung pemisah koma (,) maupun titik koma (;) dari Excel / Export FinTrack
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
                  { label: 'Kolom Tanggal *', val: colDate, set: setColDate },
                  { label: 'Kolom Nominal *', val: colAmount, set: setColAmount },
                  { label: 'Kolom Tipe (opsional)', val: colType, set: setColType },
                  { label: 'Kolom Deskripsi (opsional)', val: colDesc, set: setColDesc },
                  { label: 'Kolom Kategori (opsional)', val: colCategory, set: setColCategory },
                  { label: 'Kolom Metode (opsional)', val: colMethod, set: setColMethod },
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
                      <option value="">-- Tidak dipilih --</option>
                      {headers.map((h, i) => (
                        <option key={i} value={String(i)}>
                          {h || `Kolom ${i + 1}`}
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
                      Pratinjau ({validRows.length} valid dari {parsedPreview.length} baris)
                    </span>
                    {rows.length > MAX_ROWS && (
                      <span className="text-amber-700">
                        Hanya {MAX_ROWS} baris pertama yang akan diimpor per batch.
                      </span>
                    )}
                  </div>
                  <div className="max-h-52 overflow-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">Tanggal</th>
                          <th className="px-3 py-2">Tipe</th>
                          <th className="px-3 py-2">Nominal</th>
                          <th className="px-3 py-2">Deskripsi</th>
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
                            <td className="px-3 py-1.5">{p.transaction_type}</td>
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
            Batal
          </button>
          <button
            type="button"
            disabled={validRows.length === 0 || importMutation.isPending}
            onClick={() => importMutation.mutate()}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {importMutation.isPending
              ? 'Mengimpor...'
              : `Import ${validRows.length} Transaksi`}
          </button>
        </div>
      </div>
    </div>
  );
}
