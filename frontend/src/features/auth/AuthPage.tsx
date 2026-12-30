import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import NumberFlow from '@number-flow/react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
  Wallet,
} from 'lucide-react';
import { useTheme } from '@/app/providers/ThemeContext';
import { ColdStartNotice } from '@/components/feedback/PageSkeleton';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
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

const inputBaseClass =
  'w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3.5 text-sm placeholder:text-slate-400 transition focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20';

const passwordInputClass =
  'w-full rounded-xl border border-slate-300 py-2.5 pl-10 text-sm placeholder:text-slate-400 transition focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20';

const PREVIEW_SCENARIOS = [
  { limit: 165000, daysLeft: 12, progress: 74 },
  { limit: 215000, daysLeft: 18, progress: 88 },
  { limit: 128500, daysLeft: 6, progress: 56 },
];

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
  const [previewIdx, setPreviewIdx] = useState(0);
  const [serverError, setServerError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const { login, register: registerUser } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const currentLang = i18n.language === 'en' ? 'en' : 'id';

  useEffect(() => {
    const timer = window.setInterval(() => {
      setPreviewIdx((prev) => (prev + 1) % PREVIEW_SCENARIOS.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, []);

  const preview = PREVIEW_SCENARIOS[previewIdx];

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

  const features = [
    {
      Icon: CalendarClock,
      title: t('auth.feature1Title'),
      desc: t('auth.feature1Desc'),
    },
    {
      Icon: Briefcase,
      title: t('auth.feature2Title'),
      desc: t('auth.feature2Desc'),
    },
    {
      Icon: FileSpreadsheet,
      title: t('auth.feature3Title'),
      desc: t('auth.feature3Desc'),
    },
  ];

  return (
    <div className="grid min-h-screen bg-[#F5FBF8] lg:grid-cols-12">
      {/* Left Showcase Panel (Desktop) */}
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[#07221B] via-[#0C3B2E] to-[#065F46] p-10 text-white lg:col-span-6 lg:flex lg:flex-col lg:justify-between xl:col-span-7 xl:p-14">
        {/* Ambient radial glows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-emerald-400/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -bottom-24 h-96 w-96 rounded-full bg-teal-300/15 blur-3xl"
        />

        {/* Brand header */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 text-[#07221B] shadow-lg shadow-emerald-950/30">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-xl font-extrabold tracking-tight text-white">FinTrack</span>
              <span className="block text-xs text-emerald-200/80">{t('nav.tagline')}</span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-xs font-semibold text-emerald-100 backdrop-blur-sm">
            <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
            {t('auth.heroBadge')}
          </span>
        </div>

        {/* Hero Copy + Glassmorphism Live Preview Card */}
        <div className="relative z-10 my-auto max-w-xl space-y-7 py-8">
          <div className="space-y-3">
            <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-white xl:text-4xl">
              {t('auth.heroTitle')}
            </h2>
            <p className="text-sm leading-relaxed text-emerald-100/80 xl:text-base">
              {t('auth.heroDesc')}
            </p>
          </div>

          {/* Mini Dashboard Preview Card (interactive & animated with NumberFlow) */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => setPreviewIdx((prev) => (prev + 1) % PREVIEW_SCENARIOS.length)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setPreviewIdx((prev) => (prev + 1) % PREVIEW_SCENARIOS.length);
              }
            }}
            className="cursor-pointer select-none rounded-3xl border border-white/15 bg-white/10 p-5 shadow-2xl shadow-black/20 backdrop-blur-md transition hover:border-white/25 hover:bg-white/[0.13]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                {t('auth.previewLimitLabel')}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200 ring-1 ring-emerald-300/30">
                <ShieldCheck className="h-3 w-3" />
                {t('auth.previewSafe')}
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-1.5">
              <span className="text-3xl font-extrabold tracking-tight text-white tabular-nums">
                <AnimatedIDR value={preview.limit} />
              </span>
              <span className="text-xs font-medium text-emerald-200/80">{t('common.perDay')}</span>
            </div>
            <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-white/15">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-emerald-300 to-teal-300"
                initial={{ width: '0%' }}
                animate={{ width: `${preview.progress}%` }}
                transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100/80">
              <span className="inline-flex items-center gap-1 tabular-nums">
                <NumberFlow value={preview.daysLeft} />{' '}
                {currentLang === 'en' ? 'days until payday' : 'hari menuju gajian'}
              </span>
              <span className="font-medium text-emerald-200">{t('auth.previewSaved')}</span>
            </div>
          </motion.div>

          {/* Feature Highlights */}
          <div className="grid gap-3.5 sm:grid-cols-3">
            {features.map(({ Icon, title, desc }) => (
              <div
                key={title}
                className="rounded-2xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-xs"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-400/15 text-emerald-300">
                  <Icon className="h-4 w-4" />
                </div>
                <p className="mt-2.5 text-xs font-bold text-white">{title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-emerald-100/70">{desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Footer note */}
        <p className="relative z-10 text-xs text-emerald-200/60">
          © {new Date().getFullYear()} FinTrack · {t('nav.tagline')}
        </p>
      </aside>

      {/* Right Form Panel */}
      <main className="flex flex-col justify-between px-4 py-6 sm:px-8 lg:col-span-6 lg:px-10 lg:py-8 xl:col-span-5">
        {/* Top bar: Mobile logo + Language & Theme toggles */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 lg:invisible">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-600/20">
              <Wallet className="h-4 w-4" />
            </div>
            <div>
              <span className="block text-base font-extrabold leading-tight text-[#132A23]">FinTrack</span>
              <span className="block text-[11px] text-[#5B736B]">{t('nav.tagline')}</span>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-2xl border border-[#DCEBE4] bg-white p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setAppLanguage(currentLang === 'id' ? 'en' : 'id')}
              aria-label={t('common.switchLanguage')}
              title={t('common.switchLanguage')}
              className="rounded-xl px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-[#5B736B] transition hover:bg-[#E6F7EF]/70 hover:text-[#132A23]"
            >
              {currentLang.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={resolvedTheme === 'dark' ? t('common.switchToLight') : t('common.switchToDark')}
              title={resolvedTheme === 'dark' ? t('common.lightMode') : t('common.darkMode')}
              className="rounded-xl p-1.5 text-[#5B736B] transition hover:bg-[#E6F7EF]/70 hover:text-[#132A23]"
            >
              {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Centered Auth Card */}
        <div className="mx-auto my-auto w-full max-w-md py-6">
          <div className="rounded-3xl border border-[#DCEBE4] bg-white p-6 shadow-sm shadow-emerald-950/5 sm:p-8">
            {/* Contextual Heading */}
            {(mode === 'login' || mode === 'register') && (
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-[#132A23]">
                  {mode === 'login' ? t('auth.welcomeBack') : t('auth.createAccountTitle')}
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-[#5B736B]">
                  {mode === 'login' ? t('auth.welcomeBackDesc') : t('auth.createAccountDesc')}
                </p>

                <div className="mt-5 grid grid-cols-2 rounded-2xl bg-[#E6F7EF]/70 p-1">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`rounded-xl py-2 text-sm font-semibold transition ${
                      mode === 'login'
                        ? 'bg-white text-[#132A23] shadow-xs'
                        : 'text-[#5B736B] hover:text-[#132A23]'
                    }`}
                  >
                    {t('auth.login')}
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className={`rounded-xl py-2 text-sm font-semibold transition ${
                      mode === 'register'
                        ? 'bg-white text-[#132A23] shadow-xs'
                        : 'text-[#5B736B] hover:text-[#132A23]'
                    }`}
                  >
                    {t('auth.register')}
                  </button>
                </div>
              </div>
            )}

            {infoMessage && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{infoMessage}</span>
              </div>
            )}

            {serverError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
              >
                {serverError}
              </div>
            )}

            {isAuthSubmitting && (
              <div className="mt-4">
                <ColdStartNotice />
              </div>
            )}

            <AnimatePresence mode="wait">
              {mode === 'login' && (
                <motion.form
                  key="login"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  onSubmit={loginForm.handleSubmit(onLogin)}
                  className="mt-6 space-y-4"
                >
                  <div>
                    <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700">
                      {t('auth.email')}
                    </label>
                    <div className="relative mt-1">
                      <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        {...loginForm.register('email')}
                        className={inputBaseClass}
                        placeholder={t('auth.placeholders.email')}
                      />
                    </div>
                    {loginForm.formState.errors.email && (
                      <p className="mt-1 text-xs text-rose-600">{loginForm.formState.errors.email.message}</p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">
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
                    <div className="relative mt-1">
                      <Lock className="pointer-events-none absolute top-1/2 left-3.5 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <PasswordInput
                        id="login-password"
                        wrapperClassName=""
                        autoComplete="current-password"
                        {...loginForm.register('password')}
                        placeholder={t('auth.placeholders.password')}
                        className={passwordInputClass}
                      />
                    </div>
                    {loginForm.formState.errors.password && (
                      <p className="mt-1 text-xs text-rose-600">{loginForm.formState.errors.password.message}</p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loginForm.formState.isSubmitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60"
                  >
                    {loginForm.formState.isSubmitting ? t('common.processing') : t('auth.loginBtn')}
                    {!loginForm.formState.isSubmitting && <ArrowRight className="h-4 w-4" />}
                  </button>
                </motion.form>
              )}

              {mode === 'register' && (
                <motion.form
                  key="register"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  onSubmit={registerForm.handleSubmit(onRegister)}
                  className="mt-6 space-y-4"
                >
                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-semibold text-slate-700">
                      {t('auth.fullName')}
                    </label>
                    <div className="relative mt-1">
                      <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="reg-name"
                        type="text"
                        autoComplete="name"
                        {...registerForm.register('displayName')}
                        className={inputBaseClass}
                        placeholder={t('auth.placeholders.fullName')}
                      />
                    </div>
                    {registerForm.formState.errors.displayName && (
                      <p className="mt-1 text-xs text-rose-600">
                        {registerForm.formState.errors.displayName.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="reg-email" className="block text-xs font-semibold text-slate-700">
                      {t('auth.email')}
                    </label>
                    <div className="relative mt-1">
                      <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="reg-email"
                        type="email"
                        autoComplete="email"
                        {...registerForm.register('email')}
                        className={inputBaseClass}
                        placeholder={t('auth.placeholders.email')}
                      />
                    </div>
                    {registerForm.formState.errors.email && (
                      <p className="mt-1 text-xs text-rose-600">{registerForm.formState.errors.email.message}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="reg-password" className="block text-xs font-semibold text-slate-700">
                      {t('auth.passwordMin')}
                    </label>
                    <div className="relative mt-1">
                      <Lock className="pointer-events-none absolute top-1/2 left-3.5 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <PasswordInput
                        id="reg-password"
                        wrapperClassName=""
                        autoComplete="new-password"
                        {...registerForm.register('password')}
                        placeholder={t('auth.placeholders.newPassword')}
                        className={passwordInputClass}
                      />
                    </div>
                    <PasswordStrengthMeter password={registerForm.watch('password') ?? ''} />
                    {registerForm.formState.errors.password && (
                      <p className="mt-1 text-xs text-rose-600">{registerForm.formState.errors.password.message}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="reg-confirm-password" className="block text-xs font-semibold text-slate-700">
                      {t('auth.confirmPassword')}
                    </label>
                    <div className="relative mt-1">
                      <Lock className="pointer-events-none absolute top-1/2 left-3.5 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <PasswordInput
                        id="reg-confirm-password"
                        wrapperClassName=""
                        autoComplete="new-password"
                        {...registerForm.register('confirmPassword')}
                        placeholder={t('auth.placeholders.confirmPassword')}
                        className={passwordInputClass}
                      />
                    </div>
                    {registerForm.formState.errors.confirmPassword && (
                      <p className="mt-1 text-xs text-rose-600">
                        {registerForm.formState.errors.confirmPassword.message}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={registerForm.formState.isSubmitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60"
                  >
                    {registerForm.formState.isSubmitting ? t('auth.registering') : t('auth.registerBtn')}
                    {!registerForm.formState.isSubmitting && <ArrowRight className="h-4 w-4" />}
                  </button>
                </motion.form>
              )}

              {mode === 'forgot' && (
                <motion.form
                  key="forgot"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  onSubmit={forgotForm.handleSubmit(onForgot)}
                  className="space-y-4"
                >
                  <div>
                    <h2 className="text-xl font-extrabold text-[#132A23]">{t('auth.forgotTitle')}</h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#5B736B]">{t('auth.forgotDesc')}</p>
                  </div>
                  <div>
                    <label htmlFor="forgot-email" className="block text-xs font-semibold text-slate-700">
                      {t('auth.email')}
                    </label>
                    <div className="relative mt-1">
                      <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="forgot-email"
                        type="email"
                        autoComplete="email"
                        {...forgotForm.register('email')}
                        className={inputBaseClass}
                        placeholder={t('auth.placeholders.forgotEmail')}
                      />
                    </div>
                    {forgotForm.formState.errors.email && (
                      <p className="mt-1 text-xs text-rose-600">{forgotForm.formState.errors.email.message}</p>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={forgotForm.formState.isSubmitting}
                    className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60"
                  >
                    {forgotForm.formState.isSubmitting ? t('auth.sending') : t('auth.sendResetBtn')}
                  </button>
                  <div className="flex items-center justify-between pt-1 text-xs">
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
                </motion.form>
              )}

              {mode === 'reset' && (
                <motion.form
                  key="reset"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  onSubmit={resetForm.handleSubmit(onReset)}
                  className="space-y-4"
                >
                  <div>
                    <h2 className="text-xl font-extrabold text-[#132A23]">{t('auth.resetTitle')}</h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#5B736B]">{t('auth.resetDesc')}</p>
                  </div>
                  <div>
                    <label htmlFor="reset-token" className="block text-xs font-semibold text-slate-700">
                      {t('auth.resetToken')}
                    </label>
                    <div className="relative mt-1">
                      <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="reset-token"
                        type="text"
                        {...resetForm.register('token')}
                        placeholder={t('auth.placeholders.resetToken')}
                        className={inputBaseClass}
                      />
                    </div>
                    {resetForm.formState.errors.token && (
                      <p className="mt-1 text-xs text-rose-600">{resetForm.formState.errors.token.message}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="reset-new-password" className="block text-xs font-semibold text-slate-700">
                      {t('auth.newPassword')}
                    </label>
                    <div className="relative mt-1">
                      <Lock className="pointer-events-none absolute top-1/2 left-3.5 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <PasswordInput
                        id="reset-new-password"
                        wrapperClassName=""
                        autoComplete="new-password"
                        {...resetForm.register('newPassword')}
                        placeholder={t('auth.placeholders.resetNewPassword')}
                        className={passwordInputClass}
                      />
                    </div>
                    <PasswordStrengthMeter password={resetForm.watch('newPassword') ?? ''} />
                    {resetForm.formState.errors.newPassword && (
                      <p className="mt-1 text-xs text-rose-600">{resetForm.formState.errors.newPassword.message}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="reset-confirm-password" className="block text-xs font-semibold text-slate-700">
                      {t('auth.confirmNewPassword')}
                    </label>
                    <div className="relative mt-1">
                      <Lock className="pointer-events-none absolute top-1/2 left-3.5 z-10 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <PasswordInput
                        id="reset-confirm-password"
                        wrapperClassName=""
                        autoComplete="new-password"
                        {...resetForm.register('confirmNewPassword')}
                        placeholder={t('auth.placeholders.resetConfirmPassword')}
                        className={passwordInputClass}
                      />
                    </div>
                    {resetForm.formState.errors.confirmNewPassword && (
                      <p className="mt-1 text-xs text-rose-600">
                        {resetForm.formState.errors.confirmNewPassword.message}
                      </p>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={resetForm.formState.isSubmitting}
                    className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60"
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
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Mobile footer */}
        <p className="text-center text-xs text-[#5B736B] lg:invisible">
          © {new Date().getFullYear()} FinTrack · {t('nav.tagline')}
        </p>
      </main>
    </div>
  );
}
