import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  ChevronRight,
  Repeat,
  ShieldAlert,
  Sparkles,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { apiRequest } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import type { NotificationItem, NotificationListResponse } from '@/types/api';

interface NotificationBellProps {
  align?: 'left' | 'right';
}

const RP_TOKEN_REGEX = /(Rp\s?[\d.]+)/gi;

interface NotificationVisualMeta {
  icon: LucideIcon;
  badgeClass: string;
  targetRoute: string | null;
}

const TYPE_META: Record<NotificationItem['notification_type'], NotificationVisualMeta> = {
  daily_limit_exceeded: {
    icon: ShieldAlert,
    badgeClass: 'bg-rose-50 text-rose-600 ring-1 ring-rose-200/70',
    targetRoute: '/',
  },
  category_budget_exceeded: {
    icon: ShieldAlert,
    badgeClass: 'bg-rose-50 text-rose-600 ring-1 ring-rose-200/70',
    targetRoute: '/budget',
  },
  daily_limit_warning: {
    icon: AlertTriangle,
    badgeClass: 'bg-amber-50 text-amber-600 ring-1 ring-amber-200/70',
    targetRoute: '/',
  },
  category_budget_warning: {
    icon: AlertTriangle,
    badgeClass: 'bg-amber-50 text-amber-600 ring-1 ring-amber-200/70',
    targetRoute: '/budget',
  },
  recurring_due_soon: {
    icon: Repeat,
    badgeClass: 'bg-sky-50 text-sky-600 ring-1 ring-sky-200/70',
    targetRoute: '/recurring',
  },
  savings_goal_completed: {
    icon: Trophy,
    badgeClass: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70',
    targetRoute: '/savings',
  },
  system: {
    icon: Sparkles,
    badgeClass: 'bg-[#E6F7EF] text-emerald-700 ring-1 ring-emerald-200/70',
    targetRoute: null,
  },
};

/**
 * Formats any raw Rp amounts inside notification messages (e.g. "Rp650000" or "Rp 650.000")
 * into properly formatted Indonesian Rupiah with NumberFlow rolling animation.
 */
function renderNotificationMessage(message: string): ReactNode {
  const parts = message.split(RP_TOKEN_REGEX);
  if (parts.length <= 1) return message;

  return parts.map((part, idx) => {
    if (/^Rp\s?[\d.]+$/i.test(part)) {
      const numeric = Number(part.replace(/[^\d]/g, ''));
      if (Number.isFinite(numeric)) {
        return (
          <AnimatedIDR
            key={idx}
            value={numeric}
            className="font-semibold text-[#132A23]"
          />
        );
      }
    }
    return <span key={idx}>{part}</span>;
  });
}

export function NotificationBell({ align = 'right' }: NotificationBellProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [filterTab, setFilterTab] = useState<'all' | 'unread'>('all');
  const containerRef = useRef<HTMLDivElement>(null);

  const { data } = useQuery({
    queryKey: queryKeys.notifications,
    queryFn: () => apiRequest<NotificationListResponse>('/notifications?limit=25'),
    staleTime: 60_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ status: string }>(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ marked_read: number }>('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const formatRelativeTime = (iso: string): string => {
    const diffMs = Date.now() - new Date(iso).getTime();
    const diffMins = Math.floor(diffMs / 60_000);
    if (diffMins < 1) return t('notifications.justNow');
    if (diffMins < 60) return t('notifications.minutesAgo', { count: diffMins });
    const diffHrs = Math.floor(diffMins / 60);
    if (diffHrs < 24) return t('notifications.hoursAgo', { count: diffHrs });
    const diffDays = Math.floor(diffHrs / 24);
    if (diffDays <= 7) return t('notifications.daysAgo', { count: diffDays });
    return new Date(iso).toLocaleDateString(i18n.language === 'en' ? 'en-US' : 'id-ID', {
      day: 'numeric',
      month: 'short',
    });
  };

  const unreadCount = data?.unread_count ?? 0;
  const items = data?.notifications ?? [];
  const visibleItems = filterTab === 'unread' ? items.filter((n) => !n.is_read) : items;

  const handleOpenItem = (n: NotificationItem, targetRoute: string | null) => {
    if (!n.is_read) {
      markReadMutation.mutate(n.id);
    }
    if (targetRoute) {
      setOpen(false);
      navigate(targetRoute);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t('notifications.title')}
        aria-expanded={open}
        className={`relative rounded-xl p-2 transition ${
          open
            ? 'bg-[#E6F7EF] text-emerald-700'
            : 'text-[#5B736B] hover:bg-[#E6F7EF]/70 hover:text-[#132A23]'
        }`}
      >
        <Bell className={`h-4 w-4 transition-transform ${open ? 'scale-110' : ''}`} />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow-xs">
            <span
              className="absolute inset-0 animate-ping rounded-full bg-rose-400 opacity-50"
              aria-hidden="true"
            />
            <span className="relative">{unreadCount > 9 ? '9+' : unreadCount}</span>
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className={`absolute z-40 mt-2 w-[21.5rem] max-w-[calc(100vw-2rem)] origin-top overflow-hidden rounded-3xl border border-[#DCEBE4] bg-white shadow-2xl shadow-emerald-950/15 sm:w-[24rem] ${
              align === 'left' ? 'left-0 origin-top-left' : 'right-0 origin-top-right'
            }`}
          >
            {/* Header */}
            <div className="border-b border-[#DCEBE4]/70 px-4 pb-3 pt-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-[#132A23]">{t('notifications.title')}</span>
                  {unreadCount > 0 && (
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-50 px-1.5 text-[11px] font-bold text-rose-600">
                      {unreadCount}
                    </span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    disabled={markAllMutation.isPending}
                    onClick={() => markAllMutation.mutate()}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-[#E6F7EF] disabled:opacity-50"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    {t('notifications.markAllRead')}
                  </button>
                )}
              </div>

              {/* Filter Tabs */}
              {items.length > 0 && (
                <div className="mt-2.5 grid grid-cols-2 rounded-xl bg-[#F5FBF8] p-0.5 ring-1 ring-[#DCEBE4]/70">
                  <button
                    type="button"
                    onClick={() => setFilterTab('all')}
                    className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                      filterTab === 'all'
                        ? 'bg-white text-[#132A23] shadow-2xs'
                        : 'text-[#5B736B] hover:text-[#132A23]'
                    }`}
                  >
                    {t('notifications.tabAll')} ({items.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterTab('unread')}
                    className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                      filterTab === 'unread'
                        ? 'bg-white text-[#132A23] shadow-2xs'
                        : 'text-[#5B736B] hover:text-[#132A23]'
                    }`}
                  >
                    {t('notifications.tabUnread')} ({unreadCount})
                  </button>
                </div>
              )}
            </div>

            {/* Notification List */}
            <div className="max-h-96 overflow-y-auto p-2">
              {visibleItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E6F7EF] text-emerald-600">
                    {filterTab === 'unread' && items.length > 0 ? (
                      <CheckCheck className="h-5 w-5" />
                    ) : (
                      <BellOff className="h-5 w-5" />
                    )}
                  </div>
                  <p className="mt-3 text-xs font-bold text-[#132A23]">
                    {filterTab === 'unread' && items.length > 0
                      ? t('notifications.allCaughtUpTitle')
                      : t('notifications.empty')}
                  </p>
                  <p className="mt-1 max-w-[230px] text-[11px] leading-relaxed text-[#5B736B]">
                    {filterTab === 'unread' && items.length > 0
                      ? t('notifications.allCaughtUpDesc')
                      : t('notifications.emptyDesc')}
                  </p>
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {visibleItems.map((n) => {
                    const meta = TYPE_META[n.notification_type] ?? TYPE_META.system;
                    const Icon = meta.icon;
                    const fullDateTitle = new Date(n.created_at).toLocaleString(
                      i18n.language === 'en' ? 'en-US' : 'id-ID',
                      { dateStyle: 'medium', timeStyle: 'short' },
                    );
                    return (
                      <li
                        key={n.id}
                        className={`group relative rounded-2xl border p-3 transition ${
                          n.is_read
                            ? 'border-transparent bg-white hover:border-[#DCEBE4]/80 hover:bg-[#F5FBF8]/70'
                            : 'border-emerald-200/70 bg-[#E6F7EF]/45 hover:bg-[#E6F7EF]/70'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${meta.badgeClass}`}
                          >
                            <Icon className="h-4 w-4" />
                          </div>

                          <div
                            role={meta.targetRoute ? 'button' : undefined}
                            tabIndex={meta.targetRoute ? 0 : undefined}
                            onClick={() => handleOpenItem(n, meta.targetRoute)}
                            onKeyDown={(e) => {
                              if (meta.targetRoute && (e.key === 'Enter' || e.key === ' ')) {
                                e.preventDefault();
                                handleOpenItem(n, meta.targetRoute);
                              }
                            }}
                            className={`min-w-0 flex-1 ${meta.targetRoute ? 'cursor-pointer' : ''}`}
                          >
                            <div className="flex items-center gap-1.5">
                              {!n.is_read && (
                                <span
                                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
                                  aria-hidden="true"
                                />
                              )}
                              <p className="truncate text-xs font-bold text-[#132A23]">{n.title}</p>
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-[#5B736B]">
                              {renderNotificationMessage(n.message)}
                            </p>
                            <div className="mt-1.5 flex items-center justify-between gap-2">
                              <span
                                title={fullDateTitle}
                                className="text-[10px] font-medium text-slate-400"
                              >
                                {formatRelativeTime(n.created_at)}
                              </span>
                              {meta.targetRoute && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 opacity-0 transition group-hover:opacity-100">
                                  {t('common.open')}
                                  <ChevronRight className="h-3 w-3" />
                                </span>
                              )}
                            </div>
                          </div>

                          {!n.is_read && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                markReadMutation.mutate(n.id);
                              }}
                              title={t('notifications.markRead')}
                              aria-label={t('notifications.markRead')}
                              className="shrink-0 rounded-xl p-1.5 text-emerald-600 transition hover:bg-emerald-100"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
