import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { formatIDR } from '@/lib/money';
import { computeOvertimeByMode, type OvertimeFormulaMode } from '@/lib/overtime';
import type { AttendanceStatus } from '@/types/api';

interface WorkLogFormModalProps {
  open: boolean;
  workDate: string;
  attendanceStatus: AttendanceStatus;
  dailyRateOverride: string;
  profileDailyRate: number;
  overtimeHourlyRate: number;
  overtimeHours: string;
  overtimeMode: OvertimeFormulaMode;
  manualOvertimeAmount: string;
  note: string;
  isPending: boolean;
  onClose: () => void;
  onWorkDateChange: (val: string) => void;
  onAttendanceStatusChange: (status: AttendanceStatus) => void;
  onDailyRateOverrideChange: (val: string) => void;
  onOvertimeHoursChange: (val: string) => void;
  onOvertimeModeChange: (mode: OvertimeFormulaMode) => void;
  onManualOvertimeAmountChange: (val: string) => void;
  onNoteChange: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function WorkLogFormModal({
  open,
  workDate,
  attendanceStatus,
  dailyRateOverride,
  profileDailyRate,
  overtimeHourlyRate,
  overtimeHours,
  overtimeMode,
  manualOvertimeAmount,
  note,
  isPending,
  onClose,
  onWorkDateChange,
  onAttendanceStatusChange,
  onDailyRateOverrideChange,
  onOvertimeHoursChange,
  onOvertimeModeChange,
  onManualOvertimeAmountChange,
  onNoteChange,
  onSubmit,
}: WorkLogFormModalProps) {
  const { t } = useTranslation();
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#132A23]">{t('worklogs.modalTitle')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="wl-date" className="block text-xs font-semibold text-slate-700">
              {t('worklogs.workDateLabel')}
            </label>
            <input
              id="wl-date"
              type="date"
              required
              value={workDate}
              onChange={(e) => onWorkDateChange(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700">{t('worklogs.statusLabel')}</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: 'full', label: t('worklogs.statusFull'), sub: t('worklogs.fullSub') },
                  { id: 'half', label: t('worklogs.statusHalf'), sub: t('worklogs.halfSub') },
                  { id: 'absent', label: t('worklogs.statusAbsent'), sub: t('worklogs.absentSub') },
                  { id: 'holiday', label: t('worklogs.statusHoliday'), sub: t('worklogs.holidaySub') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onAttendanceStatusChange(opt.id)}
                  className={`rounded-xl border px-2.5 py-2 text-center transition ${
                    attendanceStatus === opt.id
                      ? opt.id === 'holiday'
                        ? 'border-rose-500 bg-rose-50 text-rose-700'
                        : 'border-emerald-500 bg-[#E6F7EF] text-emerald-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className="block text-xs font-bold">{opt.label}</span>
                  <span className="block text-[10px] opacity-75">{opt.sub}</span>
                </button>
              ))}
            </div>
          </div>

          {attendanceStatus !== 'absent' && attendanceStatus !== 'holiday' && (
            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="wl-daily-rate" className="block text-xs font-semibold text-slate-700">
                  {t('worklogs.dailyRateDateLabel')}
                </label>
                {profileDailyRate > 0 && Number(dailyRateOverride || 0) !== profileDailyRate && (
                  <button
                    type="button"
                    onClick={() => onDailyRateOverrideChange(String(profileDailyRate))}
                    className="text-[11px] font-semibold text-emerald-700 hover:underline"
                  >
                    {t('worklogs.useCurrentRate')}
                  </button>
                )}
              </div>
              <CurrencyInput
                id="wl-daily-rate"
                value={dailyRateOverride}
                onValueChange={onDailyRateOverrideChange}
                placeholder={String(profileDailyRate)}
                className="mt-1 w-full rounded-xl border border-slate-300 py-2.5 pr-3.5 text-sm focus:border-emerald-500 focus:outline-none"
              />
              {profileDailyRate > 0 && Number(dailyRateOverride || 0) !== profileDailyRate && (
                <p className="mt-1 text-[11px] text-slate-500">
                  {t('worklogs.dailyRateProfileHint', { rate: formatIDR(profileDailyRate) })}
                </p>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="wl-ot-hrs" className="block text-xs font-semibold text-slate-700">
                {t('worklogs.overtimeHrsLabel')}
              </label>
              <input
                id="wl-ot-hrs"
                type="number"
                step="0.5"
                min="0"
                max="16"
                value={overtimeHours}
                onChange={(e) => onOvertimeHoursChange(e.target.value)}
                placeholder="2 / 1.5"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
              />
              {overtimeHourlyRate > 0 && Number(overtimeHours || 0) > 0 && !manualOvertimeAmount && (() => {
                const preview = computeOvertimeByMode(
                  Number(overtimeHours.replace(',', '.') || 0),
                  overtimeHourlyRate,
                  overtimeMode,
                );
                return (
                  <p className="mt-1 text-[11px] font-medium text-emerald-700">
                    Auto ({preview.effectiveHours}×): {formatIDR(preview.amount)}
                  </p>
                );
              })()}
            </div>

            <div>
              <label htmlFor="wl-ot-amt" className="block text-xs font-semibold text-slate-700">
                {t('worklogs.overtimeAmtLabel')}
              </label>
              <CurrencyInput
                id="wl-ot-amt"
                value={manualOvertimeAmount}
                onValueChange={onManualOvertimeAmountChange}
                placeholder="75.000"
                className="mt-1 w-full rounded-xl border border-slate-300 py-2.5 pr-3.5 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {overtimeHourlyRate > 0 && Number(overtimeHours.replace(',', '.') || 0) > 0 && !manualOvertimeAmount && (
            <div>
              <span className="block text-xs font-semibold text-slate-700">
                {t('worklogs.overtimeFormulaLabel')}
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'flat', label: t('worklogs.formulaFlat') },
                    { id: 'workday_pp35', label: t('worklogs.formulaWorkday') },
                    { id: 'holiday_pp35', label: t('worklogs.formulaHoliday') },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onOvertimeModeChange(opt.id)}
                    className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                      overtimeMode === opt.id
                        ? 'border-emerald-500 bg-[#E6F7EF] text-emerald-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="wl-note" className="block text-xs font-semibold text-slate-700">
              {t('worklogs.noteLabel')}
            </label>
            <input
              id="wl-note"
              type="text"
              maxLength={160}
              value={note}
              onChange={(e) => onNoteChange(e.target.value)}
              placeholder={t('worklogs.notePlaceholder')}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {isPending ? t('common.saving') : t('worklogs.saveLogBtn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
