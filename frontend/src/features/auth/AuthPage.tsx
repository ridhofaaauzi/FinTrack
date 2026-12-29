import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2, Moon, Sun, Wallet } from 'lucide-react';
import { useTheme } from '@/app/providers/ThemeContext';
import { ColdStartNotice } from '@/components/feedback/PageSkeleton';
import { PasswordInput, PasswordStrengthMeter } from '@/components/ui/PasswordInput';
import { useAuth } from '@/features/auth/AuthContext';
import { setAppLanguage } from '@/i18n';
import { apiRequest, ApiError } from '@/lib/api-client';

const loginSchema = z.object({
  email: z.string().email('Masukkan alamat email yang valid'),
  password: z.string().min(1, 'Password wajib diisi'),
});

const registerSchema = z
  .object({
    displayName: z.string().min(2, 'Nama minimal 2 karakter').max(120),
    email: z.string().email('Masukkan alamat email yang valid'),
    password: z.string().min(8, 'Password minimal 8 karakter').max(128),
    confirmPassword: z.string().min(1, 'Konfirmasi password wajib diisi'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Konfirmasi password tidak cocok',
    path: ['confirmPassword'],
  });

const forgotSchema = z.object({
  email: z.string().email('Masukkan alamat email yang valid'),
});

const resetSchema = z
  .object({
    token: z.string().min(16, 'Token reset tidak valid'),
    newPassword: z.string().min(8, 'Password baru minimal 8 karakter').max(128),
    confirmNewPassword: z.string().min(1, 'Konfirmasi password baru wajib diisi'),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: 'Konfirmasi password tidak cocok',
    path: ['confirmNewPassword'],
  });

type LoginForm = z.infer<typeof loginSchema>;
type RegisterForm = z.infer<typeof registerSchema>;
type ForgotForm = z.infer<typeof forgotSchema>;
type ResetForm = z.infer<typeof resetSchema>;

export function AuthPage() {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMode =
    searchParams.get('mode') === 'reset'
      ? 'reset'
      : searchParams.get('mode') === 'forgot'
        ? 'forgot'
        : 'login';

  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>(initialMode);
  const [serverError, setServerError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const { login, register: registerUser } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const currentLang = i18n.language === 'en' ? 'en' : 'id';

  const loginForm = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });
  const registerForm = useForm<RegisterForm>({ resolver: zodResolver(registerSchema) });
  const forgotForm = useForm<ForgotForm>({ resolver: zodResolver(forgotSchema) });
  const resetForm = useForm<ResetForm>({
    resolver: zodResolver(resetSchema),
    defaultValues: { token: searchParams.get('token') ?? '', newPassword: '', confirmNewPassword: '' },
  });

  const isAuthSubmitting =
    loginForm.formState.isSubmitting ||
    registerForm.formState.isSubmitting ||
    forgotForm.formState.isSubmitting ||
    resetForm.formState.isSubmitting;

  const switchMode = (next: 'login' | 'register' | 'forgot' | 'reset') => {
    setMode(next);
    setServerError(null);
    setInfoMessage(null);
    if (next === 'login' || next === 'register') {
      setSearchParams({}, { replace: true });
    }
  };

  const onLogin = async (values: LoginForm) => {
    setServerError(null);
    setInfoMessage(null);
    try {
      await login(values.email, values.password);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Gagal login. Coba lagi.');
    }
  };

  const onRegister = async (values: RegisterForm) => {
    setServerError(null);
    setInfoMessage(null);
    try {
      await registerUser(values.email, values.password, values.displayName);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Gagal mendaftar. Coba lagi.');
    }
  };

  const onForgot = async (values: ForgotForm) => {
    setServerError(null);
    setInfoMessage(null);
    try {
      const res = await apiRequest<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: values.email }),
      });
      setInfoMessage(res.message);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Gagal mengirim permintaan reset.');
    }
  };

  const onReset = async (values: ResetForm) => {
    setServerError(null);
    setInfoMessage(null);
    try {
      const res = await apiRequest<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: values.token, new_password: values.newPassword }),
      });
      setInfoMessage(res.message);
      setMode('login');
      setSearchParams({}, { replace: true });
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : 'Token tidak valid atau sudah kedaluwarsa.',
      );
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F5FBF8] px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-[#DCEBE4] bg-white p-8 shadow-sm shadow-emerald-950/5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-600/20">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#132A23]">FinTrack</h1>
              <p className="text-xs text-[#5B736B]">{t('auth.subtitle')}</p>
            </div>
          </div>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setAppLanguage(currentLang === 'id' ? 'en' : 'id')}
              aria-label={t('common.switchLanguage')}
              title={t('common.switchLanguage')}
              className="rounded-xl px-2 py-1.5 text-[11px] font-bold uppercase tracking-wide text-[#5B736B] transition hover:bg-[#E6F7EF]/70 hover:text-[#132A23]"
            >
              {currentLang.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={resolvedTheme === 'dark' ? t('common.switchToLight') : t('common.switchToDark')}
              title={resolvedTheme === 'dark' ? t('common.lightMode') : t('common.darkMode')}
              className="rounded-xl p-2 text-[#5B736B] transition hover:bg-[#E6F7EF]/70 hover:text-[#132A23]"
            >
              {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {(mode === 'login' || mode === 'register') && (
          <div className="mt-6 grid grid-cols-2 rounded-2xl bg-[#E6F7EF]/70 p-1">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`rounded-xl py-2 text-sm font-semibold transition ${
                mode === 'login' ? 'bg-white text-[#132A23] shadow-xs' : 'text-[#5B736B] hover:text-[#132A23]'
              }`}
            >
              {t('auth.login')}
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`rounded-xl py-2 text-sm font-semibold transition ${
                mode === 'register' ? 'bg-white text-[#132A23] shadow-xs' : 'text-[#5B736B] hover:text-[#132A23]'
              }`}
            >
              {t('auth.register')}
            </button>
          </div>
        )}

        {infoMessage && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{infoMessage}</span>
          </div>
        )}

        {serverError && (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {serverError}
          </div>
        )}

        {isAuthSubmitting && (
          <div className="mt-4">
            <ColdStartNotice />
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={loginForm.handleSubmit(onLogin)} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-slate-700">
                {t('auth.email')}
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                {...loginForm.register('email')}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                placeholder={t('auth.placeholders.email')}
              />
              {loginForm.formState.errors.email && (
                <p className="mt-1 text-xs text-rose-600">{loginForm.formState.errors.email.message}</p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                  {t('auth.password')}
                </label>
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="text-xs font-medium text-emerald-700 hover:underline"
                >
                  {t('auth.forgotPassword')}
                </button>
              </div>
              <PasswordInput
                id="login-password"
                autoComplete="current-password"
                {...loginForm.register('password')}
                placeholder={t('auth.placeholders.password')}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              {loginForm.formState.errors.password && (
                <p className="mt-1 text-xs text-rose-600">{loginForm.formState.errors.password.message}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={loginForm.formState.isSubmitting}
              className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {loginForm.formState.isSubmitting ? t('common.processing') : t('auth.loginBtn')}
            </button>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={registerForm.handleSubmit(onRegister)} className="mt-6 space-y-4">
            <div>
              <label htmlFor="reg-name" className="block text-sm font-medium text-slate-700">
                {t('auth.fullName')}
              </label>
              <input
                id="reg-name"
                type="text"
                autoComplete="name"
                {...registerForm.register('displayName')}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                placeholder={t('auth.placeholders.fullName')}
              />
              {registerForm.formState.errors.displayName && (
                <p className="mt-1 text-xs text-rose-600">{registerForm.formState.errors.displayName.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-sm font-medium text-slate-700">
                {t('auth.email')}
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                {...registerForm.register('email')}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                placeholder={t('auth.placeholders.email')}
              />
              {registerForm.formState.errors.email && (
                <p className="mt-1 text-xs text-rose-600">{registerForm.formState.errors.email.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-sm font-medium text-slate-700">
                {t('auth.passwordMin')}
              </label>
              <PasswordInput
                id="reg-password"
                autoComplete="new-password"
                {...registerForm.register('password')}
                placeholder={t('auth.placeholders.newPassword')}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              <PasswordStrengthMeter password={registerForm.watch('password') ?? ''} />
              {registerForm.formState.errors.password && (
                <p className="mt-1 text-xs text-rose-600">{registerForm.formState.errors.password.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="reg-confirm-password" className="block text-sm font-medium text-slate-700">
                {t('auth.confirmPassword')}
              </label>
              <PasswordInput
                id="reg-confirm-password"
                autoComplete="new-password"
                {...registerForm.register('confirmPassword')}
                placeholder={t('auth.placeholders.confirmPassword')}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              {registerForm.formState.errors.confirmPassword && (
                <p className="mt-1 text-xs text-rose-600">
                  {registerForm.formState.errors.confirmPassword.message}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={registerForm.formState.isSubmitting}
              className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {registerForm.formState.isSubmitting ? t('auth.registering') : t('auth.registerBtn')}
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={forgotForm.handleSubmit(onForgot)} className="mt-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">{t('auth.forgotTitle')}</h2>
              <p className="mt-1 text-xs text-slate-500">
                {t('auth.forgotDesc')}
              </p>
            </div>
            <div>
              <label htmlFor="forgot-email" className="block text-sm font-medium text-slate-700">
                {t('auth.email')}
              </label>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                {...forgotForm.register('email')}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                placeholder={t('auth.placeholders.forgotEmail')}
              />
              {forgotForm.formState.errors.email && (
                <p className="mt-1 text-xs text-rose-600">{forgotForm.formState.errors.email.message}</p>
              )}
            </div>
            <button
              type="submit"
              disabled={forgotForm.formState.isSubmitting}
              className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {forgotForm.formState.isSubmitting ? t('auth.sending') : t('auth.sendResetBtn')}
            </button>
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="font-medium text-slate-600 hover:text-slate-900"
              >
                {t('auth.backToLogin')}
              </button>
              <button
                type="button"
                onClick={() => switchMode('reset')}
                className="font-medium text-emerald-700 hover:underline"
              >
                {t('auth.haveToken')}
              </button>
            </div>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={resetForm.handleSubmit(onReset)} className="mt-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">{t('auth.resetTitle')}</h2>
              <p className="mt-1 text-xs text-slate-500">
                {t('auth.resetDesc')}
              </p>
            </div>
            <div>
              <label htmlFor="reset-token" className="block text-sm font-medium text-slate-700">
                {t('auth.resetToken')}
              </label>
              <input
                id="reset-token"
                type="text"
                {...resetForm.register('token')}
                placeholder={t('auth.placeholders.resetToken')}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              {resetForm.formState.errors.token && (
                <p className="mt-1 text-xs text-rose-600">{resetForm.formState.errors.token.message}</p>
              )}
            </div>
            <div>
              <label htmlFor="reset-new-password" className="block text-sm font-medium text-slate-700">
                {t('auth.newPassword')}
              </label>
              <PasswordInput
                id="reset-new-password"
                autoComplete="new-password"
                {...resetForm.register('newPassword')}
                placeholder={t('auth.placeholders.resetNewPassword')}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              <PasswordStrengthMeter password={resetForm.watch('newPassword') ?? ''} />
              {resetForm.formState.errors.newPassword && (
                <p className="mt-1 text-xs text-rose-600">{resetForm.formState.errors.newPassword.message}</p>
              )}
            </div>
            <div>
              <label htmlFor="reset-confirm-password" className="block text-sm font-medium text-slate-700">
                {t('auth.confirmNewPassword')}
              </label>
              <PasswordInput
                id="reset-confirm-password"
                autoComplete="new-password"
                {...resetForm.register('confirmNewPassword')}
                placeholder={t('auth.placeholders.resetConfirmPassword')}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              {resetForm.formState.errors.confirmNewPassword && (
                <p className="mt-1 text-xs text-rose-600">
                  {resetForm.formState.errors.confirmNewPassword.message}
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={resetForm.formState.isSubmitting}
              className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {resetForm.formState.isSubmitting ? t('auth.updating') : t('auth.saveNewPassword')}
            </button>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="block w-full text-center text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {t('auth.backToLogin')}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
