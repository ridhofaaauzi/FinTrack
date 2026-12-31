import { X } from 'lucide-react';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import type { SavingsGoal, SavingsInstrument } from '@/types/api';
import { INSTRUMENT_META, INSTRUMENT_OPTIONS } from '../constants';

interface EditGoalModalProps {
  goal: SavingsGoal | null;
  name: string;
  instrument: SavingsInstrument;
  platform: string;
  target: string;
  estimated: string;
  targetDate: string;
  isPending: boolean;
  onClose: () => void;
  onNameChange: (val: string) => void;
  onInstrumentChange: (val: SavingsInstrument) => void;
  onPlatformChange: (val: string) => void;
  onTargetChange: (val: string) => void;
  onEstimatedChange: (val: string) => void;
  onTargetDateChange: (val: string) => void;
  onReactivate: (goalId: string) => void;
  onSubmit: (goalId: string, body: Record<string, unknown>) => void;
}

export function EditGoalModal({
  goal,
  name,
  instrument,
  platform,
  target,
  estimated,
  targetDate,
  isPending,
  onClose,
  onNameChange,
  onInstrumentChange,
  onPlatformChange,
  onTargetChange,
  onEstimatedChange,
  onTargetDateChange,
  onReactivate,
  onSubmit,
}: EditGoalModalProps) {
  if (!goal) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">Edit Target &amp; Nilai Estimasi</h2>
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
            const body: Record<string, unknown> = {
              name: name.trim(),
              instrument_type: instrument,
              platform_name: platform.trim(),
              target_amount: Math.round(Number(target)),
              target_date: targetDate,
            };
            if (estimated.trim() !== '') {
              body.current_estimated_value = Math.round(Number(estimated));
            }
            onSubmit(goal.id, body);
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
              <label className="block text-xs font-semibold text-slate-700">Platform</label>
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Target Nominal (IDR)</label>
              <CurrencyInput
                required
                value={target}
                onValueChange={onTargetChange}
                className="mt-1 w-full rounded-xl border border-slate-300 py-2 pr-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Estimasi Nilai (IDR)</label>
              <CurrencyInput
                value={estimated}
                onValueChange={onEstimatedChange}
                placeholder="Opsional"
                className="mt-1 w-full rounded-xl border border-slate-300 py-2 pr-3 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Target Tanggal</label>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => onTargetDateChange(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            {goal.status === 'archived' ? (
              <button
                type="button"
                disabled={isPending}
                onClick={() => onReactivate(goal.id)}
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                Aktifkan Kembali
              </button>
            ) : (
              <span />
            )}

            <div className="flex gap-2">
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
                {isPending ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
