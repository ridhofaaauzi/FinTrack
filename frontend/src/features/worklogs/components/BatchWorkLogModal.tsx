import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { formatIDR } from '@/lib/money';
import type { RangeDateItem } from '../utils';

interface BatchWorkLogModalProps {
  open: boolean;
  dailyRate: number;
  periodDatesUpToToday: RangeDateItem[];
  existingDateSet: Set<string>;
  batchDates: string[];
  isPending: boolean;
  onClose: () => void;
  onSelectPreset: (maxDow: 5 | 6) => void;
  onClearDates: () => void;
  onToggleDate: (iso: string) => void;
  onSubmit: () => void;
}

export function BatchWorkLogModal({
  open,
  dailyRate,
  periodDatesUpToToday,
  existingDateSet,
  batchDates,
  isPending,
  onClose,
  onSelectPreset,
  onClearDates,
  onToggleDate,
  onSubmit,
}: BatchWorkLogModalProps) {
  const { t } = useTranslation();
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-3xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-[#132A23]">{t('worklogs.batchTitle')}</h2>
            <p className="mt-0.5 text-xs text-[#5B736B]">{t('worklogs.batchDesc')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectPreset(5)}
            className="rounded-xl bg-[#E6F7EF] px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
          >
            {t('worklogs.presetMonFri')}
          </button>
          <button
            type="button"
            onClick={() => onSelectPreset(6)}
            className="rounded-xl bg-[#E6F7EF] px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
          >
            {t('worklogs.presetMonSat')}
          </button>
          <button
            type="button"
            onClick={onClearDates}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
          >
            {t('worklogs.clearBtn')}
          </button>
        </div>

        <div className="mt-4 flex-1 overflow-y-auto pr-1">
          {periodDatesUpToToday.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">{t('worklogs.emptyHistory')}</p>
          ) : (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
              {periodDatesUpToToday.map((d) => {
                const alreadyLogged = existingDateSet.has(d.iso);
                const isPicked = batchDates.includes(d.iso);
                const isWeekend = d.dow === 0 || d.dow === 6;

                return (
                  <button
                    key={d.iso}
                    type="button"
                    disabled={alreadyLogged}
                    onClick={() => onToggleDate(d.iso)}
                    className={`flex flex-col items-center rounded-2xl border px-2 py-2 text-center transition ${
                      alreadyLogged
                        ? 'cursor-not-allowed border-emerald-200 bg-emerald-50/70 text-emerald-700 opacity-75'
                        : isPicked
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                          : isWeekend
                            ? 'border-slate-200 bg-slate-50/80 text-slate-500 hover:border-emerald-300'
                            : 'border-slate-200 bg-white text-[#132A23] hover:border-emerald-400 hover:bg-[#F5FBF8]'
                    }`}
                  >
                    <span className={`text-[10px] font-medium ${isPicked ? 'text-emerald-100' : 'opacity-70'}`}>
                      {d.dayName}
                    </span>
                    <span className="text-sm font-extrabold leading-tight">{d.day}</span>
                    <span className={`text-[10px] ${isPicked ? 'text-emerald-100' : 'opacity-65'}`}>
                      {alreadyLogged ? t('worklogs.alreadyLogged') : d.monthShort}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#5B736B]">
              {t('worklogs.selectedDays', { count: batchDates.length })} ({t('worklogs.statusFull')})
            </span>
            <span className="font-bold text-emerald-700">
              +{formatIDR(batchDates.length * dailyRate)}
            </span>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={isPending || batchDates.length === 0}
              onClick={onSubmit}
              className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {isPending ? t('common.saving') : t('worklogs.saveBatchBtn', { count: batchDates.length })}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
