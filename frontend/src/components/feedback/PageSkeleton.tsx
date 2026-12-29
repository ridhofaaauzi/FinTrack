import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Coins, TrendingUp, Wallet } from 'lucide-react';

function Bone({ className = '' }: { className?: string }) {
  return <div className={`shimmer rounded-xl ${className}`} />;
}

export function ColdStartNotice() {
  const { t } = useTranslation();
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 4000);
    return () => window.clearTimeout(timer);
  }, []);

  if (!slow) return null;

  return (
    <div className="rounded-2xl border border-amber-200/80 bg-amber-50/80 px-4 py-2.5 text-center text-xs text-amber-800">
      {t('common.coldStart')}
    </div>
  );
}

/** Ultra-light top bar for fast React.lazy() route transitions. */
export function RouteProgressBar() {
  return (
    <div className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-emerald-100">
      <div className="route-bar h-full w-1/3 rounded-full bg-emerald-600" />
    </div>
  );
}

const hopIcons = [
  { Icon: Wallet, delay: '0ms' },
  { Icon: Coins, delay: '160ms' },
  { Icon: TrendingUp, delay: '320ms' },
];

/** Playful branded splash loader inspired by DateBite's hopping icon pill. */
export function AppSplashLoader() {
  const { t } = useTranslation();
  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#F5FBF8] px-6 text-center"
      role="status"
      aria-live="polite"
      aria-label={t('common.preparingApp')}
    >
      <div className="flex items-end gap-3.5 rounded-full bg-[#E6F7EF] px-7 py-4 text-emerald-600 shadow-xs ring-1 ring-emerald-500/15">
        {hopIcons.map(({ Icon, delay }, idx) => (
          <span
            key={idx}
            className="animate-fin-hop inline-flex"
            style={{ animationDelay: delay }}
            aria-hidden="true"
          >
            <Icon className="h-6 w-6" />
          </span>
        ))}
      </div>

      <div className="space-y-1">
        <p className="text-base font-extrabold text-[#132A23]">FinTrack</p>
        <p className="text-xs text-[#5B736B]">{t('common.preparingApp')}</p>
      </div>

      <div className="mt-2 max-w-sm">
        <ColdStartNotice />
      </div>
    </div>
  );
}

/** Mirrors DashboardPage: hero limit + countdown + 4 metric cards. */
export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Memuat dashboard">
      <ColdStartNotice />
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <Bone className="h-7 w-48" />
          <Bone className="h-3.5 w-60" />
        </div>
        <Bone className="h-10 w-36 rounded-2xl" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 shadow-xs lg:col-span-2">
          <Bone className="h-3.5 w-36" />
          <Bone className="mt-3 h-10 w-52" />
          <Bone className="mt-5 h-3.5 w-64" />
        </div>
        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 shadow-xs">
          <Bone className="h-3.5 w-28" />
          <Bone className="mt-3 h-10 w-24" />
          <Bone className="mt-5 h-3.5 w-40" />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
            <Bone className="h-3 w-28" />
            <Bone className="mt-2.5 h-6 w-32" />
            <Bone className="mt-2 h-2.5 w-36" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Mirrors TransactionsPage: compact list rows inside white card. */
export function TransactionsSkeleton() {
  return (
    <div className="mt-4 divide-y divide-[#DCEBE4]/60" aria-busy="true" aria-label="Memuat transaksi">
      {[1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="flex items-center justify-between py-3.5">
          <div className="space-y-1.5">
            <Bone className="h-4 w-44" />
            <Bone className="h-3 w-28" />
          </div>
          <Bone className="h-4 w-24" />
        </div>
      ))}
    </div>
  );
}

/** Mirrors BudgetPlanPage: income/basis fields + allocation rows. */
export function BudgetSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Memuat rencana budget">
      <ColdStartNotice />
      <div className="space-y-2">
        <Bone className="h-7 w-60" />
        <Bone className="h-3.5 w-72" />
      </div>
      <div className="space-y-5 rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 shadow-xs">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Bone className="h-3.5 w-40" />
            <Bone className="h-10 w-full rounded-2xl" />
          </div>
          <div className="space-y-2">
            <Bone className="h-3.5 w-32" />
            <Bone className="h-10 w-full rounded-2xl" />
          </div>
        </div>
        <div className="space-y-2.5 pt-2">
          <Bone className="h-3.5 w-48" />
          <Bone className="h-10 w-full rounded-2xl" />
          <Bone className="h-10 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

/** Mirrors SavingsPage: 2 goal cards with progress bar lines. */
export function SavingsSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Memuat target tabungan">
      {[1, 2].map((i) => (
        <div key={i} className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
          <div className="flex gap-2">
            <Bone className="h-5 w-20 rounded-full" />
            <Bone className="h-5 w-16 rounded-full" />
          </div>
          <Bone className="mt-3 h-5 w-44" />
          <Bone className="mt-4 h-6 w-36" />
          <Bone className="mt-2 h-2.5 w-full rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Mirrors ReportsPage: 4 summary metrics + 2 chart card shells. */
export function ReportsSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Memuat laporan">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
            <Bone className="h-3 w-24" />
            <Bone className="mt-2.5 h-6 w-32" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 shadow-xs">
          <Bone className="h-4 w-44" />
          <Bone className="mt-5 h-44 w-full rounded-2xl" />
        </div>
        <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 shadow-xs">
          <Bone className="h-4 w-40" />
          <Bone className="mt-5 h-44 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

/** Mirrors RecurringPage: clean 2-column card shells. */
export function ListSkeleton({ cards = 2 }: { cards?: number }) {
  return (
    <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Memuat daftar">
      {Array.from({ length: cards }).map((_, i) => (
        <div key={i} className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
          <Bone className="h-5 w-24 rounded-full" />
          <Bone className="mt-3 h-5 w-44" />
          <Bone className="mt-2 h-6 w-32" />
          <Bone className="mt-3 h-3 w-48" />
        </div>
      ))}
    </div>
  );
}

/** Mirrors CategoriesPage: 2 grouped category cards (Pengeluaran & Pemasukan). */
export function CategoriesSkeleton() {
  return (
    <div className="grid gap-6 md:grid-cols-2" aria-busy="true" aria-label="Memuat kategori">
      {[1, 2].map((group) => (
        <div key={group} className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
          <Bone className="h-4 w-40" />
          <div className="mt-4 space-y-2.5">
            {[1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between rounded-xl border border-[#DCEBE4]/50 px-3.5 py-2.5"
              >
                <Bone className="h-4 w-32" />
                <Bone className="h-5 w-14 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Mirrors OnboardingPage: financial profile card + account security card. */
export function ProfileSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Memuat profil dan gajian">
      <ColdStartNotice />
      <div className="space-y-2">
        <Bone className="h-7 w-56" />
        <Bone className="h-3.5 w-80" />
      </div>

      {[1, 2].map((card) => (
        <div key={card} className="space-y-5 rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 shadow-xs">
          <Bone className="h-5 w-44" />
          <div className="grid gap-5 sm:grid-cols-2">
            {[1, 2].map((field) => (
              <div key={field} className="space-y-2">
                <Bone className="h-3.5 w-32" />
                <Bone className="h-10 w-full rounded-xl" />
              </div>
            ))}
          </div>
          <div className="flex justify-end border-t border-slate-100 pt-4">
            <Bone className="h-10 w-40 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Mirrors WorkLogsPage: summary cards + attendance list. */
export function WorkLogsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Memuat hari kerja dan lembur">
      <ColdStartNotice />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Bone className="h-7 w-52" />
          <Bone className="h-3.5 w-72" />
        </div>
        <Bone className="h-10 w-44 rounded-2xl" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
            <Bone className="h-3 w-28" />
            <Bone className="mt-2.5 h-6 w-32" />
            <Bone className="mt-2 h-2.5 w-24" />
          </div>
        ))}
      </div>
      <div className="rounded-3xl border border-[#DCEBE4]/80 bg-white p-5 shadow-xs">
        <Bone className="h-4 w-44" />
        <div className="mt-4 divide-y divide-[#DCEBE4]/60">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="flex items-center justify-between py-3">
              <div className="space-y-1.5">
                <Bone className="h-4 w-36" />
                <Bone className="h-3 w-24" />
              </div>
              <Bone className="h-4 w-24" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
