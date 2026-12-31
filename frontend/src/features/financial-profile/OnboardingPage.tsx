import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { ProfileSkeleton } from '@/components/feedback/PageSkeleton';
import { PageHeader } from '@/components/layout/PageHeader';
import { useToast } from '@/components/feedback/ToastContext';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { PasswordInput, PasswordStrengthMeter } from '@/components/ui/PasswordInput';
import { useAuth } from '@/features/auth/AuthContext';
import { apiRequest, ApiError } from '@/lib/api-client';
import { computePP35HourlyRate } from '@/lib/overtime';
import type { FinancialProfile, PayScheme, User, WorkDaysSchedule } from '@/types/api';

const TIMEZONES = ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'UTC'];

function countWorkingDaysInCurrentMonth(schedule: WorkDaysSchedule): number {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  let count = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const wd = new Date(year, month, day).getDay(); // 0=Sun..6=Sat
    if (schedule === 'mon_fri' && wd >= 1 && wd <= 5) count++;
    if (schedule === 'mon_sat' && wd >= 1 && wd <= 6) count++;
  }
  return Math.max(1, count);
}

export function OnboardingPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user, setUserProfile } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ['financial-profile'],
    queryFn: () => apiRequest<{ financial_profile: FinancialProfile }>('/financial-profile'),
  });

  // Financial profile state
  const [paydayDay, setPaydayDay] = useState<string>('25');
  const [nextPaydayOverride, setNextPaydayOverride] = useState<string>('');
  const [openingBalance, setOpeningBalance] = useState<string>('0');
  const [timezone, setTimezone] = useState<string>('Asia/Jakarta');
  const [payScheme, setPayScheme] = useState<PayScheme>('monthly');
  const [dailyRate, setDailyRate] = useState<string>('220000');
  const [overtimeHourlyRate, setOvertimeHourlyRate] = useState<string>('0');
  const [workDaysSchedule, setWorkDaysSchedule] = useState<WorkDaysSchedule>('mon_fri');
  const [targetWorkDays, setTargetWorkDays] = useState<string>(() => String(countWorkingDaysInCurrentMonth('mon_fri')));
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveTargetWorkDays =
    workDaysSchedule === 'manual'
      ? Math.min(31, Math.max(1, Math.floor(Number(targetWorkDays || '22'))))
      : countWorkingDaysInCurrentMonth(workDaysSchedule);

  const currentMonthLabel = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-US' : 'id-ID', {
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  // Account & password state
  const [displayName, setDisplayName] = useState(user?.display_name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setDisplayName(user.display_name);
      setEmail(user.email);
    }
  }, [user]);

  useEffect(() => {
    const p = data?.financial_profile;
    if (p) {
      setPaydayDay(p.payday_day != null ? String(p.payday_day) : '');
      setNextPaydayOverride(p.next_payday_override ?? '');
      setOpeningBalance(String(p.opening_balance ?? 0));
      setTimezone(p.timezone || 'Asia/Jakarta');
      setPayScheme(p.pay_scheme ?? 'monthly');
      setDailyRate(String(p.daily_rate ?? 0));
      setOvertimeHourlyRate(String(p.overtime_hourly_rate ?? 0));
      const sched: WorkDaysSchedule = p.work_days_schedule ?? 'mon_fri';
      setWorkDaysSchedule(sched);
      setTargetWorkDays(
        String(sched === 'manual' ? (p.target_work_days ?? 22) : countWorkingDaysInCurrentMonth(sched)),
      );
    }
  }, [data]);

  const mutation = useMutation({
    mutationFn: () => {
      const parsedDay = paydayDay.trim() ? Number(paydayDay) : null;
      const parsedBalance = Math.max(0, Math.floor(Number(openingBalance || '0')));
      const parsedDailyRate = Math.max(0, Math.floor(Number(dailyRate || '0')));
      const parsedOvertimeRate = Math.max(0, Math.floor(Number(overtimeHourlyRate || '0')));
      return apiRequest<{ financial_profile: FinancialProfile }>('/financial-profile', {
        method: 'PUT',
        body: JSON.stringify({
          currency_code: 'IDR',
          timezone,
          payday_day: parsedDay,
          next_payday_override: nextPaydayOverride.trim() || null,
          opening_balance: parsedBalance,
          pay_scheme: payScheme,
          daily_rate: parsedDailyRate,
          overtime_hourly_rate: parsedOvertimeRate,
          target_work_days: effectiveTargetWorkDays,
          work_days_schedule: workDaysSchedule,
        }),
      });
    },
    onSuccess: () => {
      setErrorMsg(null);
      setSavedMsg('Profil finansial & jadwal gajian berhasil disimpan.');
      toast.success('Profil finansial & jadwal gajian disimpan.');
      void queryClient.invalidateQueries({ queryKey: ['financial-profile'] });
      void queryClient.invalidateQueries({ queryKey: ['work-logs'] });
      queryClient.removeQueries({ queryKey: ['dashboard'] });
      queryClient.removeQueries({ queryKey: ['budget-current'] });
      queryClient.removeQueries({ queryKey: ['reports'] });
    },
    onError: (err) => {
      setSavedMsg(null);
      const msg = err instanceof ApiError ? err.message : 'Gagal menyimpan profil finansial.';
      setErrorMsg(msg);
      toast.error(msg);
    },
  });

  const accountMutation = useMutation({
    mutationFn: () => {
      const payload: Record<string, string> = {
        display_name: displayName.trim(),
        email: email.trim(),
      };
      if (newPassword.trim()) {
        payload.current_password = currentPassword;
        payload.new_password = newPassword;
      }
      return apiRequest<{ user: User }>('/me', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (res) => {
      const changedPass = Boolean(newPassword.trim());
      setUserProfile(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordError(null);
      toast.success(
        changedPass
          ? 'Profil & password diperbarui. Sesi di perangkat lain telah dicabut.'
          : 'Informasi akun berhasil diperbarui.',
      );
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui akun.');
    },
  });

  if (isLoading) {
    return <ProfileSkeleton />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('pages.profileTitle')}
        description={t('pages.profileDesc')}
      />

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

      {/* Financial Profile Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
        className="space-y-5 rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 shadow-xs"
      >
        <h2 className="text-base font-semibold text-slate-900">{t('profile.paydaySectionTitle')}</h2>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="payday-day" className="block text-sm font-medium text-slate-700">
              {t('profile.paydayDayLabel')}
            </label>
            <input
              id="payday-day"
              type="number"
              min={1}
              max={31}
              value={paydayDay}
              onChange={(e) => setPaydayDay(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              placeholder="25"
            />
            <p className="mt-1 text-xs text-slate-500">
              {t('profile.paydayDayHint')}
            </p>
          </div>

          <div>
            <label htmlFor="next-override" className="block text-sm font-medium text-slate-700">
              {t('profile.nextOverrideLabel')}
            </label>
            <input
              id="next-override"
              type="date"
              value={nextPaydayOverride}
              onChange={(e) => setNextPaydayOverride(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
            <p className="mt-1 text-xs text-slate-500">
              {t('profile.nextOverrideHint')}
            </p>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="opening-balance" className="block text-sm font-medium text-slate-700">
              {t('profile.openingBalanceLabel')}
            </label>
            <CurrencyInput
              id="opening-balance"
              value={openingBalance}
              onValueChange={setOpeningBalance}
              placeholder="4.500.000"
              className="mt-1 w-full rounded-xl border border-slate-300 pr-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
            <p className="mt-1 text-xs text-slate-500">
              {t('profile.preview')} <AnimatedIDR value={Number(openingBalance || 0)} />
            </p>
          </div>

          <div>
            <label htmlFor="timezone" className="block text-sm font-medium text-slate-700">
              {t('profile.timezoneLabel')}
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

        {/* Skema Gaji (Bulanan Tetap vs Harian + Lembur) */}
        <div className="space-y-4 border-t border-slate-100 pt-5">
          <div>
            <span className="block text-sm font-semibold text-slate-900">{t('profile.paySchemeTitle')}</span>
            <p className="mt-0.5 text-xs text-slate-500">
              {t('profile.paySchemeDesc')}
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-2xl bg-[#E6F7EF]/70 p-1">
              <button
                type="button"
                onClick={() => setPayScheme('monthly')}
                className={`rounded-xl py-2 text-xs font-semibold transition sm:text-sm ${
                  payScheme === 'monthly'
                    ? 'bg-white text-[#132A23] shadow-xs'
                    : 'text-[#5B736B] hover:text-[#132A23]'
                }`}
              >
                {t('profile.schemeMonthly')}
              </button>
              <button
                type="button"
                onClick={() => setPayScheme('daily')}
                className={`rounded-xl py-2 text-xs font-semibold transition sm:text-sm ${
                  payScheme === 'daily'
                    ? 'bg-white text-[#132A23] shadow-xs'
                    : 'text-[#5B736B] hover:text-[#132A23]'
                }`}
              >
                {t('profile.schemeDaily')}
              </button>
            </div>
          </div>

          {payScheme === 'daily' && (
            <div className="space-y-4 rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8]/70 p-4">
              {/* Work Days Schedule Mode Selector */}
              <div>
                <span className="block text-xs font-semibold text-slate-700">
                  {t('profile.workDaysScheduleLabel')}
                </span>
                <div className="mt-1.5 grid grid-cols-1 gap-1.5 rounded-2xl bg-[#E6F7EF]/70 p-1 sm:grid-cols-3">
                  {(
                    [
                      { value: 'mon_fri', label: t('profile.scheduleMonFri') },
                      { value: 'mon_sat', label: t('profile.scheduleMonSat') },
                      { value: 'manual', label: t('profile.scheduleManual') },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setWorkDaysSchedule(opt.value);
                        if (opt.value !== 'manual') {
                          setTargetWorkDays(String(countWorkingDaysInCurrentMonth(opt.value)));
                        }
                      }}
                      className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                        workDaysSchedule === opt.value
                          ? 'bg-white text-[#132A23] shadow-xs'
                          : 'text-[#5B736B] hover:text-[#132A23]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="daily-rate" className="block text-xs font-semibold text-slate-700">
                    {t('profile.dailyRateLabel')}
                  </label>
                  <CurrencyInput
                    id="daily-rate"
                    value={dailyRate}
                    onValueChange={setDailyRate}
                    placeholder="220.000"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="target-work-days" className="block text-xs font-semibold text-slate-700">
                    {t('profile.targetWorkDaysLabel')}
                  </label>
                  {workDaysSchedule === 'manual' ? (
                    <input
                      id="target-work-days"
                      type="number"
                      min={1}
                      max={31}
                      value={targetWorkDays}
                      onChange={(e) => setTargetWorkDays(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                    />
                  ) : (
                    <div
                      id="target-work-days"
                      className="mt-1 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-sm font-semibold text-emerald-900"
                    >
                      <span>
                        {t('profile.autoWorkDaysBadge', {
                          days: effectiveTargetWorkDays,
                          month: currentMonthLabel,
                        })}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="overtime-rate" className="block text-xs font-semibold text-slate-700">
                      {t('profile.overtimeRateLabel')}
                    </label>
                    {Number(dailyRate || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const rate = computePP35HourlyRate(
                            Number(dailyRate || 0),
                            effectiveTargetWorkDays,
                          );
                          if (rate > 0) setOvertimeHourlyRate(String(rate));
                        }}
                        className="shrink-0 text-[11px] font-semibold text-emerald-700 hover:underline"
                      >
                        {t('profile.calcPP35Rate')}
                      </button>
                    )}
                  </div>
                  <CurrencyInput
                    id="overtime-rate"
                    value={overtimeHourlyRate}
                    onValueChange={setOvertimeHourlyRate}
                    placeholder="35.000"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {workDaysSchedule !== 'manual' && (
                <p className="text-[11px] font-medium text-emerald-700">
                  {t('profile.autoWorkDaysHint')}
                </p>
              )}

              <p className="text-xs text-[#5B736B]">
                {t('profile.fullEstimate', { days: effectiveTargetWorkDays })}{' '}
                <strong className="text-[#132A23]">
                  <AnimatedIDR value={Number(dailyRate || 0) * effectiveTargetWorkDays} />
                </strong>{' '}
                {t('profile.fullEstimateHint')}
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={mutation.isPending}
            className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {mutation.isPending ? t('common.saving') : t('profile.savePaydayBtn')}
          </button>
        </div>
      </form>

      {/* Account & Password Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (newPassword.trim() && newPassword !== confirmNewPassword) {
            setPasswordError('Konfirmasi password baru tidak cocok.');
            return;
          }
          setPasswordError(null);
          accountMutation.mutate();
        }}
        className="space-y-5 rounded-3xl border border-[#DCEBE4]/80 bg-white p-6 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-emerald-600" />
          <h2 className="text-base font-semibold text-[#132A23]">{t('profile.accountSectionTitle')}</h2>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="acc-name" className="block text-sm font-medium text-slate-700">
              {t('profile.displayNameLabel')}
            </label>
            <input
              id="acc-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="acc-email" className="block text-sm font-medium text-slate-700">
              {t('auth.email')}
            </label>
            <input
              id="acc-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid gap-5 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <div>
            <label htmlFor="cur-pass" className="block text-sm font-medium text-slate-700">
              {t('profile.currentPasswordLabel')}
            </label>
            <PasswordInput
              id="cur-pass"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder={t('profile.currentPasswordPlaceholder')}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="new-pass" className="block text-sm font-medium text-slate-700">
              {t('profile.newPasswordLabel')}
            </label>
            <PasswordInput
              id="new-pass"
              autoComplete="new-password"
              minLength={8}
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (passwordError) setPasswordError(null);
              }}
              placeholder={t('profile.newPasswordPlaceholder')}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <PasswordStrengthMeter password={newPassword} />
          </div>

          {newPassword.length > 0 && (
            <div className="sm:col-span-2">
              <label htmlFor="confirm-new-pass" className="block text-sm font-medium text-slate-700">
                {t('profile.confirmNewPasswordLabel')}
              </label>
              <PasswordInput
                id="confirm-new-pass"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmNewPassword}
                onChange={(e) => {
                  setConfirmNewPassword(e.target.value);
                  if (passwordError) setPasswordError(null);
                }}
                placeholder={t('profile.confirmNewPasswordPlaceholder')}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
              />
              {passwordError && (
                <p className="mt-1 text-xs text-rose-600">{passwordError}</p>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={accountMutation.isPending}
            className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
          >
            {accountMutation.isPending ? t('profile.updatingAccount') : t('profile.updateAccountBtn')}
          </button>
        </div>
      </form>
    </div>
  );
}
