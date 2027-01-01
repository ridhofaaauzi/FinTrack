import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Scale, X } from 'lucide-react';
import { useToast } from '@/components/feedback/ToastContext';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { apiRequest, ApiError } from '@/lib/api-client';
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type { WalletItem } from '@/types/api';

interface ReconcileWalletModalProps {
  wallet: WalletItem | null;
  onClose: () => void;
}

interface ReconcileResponse {
  wallet: WalletItem;
  book_balance: number;
  actual_balance: number;
  difference: number;
  transaction_id?: string | null;
}

export function ReconcileWalletModal({ wallet, onClose }: ReconcileWalletModalProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [actualBalance, setActualBalance] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!wallet) return;
    setActualBalance(String(Math.max(0, wallet.current_balance)));
    setNote('');
  }, [wallet]);

  const mutation = useMutation({
    mutationFn: () => {
      if (!wallet) throw new Error('No wallet selected');
      return apiRequest<ReconcileResponse>(`/wallets/${wallet.id}/reconcile`, {
        method: 'POST',
        body: JSON.stringify({
          actual_balance: Math.round(Number(actualBalance || '0')),
          note: note.trim(),
        }),
      });
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['wallets'] });
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
      if (res.difference === 0) {
        toast.info(t('wallets.reconcileMatchedToast'));
      } else {
        toast.success(t('wallets.reconcileSavedToast'));
      }
      onClose();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('common.error'));
    },
  });

  if (!wallet) return null;

  const parsedActual = Math.round(Number(actualBalance || '0'));
  const diff = parsedActual - wallet.current_balance;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#132A23]/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
        className="w-full max-w-md rounded-3xl border border-[#DCEBE4] bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E6F7EF] text-emerald-700">
              <Scale className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#132A23]">
                {t('wallets.reconcileTitle')} · {wallet.name}
              </h2>
              <p className="mt-0.5 text-xs text-[#5B736B]">{t('wallets.reconcileDesc')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="flex items-center justify-between rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8] px-4 py-3 text-xs">
            <span className="font-medium text-[#5B736B]">{t('wallets.bookBalanceLabel')}</span>
            <span className="font-extrabold text-[#132A23] tabular-nums">
              {formatIDR(wallet.current_balance)}
            </span>
          </div>

          <div>
            <label htmlFor="reconcile-actual" className="block text-xs font-semibold text-[#132A23]">
              {t('wallets.actualBalanceLabel')}
            </label>
            <CurrencyInput
              id="reconcile-actual"
              required
              value={actualBalance}
              onValueChange={setActualBalance}
              className="mt-1 w-full rounded-xl border border-slate-300 py-2.5 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-[#DCEBE4]/80 bg-slate-50 px-4 py-2.5 text-xs">
            <span className="font-medium text-[#5B736B]">{t('wallets.differenceLabel')}</span>
            <span
              className={`font-extrabold tabular-nums ${
                diff > 0 ? 'text-emerald-700' : diff < 0 ? 'text-rose-600' : 'text-slate-500'
              }`}
            >
              {diff > 0 ? '+' : ''}
              {formatIDR(diff)}
            </span>
          </div>

          <div>
            <label htmlFor="reconcile-note" className="block text-xs font-semibold text-[#132A23]">
              {t('wallets.reconcileNoteLabel')}
            </label>
            <input
              id="reconcile-note"
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('wallets.reconcileNotePlaceholder')}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2 border-t border-[#DCEBE4]/80 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {mutation.isPending ? t('common.saving') : t('wallets.reconcileConfirmBtn')}
          </button>
        </div>
      </form>
    </div>
  );
}
