import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  Archive,
  ArrowLeftRight,
  Banknote,
  Building2,
  Pencil,
  Plus,
  Smartphone,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/feedback/ConfirmDialog';
import { SavingsSkeleton } from '@/components/feedback/PageSkeleton';
import { useToast } from '@/components/feedback/ToastContext';
import { PageHeader } from '@/components/layout/PageHeader';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { apiRequest, ApiError } from '@/lib/api-client';
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type { WalletColor, WalletItem, WalletsOverview, WalletType } from '@/types/api';

const WALLET_TYPE_META: Record<WalletType, { icon: LucideIcon }> = {
  bank: { icon: Building2 },
  ewallet: { icon: Smartphone },
  cash: { icon: Banknote },
  other: { icon: Wallet },
};

const PRESET_COLOR_HEX: Record<string, string> = {
  emerald: '#10b981',
  sky: '#0ea5e9',
  violet: '#8b5cf6',
  amber: '#f59e0b',
  rose: '#f43f5e',
  slate: '#64748b',
};

const COLOR_STYLES: Record<string, { badge: string; dot: string; accent: string }> = {
  emerald: { badge: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500', accent: 'border-emerald-200/80' },
  sky: { badge: 'bg-sky-50 text-sky-700', dot: 'bg-sky-500', accent: 'border-sky-200/80' },
  violet: { badge: 'bg-violet-50 text-violet-700', dot: 'bg-violet-500', accent: 'border-violet-200/80' },
  amber: { badge: 'bg-amber-50 text-amber-700', dot: 'bg-amber-500', accent: 'border-amber-200/80' },
  rose: { badge: 'bg-rose-50 text-rose-700', dot: 'bg-rose-500', accent: 'border-rose-200/80' },
  slate: { badge: 'bg-slate-100 text-slate-700', dot: 'bg-slate-500', accent: 'border-slate-200/80' },
};

const WALLET_COLORS = ['emerald', 'sky', 'violet', 'amber', 'rose', 'slate'] as const;

function isCustomHex(c: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(c);
}

function toPickerHex(c: string): string {
  if (isCustomHex(c)) return c;
  return PRESET_COLOR_HEX[c] ?? '#10b981';
}

function getLocalTodayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function WalletsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: overview, isLoading } = useQuery({
    queryKey: queryKeys.wallets(false),
    queryFn: () => apiRequest<WalletsOverview>('/wallets'),
  });

  // Create / Edit Wallet modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<WalletItem | null>(null);
  const [name, setName] = useState('');
  const [walletType, setWalletType] = useState<WalletType>('bank');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [color, setColor] = useState<WalletColor>('emerald');

  // Archive confirm state
  const [archivingWallet, setArchivingWallet] = useState<WalletItem | null>(null);

  // Transfer modal state
  const [transferOpen, setTransferOpen] = useState(false);
  const [fromWalletId, setFromWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferAdminFee, setTransferAdminFee] = useState('');
  const [transferDate, setTransferDate] = useState(getLocalTodayISO);
  const [transferNote, setTransferNote] = useState('');
  const [transferErr, setTransferErr] = useState<string | null>(null);

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.walletsRoot });
    void queryClient.invalidateQueries({ queryKey: queryKeys.transactionsRoot });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
  };

  const saveWalletMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        wallet_type: walletType,
        opening_balance: Math.floor(Number(openingBalance || '0')),
        color,
      };
      if (editingWallet) {
        return apiRequest<{ wallet: WalletItem }>(`/wallets/${editingWallet.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiRequest<{ wallet: WalletItem }>('/wallets', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      setFormOpen(false);
      invalidateAll();
      toast.success(editingWallet ? t('wallets.updatedToast') : t('wallets.createdToast'));
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('common.error'));
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiRequest<{ wallet: WalletItem }>(`/wallets/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setArchivingWallet(null);
      invalidateAll();
      toast.success(t('wallets.archivedToast'));
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t('common.error'));
    },
  });

  const transferMutation = useMutation({
    mutationFn: () => {
      const amountNum = Math.floor(Number(transferAmount || '0'));
      const feeNum = Math.max(0, Math.floor(Number(transferAdminFee || '0')));
      const fromName = wallets.find((w) => w.id === fromWalletId)?.name ?? '';
      const toName = wallets.find((w) => w.id === toWalletId)?.name ?? '';
      const desc = transferNote.trim() || `${t('wallets.transferLabel')} ${fromName} → ${toName}`;
      return apiRequest('/transactions', {
        method: 'POST',
        body: JSON.stringify({
          transaction_type: 'transfer',
          wallet_id: fromWalletId,
          destination_wallet_id: toWalletId,
          amount: amountNum,
          admin_fee: feeNum,
          description: desc,
          occurred_at: new Date(`${transferDate}T12:00:00`).toISOString(),
        }),
      });
    },
    onSuccess: () => {
      setTransferOpen(false);
      setTransferAmount('');
      setTransferAdminFee('');
      setTransferNote('');
      setTransferErr(null);
      invalidateAll();
      toast.success(t('wallets.transferToast'));
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : t('common.error');
      setTransferErr(msg);
      toast.error(msg);
    },
  });

  const wallets = overview?.wallets ?? [];

  const openCreateModal = () => {
    setEditingWallet(null);
    setName('');
    setWalletType('bank');
    setOpeningBalance('0');
    setColor('emerald');
    setFormOpen(true);
  };

  const openEditModal = (w: WalletItem) => {
    setEditingWallet(w);
    setName(w.name);
    setWalletType(w.wallet_type);
    setOpeningBalance(String(w.opening_balance));
    setColor(w.color);
    setFormOpen(true);
  };

  const openTransferModal = (preselectFromId?: string) => {
    if (wallets.length < 2) {
      toast.info(t('wallets.transferNeedTwo'));
      return;
    }
    const src = preselectFromId ?? wallets[0].id;
    const dst = wallets.find((w) => w.id !== src)?.id ?? '';
    setFromWalletId(src);
    setToWalletId(dst);
    setTransferAmount('');
    setTransferAdminFee('');
    setTransferDate(getLocalTodayISO());
    setTransferNote('');
    setTransferErr(null);
    setTransferOpen(true);
  };

  const handleTransferSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromWalletId || !toWalletId || fromWalletId === toWalletId) {
      setTransferErr(t('wallets.transferSameErr'));
      return;
    }
    if (Number(transferAmount || '0') <= 0) return;
    setTransferErr(null);
    transferMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('wallets.title')}
        description={t('wallets.desc')}
        actions={
          <>
            {wallets.length >= 2 && (
              <button
                type="button"
                onClick={() => openTransferModal()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-[#E6F7EF] px-4 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
              >
                <ArrowLeftRight className="h-4 w-4" />
                {t('wallets.transferBtn')}
              </button>
            )}
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              {t('wallets.newWallet')}
            </button>
          </>
        }
      />

      {/* Total Combined Balance Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#064E3B] via-[#065F46] to-[#047857] p-6 text-white shadow-lg shadow-emerald-950/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-emerald-300/15 blur-2xl"
        />
        <p className="text-xs font-medium text-emerald-100/85">{t('wallets.totalBalance')}</p>
        <p className="mt-2 text-3xl font-extrabold tracking-tight tabular-nums sm:text-4xl">
          <AnimatedIDR value={overview?.total_balance ?? 0} />
        </p>
        <p className="mt-1.5 text-xs text-emerald-100/80">
          {t('wallets.activeWalletsCount', { count: overview?.active_count ?? 0 })}
        </p>
      </section>

      {/* Wallets Grid */}
      {isLoading ? (
        <SavingsSkeleton />
      ) : wallets.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#DCEBE4] bg-white p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E6F7EF] text-emerald-600">
            <Wallet className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-semibold text-[#132A23]">{t('wallets.emptyTitle')}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[#5B736B]">{t('wallets.emptyDesc')}</p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            {t('wallets.createFirst')}
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {wallets.map((w) => {
            const Icon = WALLET_TYPE_META[w.wallet_type]?.icon ?? Wallet;
            const customHex = isCustomHex(w.color) ? w.color : null;
            const style = COLOR_STYLES[w.color] ?? COLOR_STYLES.emerald;
            return (
              <div
                key={w.id}
                style={customHex ? { borderColor: `${customHex}55` } : undefined}
                className={`flex flex-col justify-between rounded-3xl border bg-white p-5 shadow-xs transition hover:border-emerald-300 ${
                  customHex ? '' : style.accent
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <span
                        style={
                          customHex
                            ? { backgroundColor: `${customHex}1A`, color: customHex }
                            : undefined
                        }
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                          customHex ? '' : style.badge
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-bold text-[#132A23]">{w.name}</h3>
                        <p className="text-[11px] font-medium text-[#5B736B]">
                          {t(`wallets.types.${w.wallet_type}`, { defaultValue: w.wallet_type })}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(w)}
                        aria-label={t('common.edit')}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setArchivingWallet(w)}
                        aria-label={t('categories.archiveBtn')}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <p
                    className={`mt-4 text-2xl font-extrabold tabular-nums ${
                      w.current_balance < 0 ? 'text-rose-600' : 'text-[#132A23]'
                    }`}
                  >
                    <AnimatedIDR value={w.current_balance} />
                  </p>
                  <p className="mt-1 text-[11px] text-[#5B736B]">
                    {t('wallets.openingLabel')} {formatIDR(w.opening_balance)}
                  </p>
                </div>

                {wallets.length >= 2 && (
                  <div className="mt-4 border-t border-[#DCEBE4]/70 pt-3">
                    <button
                      type="button"
                      onClick={() => openTransferModal(w.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      {t('wallets.transferFromHere')}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Wallet Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
          onClick={() => setFormOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) saveWalletMutation.mutate();
            }}
            className="w-full max-w-md rounded-3xl border border-[#DCEBE4] bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#132A23]">
                {editingWallet ? t('wallets.editModalTitle') : t('wallets.createModalTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label={t('common.close')}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="wallet-name" className="block text-xs font-semibold text-[#132A23]">
                  {t('wallets.nameLabel')}
                </label>
                <input
                  id="wallet-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('wallets.namePlaceholder')}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="wallet-type" className="block text-xs font-semibold text-[#132A23]">
                    {t('wallets.typeLabel')}
                  </label>
                  <select
                    id="wallet-type"
                    value={walletType}
                    onChange={(e) => setWalletType(e.target.value as WalletType)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
                  >
                    <option value="bank">{t('wallets.types.bank')}</option>
                    <option value="ewallet">{t('wallets.types.ewallet')}</option>
                    <option value="cash">{t('wallets.types.cash')}</option>
                    <option value="other">{t('wallets.types.other')}</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="wallet-opening" className="block text-xs font-semibold text-[#132A23]">
                    {t('wallets.openingBalanceLabel')}
                  </label>
                  <CurrencyInput
                    id="wallet-opening"
                    value={openingBalance}
                    onValueChange={setOpeningBalance}
                    className="mt-1 w-full rounded-xl border border-slate-300 py-2.5 pr-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#132A23]">{t('wallets.colorLabel')}</span>
                <div className="mt-2 flex flex-wrap items-center gap-2.5">
                  {WALLET_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={c}
                      onClick={() => setColor(c)}
                      className={`flex h-7 w-7 items-center justify-center rounded-full transition ${
                        color === c ? 'ring-2 ring-emerald-600 ring-offset-2' : ''
                      }`}
                    >
                      <span className={`h-5 w-5 rounded-full ${COLOR_STYLES[c].dot}`} />
                    </button>
                  ))}

                  <span className="mx-0.5 h-5 w-px bg-slate-200" aria-hidden="true" />

                  <label
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                      isCustomHex(color)
                        ? 'border-emerald-500 bg-emerald-50/50 text-[#132A23] ring-2 ring-emerald-600 ring-offset-1'
                        : 'border-slate-300 bg-white text-slate-600 hover:border-slate-400'
                    }`}
                  >
                    <span
                      className="h-4 w-4 shrink-0 rounded-full border border-black/15"
                      style={{ backgroundColor: toPickerHex(color) }}
                    />
                    <span className="font-mono text-[11px]">
                      {isCustomHex(color) ? color.toUpperCase() : t('wallets.customColor')}
                    </span>
                    <input
                      type="color"
                      aria-label={t('wallets.customColor')}
                      value={toPickerHex(color)}
                      onChange={(e) => setColor(e.target.value.toLowerCase())}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-[#DCEBE4]/80 pt-4">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={saveWalletMutation.isPending}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {saveWalletMutation.isPending ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Transfer Between Wallets Modal */}
      {transferOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
          onClick={() => setTransferOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleTransferSubmit}
            className="w-full max-w-md rounded-3xl border border-[#DCEBE4] bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#132A23]">{t('wallets.transferModalTitle')}</h2>
                <p className="mt-0.5 text-xs text-[#5B736B]">{t('wallets.transferModalDesc')}</p>
              </div>
              <button
                type="button"
                onClick={() => setTransferOpen(false)}
                aria-label={t('common.close')}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tr-from" className="block text-xs font-semibold text-[#132A23]">
                    {t('wallets.fromWalletLabel')}
                  </label>
                  <select
                    id="tr-from"
                    required
                    value={fromWalletId}
                    onChange={(e) => setFromWalletId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({formatIDR(w.current_balance)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="tr-to" className="block text-xs font-semibold text-[#132A23]">
                    {t('wallets.toWalletLabel')}
                  </label>
                  <select
                    id="tr-to"
                    required
                    value={toWalletId}
                    onChange={(e) => setToWalletId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({formatIDR(w.current_balance)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tr-amount" className="block text-xs font-semibold text-[#132A23]">
                    {t('transactions.amountLabel')}
                  </label>
                  <CurrencyInput
                    id="tr-amount"
                    required
                    value={transferAmount}
                    onValueChange={setTransferAmount}
                    placeholder="500.000"
                    className="mt-1 w-full rounded-xl border border-slate-300 py-2 pr-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="tr-fee" className="block text-xs font-semibold text-[#132A23]">
                    {t('transactions.adminFeeLabel')}
                  </label>
                  <CurrencyInput
                    id="tr-fee"
                    value={transferAdminFee}
                    onValueChange={setTransferAdminFee}
                    placeholder="1.000"
                    className="mt-1 w-full rounded-xl border border-slate-300 py-2 pr-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="tr-date" className="block text-xs font-semibold text-[#132A23]">
                  {t('transactions.dateLabel')}
                </label>
                <input
                  id="tr-date"
                  type="date"
                  required
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="tr-note" className="block text-xs font-semibold text-[#132A23]">
                  {t('transactions.descriptionLabel')}
                </label>
                <input
                  id="tr-note"
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  placeholder={t('wallets.transferNotePlaceholder')}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {transferErr && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {transferErr}
                </p>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-[#DCEBE4]/80 pt-4">
              <button
                type="button"
                onClick={() => setTransferOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={transferMutation.isPending}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {transferMutation.isPending ? t('common.saving') : t('wallets.transferBtn')}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(archivingWallet)}
        title={t('wallets.archiveTitle')}
        description={archivingWallet ? t('wallets.archiveDesc', { name: archivingWallet.name }) : ''}
        confirmLabel={t('categories.archiveBtn')}
        isLoading={archiveMutation.isPending}
        onCancel={() => setArchivingWallet(null)}
        onConfirm={() => {
          if (archivingWallet) archiveMutation.mutate(archivingWallet.id);
        }}
      />
    </div>
  );
}
