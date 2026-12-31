import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, MotionConfig } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Briefcase,
  Download,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PiggyBank,
  Repeat,
  Search,
  Settings,
  Sun,
  Tag,
  Wallet,
  X,
} from 'lucide-react';
import { useTheme } from '@/app/providers/ThemeContext';
import { OfflineBanner } from '@/components/feedback/OfflineBanner';
import { useAuth } from '@/features/auth/AuthContext';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { setAppLanguage } from '@/i18n';
import { apiRequest } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import type { FinancialProfile } from '@/types/api';
import { NotificationBell } from './NotificationBell';
import { QuickActions } from './QuickActions';

export function AppLayout() {
  const { t, i18n } = useTranslation();
  const { user, logout } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { canInstall, install } = usePwaInstall();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const currentLang = i18n.language === 'en' ? 'en' : 'id';
  const toggleLanguage = () => setAppLanguage(currentLang === 'id' ? 'en' : 'id');

  const primaryNavItems = [
    { to: '/', label: t('nav.dashboard'), mobileLabel: t('nav.dashboardShort'), icon: LayoutDashboard, end: true },
    { to: '/transactions', label: t('nav.transactions'), mobileLabel: t('nav.transactions'), icon: ArrowLeftRight },
    { to: '/budget', label: t('nav.budget'), mobileLabel: t('nav.budgetShort'), icon: PiggyBank },
    { to: '/savings', label: t('nav.savings'), mobileLabel: t('nav.savings'), icon: Landmark },
    { to: '/reports', label: t('nav.reports'), mobileLabel: t('nav.reports'), icon: BarChart3 },
  ];

  const baseSecondaryNavItems = [
    { to: '/wallets', label: t('nav.wallets'), icon: Wallet },
    { to: '/recurring', label: t('nav.recurring'), icon: Repeat },
    { to: '/categories', label: t('nav.categories'), icon: Tag },
    { to: '/onboarding', label: t('nav.profile'), icon: Settings },
    { to: '/guide', label: t('nav.guide'), icon: BookOpen },
  ];

  const { data: profileData } = useQuery({
    queryKey: queryKeys.financialProfile,
    queryFn: () => apiRequest<{ financial_profile: FinancialProfile }>('/financial-profile'),
    staleTime: 60_000,
    retry: false,
  });

  const isDailyWage = profileData?.financial_profile.pay_scheme === 'daily';
  const secondaryNavItems = isDailyWage
    ? [{ to: '/work-logs', label: t('nav.workLogs'), icon: Briefcase }, ...baseSecondaryNavItems]
    : baseSecondaryNavItems;
  const allNavItems = [...primaryNavItems, ...secondaryNavItems];

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F5FBF8] lg:flex lg:h-screen lg:overflow-hidden">
      {/* Desktop Sidebar — locked to viewport height like DateBite */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#DCEBE4]/80 bg-white p-5 lg:flex lg:h-screen">
        <div className="mb-6 flex shrink-0 items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-600/20">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <p className="font-bold leading-tight text-[#132A23]">FinTrack</p>
              <p className="text-xs text-[#5B736B]">{t('nav.tagline')}</p>
            </div>
          </div>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={toggleLanguage}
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
            <NotificationBell align="left" />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="mb-3 flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8] px-3 py-2 text-xs font-medium text-[#5B736B] transition hover:border-emerald-300 hover:text-[#132A23]"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t('ux.quickSearchTrigger')}</span>
          </span>
          <kbd className="shrink-0 rounded-md border border-[#DCEBE4] bg-white px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[#5B736B]">
            Ctrl K
          </kbd>
        </button>

        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto pr-1" aria-label="Navigasi utama">
          {allNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={'end' in item ? Boolean(item.end) : undefined}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm transition-colors ${
                    isActive
                      ? 'bg-[#E6F7EF] font-semibold text-emerald-700'
                      : 'font-medium text-[#132A23]/75 hover:bg-[#F5FBF8] hover:text-[#132A23]'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        {canInstall && (
          <button
            type="button"
            onClick={() => void install()}
            className="mt-3 flex w-full shrink-0 items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-[#E6F7EF] px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
          >
            <Download className="h-3.5 w-3.5" />
            {t('nav.installApp')}
          </button>
        )}

        <div className="mt-4 shrink-0 border-t border-[#DCEBE4]/80 pt-4">
          <div className="mb-2 px-2">
            <p className="truncate text-sm font-semibold text-[#132A23]">{user?.display_name}</p>
            <p className="truncate text-xs text-[#5B736B]">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-sm font-medium text-[#5B736B] transition hover:bg-rose-50 hover:text-rose-600"
          >
            <LogOut className="h-4 w-4" />
            {t('nav.logout')}
          </button>
        </div>
      </aside>

      {/* Independent Scroll Area (Mobile + Desktop) */}
      <div className="flex-1 lg:h-screen lg:overflow-y-auto">
        {/* Mobile Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#DCEBE4]/80 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-xs">
              <Wallet className="h-4 w-4" />
            </div>
            <span className="text-base font-extrabold text-[#132A23]">FinTrack</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleLanguage}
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
            <NotificationBell align="right" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t('nav.moreMenu')}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-[#DCEBE4] bg-[#F5FBF8] px-3 py-1.5 text-xs font-semibold text-[#132A23] transition hover:bg-[#E6F7EF]"
            >
              <Menu className="h-4 w-4" />
              {t('nav.menu')}
            </button>
          </div>
        </header>

        {/* Mobile Slide-Over Menu Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
            <div
              className="fixed inset-0 bg-[#132A23]/35 backdrop-blur-[2px]"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="fixed inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col rounded-l-3xl bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#DCEBE4]/80 px-5 py-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#132A23]">{user?.display_name}</p>
                  <p className="truncate text-xs text-[#5B736B]">{user?.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Tutup menu"
                  className="rounded-xl p-1.5 text-[#5B736B] hover:bg-[#F5FBF8]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <nav className="flex-1 space-y-1 overflow-y-auto p-4" aria-label={t('nav.moreMenu')}>
                <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#5B736B]">
                  {t('nav.moreMenu')}
                </p>
                {secondaryNavItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-2xl px-3.5 py-3 text-sm transition-colors ${
                          isActive
                            ? 'bg-[#E6F7EF] font-semibold text-emerald-700'
                            : 'font-medium text-[#132A23]/80 hover:bg-[#F5FBF8]'
                        }`
                      }
                    >
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </NavLink>
                  );
                })}
              </nav>

              <div className="space-y-2 border-t border-[#DCEBE4]/80 p-4">
                {canInstall && (
                  <button
                    type="button"
                    onClick={() => void install()}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-[#E6F7EF] px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100"
                  >
                    <Download className="h-4 w-4" />
                    {t('nav.installApp')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
                >
                  <LogOut className="h-4 w-4" />
                  {t('nav.logoutFull')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PWA Offline Status Banner */}
        <OfflineBanner />

        {/* Main Content */}
        <main className="px-4 py-5 pb-24 sm:px-6 lg:px-8 lg:py-8 lg:pb-10">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto max-w-6xl"
          >
            <Outlet />
          </motion.div>
        </main>
      </div>

      {/* Quick-Add FAB (Mobile) & Command Palette (Ctrl+K) */}
      <QuickActions
        navItems={allNavItems}
        paletteOpen={paletteOpen}
        onPaletteOpenChange={setPaletteOpen}
        resolvedTheme={resolvedTheme}
        onToggleTheme={toggleTheme}
        onToggleLanguage={toggleLanguage}
      />

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Navigasi mobile"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-[#DCEBE4]/80 bg-white/95 pb-[env(safe-area-inset-bottom)] pt-1.5 backdrop-blur lg:hidden"
      >
        {primaryNavItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-medium transition ${
                  isActive ? 'font-semibold text-emerald-700' : 'text-[#5B736B]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                      isActive ? 'bg-[#E6F7EF] text-emerald-700' : ''
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="truncate">{item.mobileLabel}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
    </MotionConfig>
  );
}
