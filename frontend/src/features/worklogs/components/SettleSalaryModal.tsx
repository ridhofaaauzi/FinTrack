import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { formatIDR } from '@/lib/money';
import type { Category, PeriodWorkSummary } from '@/types/api';

interface SettleSalaryModalProps {
  open: boolean;
  summary: PeriodWorkSummary;
  incomeCategories: Category[];
  settleBonus: string;
  settleDeduction: string;
  parsedBonus: number;
  parsedDeduction: number;
  computedSettleAmount: number;
  settleCategoryId: string;
  settleDesc: string;
  isPending: boolean;
  onClose: () => void;
  onBonusChange: (val: string) => void;
  onDeductionChange: (val: string) => void;
  onCategoryChange: (val: string) => void;
  onDescChange: (val: string) => void;
  onSubmit: () => void;
}

export function SettleSalaryModal({
  open,
  summary,
  incomeCategories,
  settleBonus,
  settleDeduction,
  parsedBonus,
  parsedDeduction,
  computedSettleAmount,
  settleCategoryId,
  settleDesc,
  isPending,
  onClose,
  onBonusChange,
  onDeductionChange,
  onCategoryChange,
  onDescChange,
  onSubmit,
}: SettleSalaryModalProps) {
  const { t } = useTranslation();
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#132A23]">{t('worklogs.settleTitle')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
          className="mt-4 space-y-4"
        >
          <div className="space-y-1.5 rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8] p-3.5 text-xs">
            <div className="flex items-center justify-between text-[#5B736B]">
              <span>{t('worklogs.basePlusOvertime', { days: summary.totals.worked_days })}</span>
              <span className="font-semibold text-[#132A23]">
                {formatIDR(summary.totals.accrued_total_pay)}
              </span>
            </div>
            {parsedBonus > 0 && (
              <div className="flex items-center justify-between text-emerald-700">
                <span>{t('worklogs.bonusLabel')}</span>
                <span className="font-semibold">+{formatIDR(parsedBonus)}</span>
              </div>
            )}
            {parsedDeduction > 0 && (
              <div className="flex items-center justify-between text-rose-600">
                <span>{t('worklogs.deductionLabel')}</span>
                <span className="font-semibold">-{formatIDR(parsedDeduction)}</span>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-[#DCEBE4] pt-2 text-sm font-extrabold text-[#132A23]">
              <span>{t('worklogs.totalReceived')}</span>
              <span className="text-emerald-700">
                <AnimatedIDR value={computedSettleAmount} />
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="settle-bonus" className="block text-xs font-semibold text-emerald-800">
                {t('worklogs.bonusLabel')}
              </label>
              <CurrencyInput
                id="settle-bonus"
                value={settleBonus}
                onValueChange={onBonusChange}
                placeholder="500.000"
                className="mt-1 w-full rounded-xl border border-slate-300 py-2.5 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="settle-deduction" className="block text-xs font-semibold text-rose-700">
                {t('worklogs.deductionLabel')}
              </label>
              <CurrencyInput
                id="settle-deduction"
                value={settleDeduction}
                onValueChange={onDeductionChange}
                placeholder="150.000"
                className="mt-1 w-full rounded-xl border border-slate-300 py-2.5 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {incomeCategories.length > 0 && (
            <div>
              <label htmlFor="settle-cat" className="block text-xs font-semibold text-slate-700">
                {t('worklogs.incomeCategoryLabel')}
              </label>
              <select
                id="settle-cat"
                value={settleCategoryId}
                onChange={(e) => onCategoryChange(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {incomeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="settle-desc" className="block text-xs font-semibold text-slate-700">
              {t('worklogs.txDescLabel')}
            </label>
            <input
              id="settle-desc"
              type="text"
              value={settleDesc}
              onChange={(e) => onDescChange(e.target.value)}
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
              disabled={isPending || computedSettleAmount <= 0}
              className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {isPending ? t('common.processing') : t('worklogs.confirmSettleBtn')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
