import { useTranslation } from 'react-i18next';
import { Pencil, Trash2 } from 'lucide-react';
import { TransactionsSkeleton } from '@/components/feedback/PageSkeleton';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { formatIDR } from '@/lib/money';
import type { Transaction, TransactionListResult } from '@/types/api';

interface TransactionHistoryListProps {
  txData: TransactionListResult | undefined;
  isLoading: boolean;
  dateLocale: string;
  page: number;
  isDeleting: boolean;
  onEdit: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
  onPageChange: (nextPage: number) => void;
}

export function TransactionHistoryList({
  txData,
  isLoading,
  dateLocale,
  page,
  isDeleting,
  onEdit,
  onDelete,
  onPageChange,
}: TransactionHistoryListProps) {
  const { t } = useTranslation();

  if (isLoading) {
    return <TransactionsSkeleton />;
  }

  if (!txData || txData.items.length === 0) {
    return <p className="py-8 text-center text-sm text-slate-500">{t('transactions.emptyHistory')}</p>;
  }

  const shownIncome = txData.items
    .filter((tx) => tx.transaction_type === 'income')
    .reduce((sum, tx) => sum + tx.amount, 0);
  const shownExpense = txData.items.reduce((sum, tx) => {
    if (tx.transaction_type === 'expense') return sum + tx.amount + (tx.admin_fee ?? 0);
    if (tx.transaction_type === 'transfer') return sum + (tx.admin_fee ?? 0);
    return sum;
  }, 0);
  const shownNet = shownIncome - shownExpense;

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#DCEBE4]/80 bg-[#F5FBF8] px-4 py-2.5 text-xs">
        <span className="font-medium text-[#5B736B]">
          {t('transactions.filteredSummary', { count: txData.items.length })}
        </span>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-[#5B736B]">
            {t('transactions.filteredIn')}:{' '}
            <strong className="font-bold text-emerald-700">
              +<AnimatedIDR value={shownIncome} />
            </strong>
          </span>
          <span className="text-[#5B736B]">
            {t('transactions.filteredOut')}:{' '}
            <strong className="font-bold text-rose-700">
              -<AnimatedIDR value={shownExpense} />
            </strong>
          </span>
          <span className="text-[#5B736B]">
            {t('transactions.filteredNet')}:{' '}
            <strong className={`font-bold ${shownNet >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              {shownNet >= 0 ? '+' : ''}
              <AnimatedIDR value={shownNet} />
            </strong>
          </span>
        </div>
      </div>

      {/* Mobile Card List */}
      <div className="mt-4 space-y-2.5 sm:hidden">
        {txData.items.map((tx) => (
          <div key={tx.id} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {tx.description || tx.category_name || '-'}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {tx.transaction_type === 'transfer'
                    ? `${t('wallets.transferLabel')}: ${tx.wallet_name ?? '-'} → ${tx.destination_wallet_name ?? '-'}`
                    : tx.transaction_type === 'adjustment'
                      ? `${t('wallets.adjustmentLabel')}${tx.wallet_name ? ` • ${tx.wallet_name}` : ''}`
                      : `${tx.category_name ?? t('common.noCategory')}${tx.wallet_name ? ` • ${tx.wallet_name}` : ''}`}{' '}
                  • {new Date(tx.occurred_at).toLocaleDateString(dateLocale)}
                  {tx.transaction_type !== 'transfer' && tx.transaction_type !== 'adjustment' && tx.payment_method
                    ? ` • ${t(`transactions.methods.${tx.payment_method}`, { defaultValue: tx.payment_method })}`
                    : ''}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <span
                  className={`text-sm font-bold ${
                    tx.transaction_type === 'income'
                      ? 'text-emerald-700'
                      : tx.transaction_type === 'transfer'
                        ? 'text-sky-700'
                        : tx.transaction_type === 'adjustment'
                          ? 'text-amber-700'
                          : 'text-[#132A23]'
                  }`}
                >
                  {tx.transaction_type === 'income'
                    ? '+'
                    : tx.transaction_type === 'transfer'
                      ? '⇄ '
                      : tx.transaction_type === 'adjustment'
                        ? tx.adjustment_direction === 'in'
                          ? '+'
                          : '-'
                        : '-'}
                  <AnimatedIDR value={tx.amount + (tx.admin_fee ?? 0)} />
                </span>
                {(tx.admin_fee ?? 0) > 0 && (
                  <p className="text-[10px] text-slate-400">
                    {t('transactions.inclAdminFee', { fee: formatIDR(tx.admin_fee ?? 0) })}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-2.5 flex justify-end gap-2 border-t border-slate-200/60 pt-2">
              <button
                type="button"
                onClick={() => onEdit(tx)}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-slate-600 shadow-2xs ring-1 ring-slate-200"
              >
                <Pencil className="h-3 w-3" /> {t('common.edit')}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => onDelete(tx)}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-rose-600 shadow-2xs ring-1 ring-rose-200 disabled:opacity-40"
              >
                <Trash2 className="h-3 w-3" /> {t('common.delete')}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="mt-4 hidden overflow-x-auto sm:block">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-xs text-slate-500">
              <th className="py-2.5 pr-4 font-medium">{t('common.date')}</th>
              <th className="py-2.5 pr-4 font-medium">{t('transactions.colCategoryNote')}</th>
              <th className="py-2.5 pr-4 font-medium">{t('transactions.colMethod')}</th>
              <th className="py-2.5 pr-4 text-right font-medium">{t('transactions.colAmount')}</th>
              <th className="py-2.5 text-right font-medium">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {txData.items.map((tx) => (
              <tr key={tx.id} className="hover:bg-slate-50/70">
                <td className="whitespace-nowrap py-3 pr-4 text-xs text-slate-600">
                  {new Date(tx.occurred_at).toLocaleDateString(dateLocale)}
                </td>
                <td className="py-3 pr-4">
                  <p className="font-medium text-slate-900">{tx.description || tx.category_name || '-'}</p>
                  <p className="text-xs text-slate-500">
                    {tx.transaction_type === 'transfer'
                      ? `${t('wallets.transferLabel')}: ${tx.wallet_name ?? '-'} → ${tx.destination_wallet_name ?? '-'}`
                      : tx.transaction_type === 'adjustment'
                        ? `${t('wallets.adjustmentLabel')}${tx.wallet_name ? ` • ${tx.wallet_name}` : ''}`
                        : `${tx.category_name ?? t('common.noCategory')}${tx.wallet_name ? ` • ${tx.wallet_name}` : ''}`}
                  </p>
                </td>
                <td className="whitespace-nowrap py-3 pr-4 text-xs text-slate-600">
                  {tx.transaction_type === 'transfer'
                    ? t('wallets.transferLabel')
                    : tx.transaction_type === 'adjustment'
                      ? t('wallets.adjustmentLabel')
                      : tx.payment_method
                        ? t(`transactions.methods.${tx.payment_method}`, { defaultValue: tx.payment_method })
                        : '-'}
                </td>
                <td
                  className={`whitespace-nowrap py-3 pr-4 text-right font-semibold ${
                    tx.transaction_type === 'income'
                      ? 'text-emerald-700'
                      : tx.transaction_type === 'transfer'
                        ? 'text-sky-700'
                        : tx.transaction_type === 'adjustment'
                          ? 'text-amber-700'
                          : 'text-[#132A23]'
                  }`}
                >
                  <div>
                    {tx.transaction_type === 'income'
                      ? '+'
                      : tx.transaction_type === 'transfer'
                        ? '⇄ '
                        : tx.transaction_type === 'adjustment'
                          ? tx.adjustment_direction === 'in'
                            ? '+'
                            : '-'
                          : '-'}
                    <AnimatedIDR value={tx.amount + (tx.admin_fee ?? 0)} />
                  </div>
                  {(tx.admin_fee ?? 0) > 0 && (
                    <div className="text-[10px] font-normal text-slate-400">
                      {t('transactions.inclAdminFee', { fee: formatIDR(tx.admin_fee ?? 0) })}
                    </div>
                  )}
                </td>
                <td className="whitespace-nowrap py-3 text-right">
                  <button
                    type="button"
                    aria-label="Edit transaksi"
                    onClick={() => onEdit(tx)}
                    className="mr-1 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Hapus transaksi"
                    disabled={isDeleting}
                    onClick={() => onDelete(tx)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {txData.total_pages > 1 && (
        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-600">
          <span>
            {t('common.pageOf', { page: txData.page, total: txData.total_pages })} ({txData.total_items})
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
            >
              {t('common.previous')}
            </button>
            <button
              type="button"
              disabled={page >= txData.total_pages}
              onClick={() => onPageChange(page + 1)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
            >
              {t('common.next')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
