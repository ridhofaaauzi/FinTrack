import { useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';

function ColdStartNotice() {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 4000);
    return () => window.clearTimeout(timer);
  }, []);

  if (!slow) return null;

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-xs text-amber-800">
      Server sedang bangun dari mode hemat daya (cold start). Mohon tunggu beberapa detik, data Anda
      akan segera tampil otomatis...
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Memuat dashboard">
      <ColdStartNotice />
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-7 w-40 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-4 w-56 animate-pulse rounded-lg bg-slate-200/70" />
        </div>
        <div className="h-10 w-36 animate-pulse rounded-xl bg-slate-200" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="h-44 animate-pulse rounded-2xl bg-slate-200 lg:col-span-2" />
        <div className="h-44 animate-pulse rounded-2xl bg-slate-200/80" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-200/80" />
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />
        <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />
      </div>
    </div>
  );
}

export function PageCardsSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Memuat halaman">
      <ColdStartNotice />
      <div className="h-7 w-48 animate-pulse rounded-lg bg-slate-200" />
      <div className="grid gap-4 sm:grid-cols-2">
        {Array.from({ length: cards }).map((_, i) => (
          <div key={i} className="h-36 animate-pulse rounded-2xl bg-slate-200/80" />
        ))}
      </div>
    </div>
  );
}

export function AppSplashLoader() {
  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6"
      role="status"
      aria-label="Menyiapkan FinTrack"
    >
      <div className="relative flex items-center justify-center">
        <span className="absolute h-20 w-20 animate-ping rounded-3xl bg-emerald-400/20" />
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-600/25">
          <Wallet className="h-8 w-8" />
        </div>
      </div>

      <p className="mt-5 text-lg font-bold tracking-tight text-slate-900">FinTrack</p>
      <p className="mt-0.5 text-xs text-slate-500">Payday Budgeting &amp; Cash Flow</p>

      <div className="mt-5 h-1.5 w-36 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-emerald-500 to-teal-500" />
      </div>

      <div className="mt-6 max-w-sm">
        <ColdStartNotice />
      </div>
    </div>
  );
}
