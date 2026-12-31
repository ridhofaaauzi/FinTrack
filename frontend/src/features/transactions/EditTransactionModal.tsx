import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import type { Category, PaymentMethod, Transaction } from '@/types/api';

interface EditTransactionModalProps {
  editingTx: Transaction | null;
  editAmount: string;
  editAdminFee: string;
  editDate: string;
  editCategoryId: string;
  editPaymentMethod: PaymentMethod;
  editDescription: string;
  editCountsVariable: boolean;
  editCategories: Category[];
  paymentMethods: Array<{ value: PaymentMethod; label: string }>;
  isPending: boolean;
  onClose: () => void;
  onAmountChange: (val: string) => void;
  onAdminFeeChange: (val: string) => void;
  onDateChange: (val: string) => void;
  onCategoryChange: (val: string) => void;
  onPaymentMethodChange: (val: PaymentMethod) => void;
  onDescriptionChange: (val: string) => void;
  onCountsVariableChange: (val: boolean) => void;
  onSubmit: () => void;
}

export function EditTransactionModal({
  editingTx,
  editAmount,
  editAdminFee,
  editDate,
  editCategoryId,
  editPaymentMethod,
  editDescription,
  editCountsVariable,
  editCategories,
  paymentMethods,
  isPending,
  onClose,
  onAmountChange,
  onAdminFeeChange,
  onDateChange,
  onCategoryChange,
  onPaymentMethodChange,
  onDescriptionChange,
  onCountsVariableChange,
  onSubmit,
}: EditTransactionModalProps) {
  const { t } = useTranslation();
  if (!editingTx) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-tx-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 id="edit-tx-title" className="text-base font-semibold text-slate-900">
            {t('transactions.editTitle')} (
            {editingTx.transaction_type === 'income' ? t('common.income') : t('common.expense')})
          </h3>
          <button
            type="button"
            aria-label={t('common.close')}
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="edit-amount" className="block text-xs font-medium text-slate-700">
              {t('transactions.amountLabel')}
            </label>
            <CurrencyInput
              id="edit-amount"
              required
              value={editAmount}
              onValueChange={onAmountChange}
              className="mt-1 w-full rounded-xl border border-slate-300 py-2 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {editingTx.transaction_type === 'expense' && (
            <div>
              <label htmlFor="edit-admin-fee" className="block text-xs font-medium text-slate-700">
                {t('transactions.adminFeeLabel')}
              </label>
              <CurrencyInput
                id="edit-admin-fee"
                value={editAdminFee}
                onValueChange={onAdminFeeChange}
                placeholder="0"
                className="mt-1 w-full rounded-xl border border-slate-300 py-2 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="edit-date" className="block text-xs font-medium text-slate-700">
              {t('common.date')}
            </label>
            <input
              id="edit-date"
              type="date"
              required
              value={editDate}
              onChange={(e) => onDateChange(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="edit-category" className="block text-xs font-medium text-slate-700">
              {t('transactions.categoryLabel')}
            </label>
            <select
              id="edit-category"
              value={editCategoryId}
              onChange={(e) => onCategoryChange(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
            >
              <option value="">-- {t('common.noCategory')} --</option>
              {editCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {editingTx.transaction_type === 'expense' && (
            <div>
              <label htmlFor="edit-pm" className="block text-xs font-medium text-slate-700">
                {t('transactions.paymentMethod')}
              </label>
              <select
                id="edit-pm"
                value={editPaymentMethod}
                onChange={(e) => onPaymentMethodChange(e.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              >
                {paymentMethods.map((pm) => (
                  <option key={pm.value} value={pm.value}>
                    {t(`transactions.methods.${pm.value}`, { defaultValue: pm.label })}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="mt-4">
          <label htmlFor="edit-desc" className="block text-xs font-medium text-slate-700">
            {t('common.note')}
          </label>
          <input
            id="edit-desc"
            type="text"
            value={editDescription}
            onChange={(e) => onDescriptionChange(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>

        {editingTx.transaction_type === 'expense' && (
          <label className="mt-3 flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={editCountsVariable}
              onChange={(e) => onCountsVariableChange(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600"
            />
            {t('transactions.countsVariable')}
          </label>
        )}

        <div className="mt-6 flex justify-end gap-2.5 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {isPending ? t('common.saving') : t('common.save')}
          </button>
        </div>
      </form>
    </div>
  );
}
