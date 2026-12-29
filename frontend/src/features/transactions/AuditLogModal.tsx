import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { History, X } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import { formatIDR } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import type { TransactionAuditLog } from '@/types/api';

interface AuditLogModalProps {
  open: boolean;
  onClose: () => void;
}

export function AuditLogModal({ open, onClose }: AuditLogModalProps) {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'en' ? 'en-US' : 'id-ID';
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.transactionAuditLogs,
    queryFn: () => apiRequest<{ audit_logs: TransactionAuditLog[] }>('/transactions/audit-logs?limit=30'),
    enabled: open,
  });

  if (!open) return null;

  const logs = data?.audit_logs ?? [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-emerald-600" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">{t('transactions.auditTitle')}</h2>
              <p className="text-xs text-slate-500">
                {t('transactions.auditDesc')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex-1 overflow-y-auto">
          {isLoading ? (
            <p className="py-8 text-center text-sm text-slate-500">{t('transactions.auditLoading')}</p>
          ) : logs.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">
              {t('transactions.auditEmpty')}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {logs.map((entry) => {
                const isDelete = entry.action === 'delete';
                return (
                  <li key={entry.id} className="py-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          isDelete
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {isDelete ? t('transactions.auditDeleted') : t('transactions.auditUpdated')}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {new Date(entry.created_at).toLocaleString(dateLocale, {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>

                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-xl bg-slate-50 p-2.5">
                        <p className="text-[10px] font-semibold uppercase text-slate-400">
                          {t('transactions.auditBefore')}
                        </p>
                        <p className="mt-0.5 font-semibold text-slate-800">
                          {entry.before_json.description || entry.before_json.category_name || t('nav.transactions')}
                        </p>
                        <p className="text-slate-600">
                          {formatIDR(entry.before_json.amount ?? 0)}
                          {entry.before_json.category_name ? ` · ${entry.before_json.category_name}` : ''}
                        </p>
                      </div>

                      {entry.after_json ? (
                        <div className="rounded-xl bg-emerald-50/50 p-2.5">
                          <p className="text-[10px] font-semibold uppercase text-emerald-700">
                            {t('transactions.auditAfter')}
                          </p>
                          <p className="mt-0.5 font-semibold text-slate-800">
                            {entry.after_json.description || entry.after_json.category_name || t('nav.transactions')}
                          </p>
                          <p className="text-slate-600">
                            {formatIDR(entry.after_json.amount ?? 0)}
                            {entry.after_json.category_name ? ` · ${entry.after_json.category_name}` : ''}
                          </p>
                        </div>
                      ) : (
                        <div className="flex items-center rounded-xl bg-rose-50/40 p-2.5 text-rose-700">
                          {t('transactions.auditSoftDeleted')}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
