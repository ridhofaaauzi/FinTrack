import { X } from 'lucide-react';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { formatIDR } from '@/lib/money';
import type { SavingsContributionType, SavingsGoal } from '@/types/api';

interface ContributionModalProps {
  goal: SavingsGoal | null;
  type: SavingsContributionType;
  amount: string;
  date: string;
  note: string;
  isPending: boolean;
  onClose: () => void;
  onTypeChange: (val: SavingsContributionType) => void;
  onAmountChange: (val: string) => void;
  onDateChange: (val: string) => void;
  onNoteChange: (val: string) => void;
  onSubmit: () => void;
}

export function ContributionModal({
  goal,
  type,
  amount,
  date,
  note,
  isPending,
  onClose,
  onTypeChange,
  onAmountChange,
  onDateChange,
  onNoteChange,
  onSubmit,
}: ContributionModalProps) {
  if (!goal) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            {type === 'deposit' ? 'Catat Setoran' : 'Catat Pencairan'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Target: <span className="font-semibold text-slate-700">{goal.name}</span> · Terkumpul saat ini:{' '}
          {formatIDR(goal.collected_amount)}
        </p>

        <form
          className="mt-4 space-y-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => onTypeChange('deposit')}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                type === 'deposit' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Setor (+)
            </button>
            <button
              type="button"
              onClick={() => onTypeChange('withdrawal')}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                type === 'withdrawal' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Cairkan (-)
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Nominal (IDR)</label>
            <CurrencyInput
              required
              value={amount}
              onValueChange={onAmountChange}
              placeholder="500.000"
              className="mt-1 w-full rounded-xl border border-slate-300 py-2 pr-3.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Tanggal</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => onDateChange(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Catatan <span className="font-normal text-slate-400">(opsional)</span>
            </label>
            <input
              type="text"
              maxLength={300}
              value={note}
              onChange={(e) => onNoteChange(e.target.value)}
              placeholder="Contoh: Beli 0.5g emas, Topup RDPU gaji bulan ini"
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
              className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
                type === 'deposit' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {isPending ? 'Menyimpan...' : type === 'deposit' ? 'Simpan Setoran' : 'Simpan Pencairan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
