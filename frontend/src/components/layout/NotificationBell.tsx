import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { Bell, Check, CheckCheck } from 'lucide-react';
import { AnimatedIDR } from '@/components/ui/AnimatedIDR';
import { apiRequest } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import type { NotificationListResponse } from '@/types/api';

interface NotificationBellProps {
  align?: 'left' | 'right';
}

const RP_TOKEN_REGEX = /(Rp\s?[\d.]+)/gi;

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
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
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

  const unreadCount = data?.unread_count ?? 0;
  const items = data?.notifications ?? [];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Notifikasi"
        aria-expanded={open}
        className="relative rounded-xl p-2 text-[#5B736B] transition hover:bg-[#E6F7EF]/70 hover:text-[#132A23]"
      >
        <Bell className={`h-4 w-4 transition-transform ${open ? 'scale-110 text-emerald-700' : ''}`} />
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
            className={`absolute z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] origin-top rounded-3xl border border-[#DCEBE4] bg-white shadow-xl shadow-emerald-950/10 ${
              align === 'left' ? 'left-0 origin-top-left' : 'right-0 origin-top-right'
            }`}
          >
          <div className="flex items-center justify-between border-b border-[#DCEBE4]/70 px-4 py-3">
            <span className="text-sm font-bold text-[#132A23]">{t('notifications.title')}</span>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markAllMutation.isPending}
                onClick={() => markAllMutation.mutate()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                {t('notifications.markAllRead')}
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-slate-400">
                {t('notifications.empty')}
              </p>
            ) : (
              <ul className="divide-y divide-[#DCEBE4]/50">
                {items.map((n) => (
                  <li
                    key={n.id}
                    className={`px-4 py-3 transition-colors ${
                      n.is_read ? 'bg-white' : 'bg-[#E6F7EF]/45'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#132A23]">{n.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#5B736B]">
                          {renderNotificationMessage(n.message)}
                        </p>
                        <p className="mt-1 text-[10px] text-slate-400">
                          {new Date(n.created_at).toLocaleString(i18n.language === 'en' ? 'en-US' : 'id-ID', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </p>
                      </div>
                      {!n.is_read && (
                        <button
                          type="button"
                          onClick={() => markReadMutation.mutate(n.id)}
                          title={t('notifications.markRead')}
                          className="shrink-0 rounded-lg p-1 text-emerald-600 transition hover:bg-emerald-100"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}
