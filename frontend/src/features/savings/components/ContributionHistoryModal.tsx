import { Trash2, X } from 'lucide-react';
import { formatIDR } from '@/lib/money';
import type { SavingsContribution, SavingsGoalDetail } from '@/types/api';

interface ContributionHistoryModalProps {
  open: boolean;
  goalDetail: SavingsGoalDetail | undefined;
  isLoading: boolean;
  onClose: () => void;
  onDeleteContribution: (goalId: string, contrib: SavingsContribution) => void;
}

export function ContributionHistoryModal({
  open,
  goalDetail,
  isLoading,
  onClose,
  onDeleteContribution,
}: ContributionHistoryModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Riwayat Kontribusi{goalDetail ? `: ${goalDetail.goal.name}` : ''}
            </h2>
            {goalDetail && (
              <p className="text-xs text-slate-500">
                Terkumpul: {formatIDR(goalDetail.goal.collected_amount)} /{' '}
                {formatIDR(goalDetail.goal.target_amount)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex-1 overflow-y-auto">
          {isLoading ? (
            <p className="py-8 text-center text-sm text-slate-500">Memuat riwayat...</p>
          ) : !goalDetail || goalDetail.contributions.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">
              Belum ada riwayat setoran atau pencairan untuk target ini.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {goalDetail.contributions.map((c) => {
                const isDeposit = c.contribution_type === 'deposit';
                return (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            isDeposit ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {isDeposit ? 'Setor' : 'Cairkan'}
                        </span>
                        <span className="text-xs text-slate-500">{c.contribution_date}</span>
                      </div>
                      {c.note && <p className="mt-1 truncate text-xs text-slate-600">{c.note}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-sm font-bold ${isDeposit ? 'text-emerald-700' : 'text-rose-600'}`}
                      >
                        {isDeposit ? '+' : '-'}
                        {formatIDR(c.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteContribution(goalDetail.goal.id, c)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label="Hapus kontribusi"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
