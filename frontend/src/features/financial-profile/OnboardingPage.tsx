import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import { formatIDR } from '@/lib/money';
import type { FinancialProfile } from '@/types/api';

const TIMEZONES = ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'UTC'];

export function OnboardingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['financial-profile'],
    queryFn: () => apiRequest<{ financial_profile: FinancialProfile }>('/financial-profile'),
  });

  const [paydayDay, setPaydayDay] = useState<string>('25');
  const [nextPaydayOverride, setNextPaydayOverride] = useState<string>('');
  const [openingBalance, setOpeningBalance] = useState<string>('0');
  const [timezone, setTimezone] = useState<string>('Asia/Jakarta');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const p = data?.financial_profile;
    if (p) {
      setPaydayDay(p.payday_day != null ? String(p.payday_day) : '');
      setNextPaydayOverride(p.next_payday_override ?? '');
      setOpeningBalance(String(p.opening_balance ?? 0));
      setTimezone(p.timezone || 'Asia/Jakarta');
    }
  }, [data]);

  const mutation = useMutation({
    mutationFn: () => {
      const parsedDay = paydayDay.trim() ? Number(paydayDay) : null;
      const parsedBalance = Math.max(0, Math.floor(Number(openingBalance || '0')));
      return apiRequest<{ financial_profile: FinancialProfile }>('/financial-profile', {
        method: 'PUT',
        body: JSON.stringify({
          currency_code: 'IDR',
          timezone,
          payday_day: parsedDay,
          next_payday_override: nextPaydayOverride.trim() || null,
          opening_balance: parsedBalance,
        }),
      });
    },
    onSuccess: () => {
      setErrorMsg(null);
      setSavedMsg('Profil finansial & jadwal gajian berhasil disimpan.');
      void queryClient.invalidateQueries({ queryKey: ['financial-profile'] });
      queryClient.removeQueries({ queryKey: ['dashboard'] });
      queryClient.removeQueries({ queryKey: ['budget-current'] });
      queryClient.removeQueries({ queryKey: ['reports'] });
    },
    onError: (err) => {
      setSavedMsg(null);
      setErrorMsg(err instanceof ApiError ? err.message : 'Gagal menyimpan profil finansial.');
    },
  });

  if (isLoading) {
    return <div className="py-12 text-center text-sm text-slate-500">Memuat profil finansial...</div>;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Profil Finansial & Jadwal Gajian</h1>
        <p className="mt-1 text-sm text-slate-600">
          Atur tanggal gajian, zona waktu, dan saldo awal agar FinTrack dapat menghitung siklus budget serta limit aman harian Anda.
        </p>
      </div>

      {savedMsg && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            {savedMsg}
          </span>
          <button
            type="button"
            onClick={() => navigate('/budget')}
            className="font-semibold underline hover:text-emerald-950"
          >
            Lanjut ke Rencana Budget →
          </button>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="payday-day" className="block text-sm font-medium text-slate-700">
              Tanggal Gajian Rutin (1–31)
            </label>
            <input
              id="payday-day"
              type="number"
              min={1}
              max={31}
              value={paydayDay}
              onChange={(e) => setPaydayDay(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              placeholder="Contoh: 25"
            />
            <p className="mt-1 text-xs text-slate-500">
              Jika memilih 31, bulan pendek otomatis memakai hari terakhir bulan tersebut.
            </p>
          </div>

          <div>
            <label htmlFor="next-override" className="block text-sm font-medium text-slate-700">
              Override Gajian Berikutnya (Opsional)
            </label>
            <input
              id="next-override"
              type="date"
              value={nextPaydayOverride}
              onChange={(e) => setNextPaydayOverride(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
            <p className="mt-1 text-xs text-slate-500">
              Gunakan jika jadwal gajian bulan ini berbeda / tidak tetap.
            </p>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="opening-balance" className="block text-sm font-medium text-slate-700">
              Saldo Kas Awal (IDR)
            </label>
            <input
              id="opening-balance"
              type="number"
              min={0}
              step={1}
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
            <p className="mt-1 text-xs text-slate-500">
              Preview: {formatIDR(Number(openingBalance || 0))}
            </p>
          </div>

          <div>
            <label htmlFor="timezone" className="block text-sm font-medium text-slate-700">
              Zona Waktu
            </label>
            <select
              id="timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={mutation.isPending}
            className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {mutation.isPending ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        </div>
      </form>
    </div>
  );
}
