import { X } from 'lucide-react';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import type { SavingsInstrument } from '@/types/api';
import { INSTRUMENT_META, INSTRUMENT_OPTIONS } from '../constants';

interface CreateGoalModalProps {
  open: boolean;
  name: string;
  instrument: SavingsInstrument;
  platform: string;
  target: string;
  targetDate: string;
  isPending: boolean;
  onClose: () => void;
  onNameChange: (val: string) => void;
  onInstrumentChange: (val: SavingsInstrument) => void;
  onPlatformChange: (val: string) => void;
  onTargetChange: (val: string) => void;
  onTargetDateChange: (val: string) => void;
  onSubmit: () => void;
}

export function CreateGoalModal({
  open,
  name,
  instrument,
  platform,
  target,
  targetDate,
  isPending,
  onClose,
  onNameChange,
  onInstrumentChange,
  onPlatformChange,
  onTargetChange,
  onTargetDateChange,
  onSubmit,
}: CreateGoalModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">Buat Target Tabungan Baru</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          className="mt-4 space-y-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <div>
            <label className="block text-xs font-semibold text-slate-700">Nama Target</label>
            <input
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Contoh: Dana Darurat, Emas 5 Gram, DP Rumah"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Instrumen</label>
              <select
                value={instrument}
                onChange={(e) => onInstrumentChange(e.target.value as SavingsInstrument)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              >
                {INSTRUMENT_OPTIONS.map((inst) => (
                  <option key={inst} value={inst}>
                    {INSTRUMENT_META[inst].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Platform / Tempat <span className="font-normal text-slate-400">(opsional)</span>
              </label>
              <input
                type="text"
                maxLength={80}
                value={platform}
                onChange={(e) => onPlatformChange(e.target.value)}
                placeholder={INSTRUMENT_META[instrument].placeholder}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Target Nominal (IDR)</label>
            <CurrencyInput
              required
              value={target}
              onValueChange={onTargetChange}
              placeholder="10.000.000"
              className="mt-1 w-full rounded-xl border border-slate-300 py-2 pr-3.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Target Tanggal <span className="font-normal text-slate-400">(opsional)</span>
            </label>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => onTargetDateChange(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {isPending ? 'Menyimpan...' : 'Simpan Target'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
