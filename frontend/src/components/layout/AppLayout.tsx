import { NavLink, Outlet } from 'react-router-dom';
import {
  ArrowLeftRight,
  BarChart3,
  Landmark,
  LayoutDashboard,
  LogOut,
  PiggyBank,
  Repeat,
  Settings,
  Tag,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { NotificationBell } from './NotificationBell';

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/transactions', label: 'Transaksi', icon: ArrowLeftRight },
  { to: '/budget', label: 'Rencana Budget', icon: PiggyBank },
  { to: '/savings', label: 'Tabungan', icon: Landmark },
  { to: '/reports', label: 'Laporan', icon: BarChart3 },
  { to: '/recurring', label: 'Transaksi Rutin', icon: Repeat },
  { to: '/categories', label: 'Kategori', icon: Tag },
  { to: '/onboarding', label: 'Profil & Gajian', icon: Settings },
];

export function AppLayout() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold text-slate-900">FinTrack</p>
              <p className="text-xs text-slate-500">Payday Budgeting</p>
            </div>
          </div>
          <NotificationBell align="left" />
        </div>

        <nav className="flex-1 space-y-1 p-4" aria-label="Navigasi utama">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4">
          <div className="mb-3 px-2">
            <p className="truncate text-sm font-semibold text-slate-900">{user?.display_name}</p>
            <p className="truncate text-xs text-slate-500">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium text-rose-600 transition hover:bg-rose-50"
          >
            <LogOut className="h-4 w-4" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
            <Wallet className="h-4 w-4" />
          </div>
          <span className="font-bold text-slate-900">FinTrack</span>
        </div>
        <div className="flex items-center gap-1.5">
          <NotificationBell align="right" />
          <NavLink
            to="/recurring"
            aria-label="Transaksi Rutin"
            className={({ isActive }) =>
              `rounded-lg p-2 transition ${isActive ? 'bg-emerald-50 text-emerald-700' : 'text-slate-600 hover:bg-slate-100'}`
            }
          >
            <Repeat className="h-4 w-4" />
          </NavLink>
          <NavLink
            to="/categories"
            aria-label="Kategori"
            className={({ isActive }) =>
              `rounded-lg p-2 transition ${isActive ? 'bg-emerald-50 text-emerald-700' : 'text-slate-600 hover:bg-slate-100'}`
            }
          >
            <Tag className="h-4 w-4" />
          </NavLink>
          <NavLink
            to="/onboarding"
            aria-label="Profil & Gajian"
            className={({ isActive }) =>
              `rounded-lg p-2 transition ${isActive ? 'bg-emerald-50 text-emerald-700' : 'text-slate-600 hover:bg-slate-100'}`
            }
          >
            <Settings className="h-4 w-4" />
          </NavLink>
          <button
            type="button"
            onClick={() => void logout()}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
          >
            Keluar
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:py-8 lg:pb-8">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Navigasi mobile"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-slate-200 bg-white py-1.5 lg:hidden"
      >
        {navItems.slice(0, 5).map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 py-1 text-[11px] font-medium ${
                  isActive ? 'text-emerald-600' : 'text-slate-500'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.label.split(' ')[0]}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
