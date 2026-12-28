import { useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';

function Bone({ className = '' }: { className?: string }) {
  return <div className={`shimmer rounded-md ${className}`} />;
}

function ColdStartNotice() {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 4000);
    return () => window.clearTimeout(timer);
  }, []);

  if (!slow) return null;

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-center text-xs text-amber-800">
      Server sedang bangun dari mode hemat daya. Mohon tunggu sebentar...
    </div>
  );
}

/** Ultra-light top bar for fast React.lazy() route transitions (no jarring layout flash). */
export function RouteProgressBar() {
  return (
    <div className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-emerald-100">
      <div className="route-bar h-full w-1/3 rounded-full bg-emerald-600" />
    </div>
  );
}

/** Branded splash loader shown briefly while verifying session on initial boot. */
export function AppSplashLoader() {
  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6"
      role="status"
      aria-label="Menyiapkan FinTrack"
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-600/20">
        <Wallet className="h-7 w-7" />
      </div>
      <p className="mt-4 text-base font-bold tracking-tight text-slate-900">FinTrack</p>
      <div className="mt-3 h-1 w-28 overflow-hidden rounded-full bg-slate-200">
        <div className="route-bar h-full w-1/3 rounded-full bg-emerald-600" />
      </div>
      <div className="mt-5 max-w-sm">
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
          <Bone className="h-6 w-32" />
          <Bone className="h-3.5 w-52" />
        </div>
        <Bone className="h-9 w-32 rounded-xl" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 lg:col-span-2">
          <Bone className="h-3.5 w-36" />
          <Bone className="mt-3 h-9 w-48" />
          <Bone className="mt-5 h-3.5 w-64" />
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6">
          <Bone className="h-3.5 w-28" />
          <Bone className="mt-3 h-9 w-24" />
          <Bone className="mt-5 h-3.5 w-40" />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-2xl border border-slate-200/80 bg-white p-5">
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
    <div className="mt-4 divide-y divide-slate-100" aria-busy="true" aria-label="Memuat transaksi">
      {[1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="flex items-center justify-between py-3.5">
          <div className="space-y-1.5">
            <Bone className="h-4 w-40" />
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
    <div className="mx-auto max-w-3xl space-y-5" aria-busy="true" aria-label="Memuat rencana budget">
      <ColdStartNotice />
      <div className="space-y-2">
        <Bone className="h-6 w-56" />
        <Bone className="h-3.5 w-72" />
      </div>
      <div className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Bone className="h-3.5 w-40" />
            <Bone className="h-10 w-full rounded-xl" />
          </div>
          <div className="space-y-2">
            <Bone className="h-3.5 w-32" />
            <Bone className="h-10 w-full rounded-xl" />
          </div>
        </div>
        <div className="space-y-2.5 pt-2">
          <Bone className="h-3.5 w-48" />
          <Bone className="h-9 w-full rounded-xl" />
          <Bone className="h-9 w-full rounded-xl" />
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
        <div key={i} className="rounded-2xl border border-slate-200/80 bg-white p-5">
          <div className="flex gap-2">
            <Bone className="h-5 w-20 rounded-lg" />
            <Bone className="h-5 w-16 rounded-lg" />
          </div>
          <Bone className="mt-3 h-5 w-44" />
          <Bone className="mt-4 h-6 w-36" />
          <Bone className="mt-2 h-2 w-full rounded-full" />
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
          <div key={i} className="rounded-2xl border border-slate-200/80 bg-white p-5">
            <Bone className="h-3 w-24" />
            <Bone className="mt-2.5 h-6 w-32" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6">
          <Bone className="h-4 w-44" />
          <Bone className="mt-5 h-44 w-full rounded-xl" />
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6">
          <Bone className="h-4 w-40" />
          <Bone className="mt-5 h-44 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/** Mirrors RecurringPage / CategoriesPage: clean 2-column card shells. */
export function ListSkeleton({ cards = 2 }: { cards?: number }) {
  return (
    <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Memuat daftar">
      {Array.from({ length: cards }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-slate-200/80 bg-white p-5">
          <Bone className="h-4 w-24 rounded-lg" />
          <Bone className="mt-3 h-5 w-44" />
          <Bone className="mt-2 h-6 w-32" />
          <Bone className="mt-3 h-3 w-48" />
        </div>
      ))}
    </div>
  );
}
