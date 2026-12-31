import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { WifiOff } from 'lucide-react';
import { useToast } from './ToastContext';

export function OfflineBanner() {
  const { t } = useTranslation();
  const toast = useToast();
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const wasOfflineRef = useRef(isOffline);

  useEffect(() => {
    const handleOffline = () => {
      wasOfflineRef.current = true;
      setIsOffline(true);
    };
    const handleOnline = () => {
      setIsOffline(false);
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        toast.success(t('ux.backOnline'));
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [t, toast]);

  return (
    <AnimatePresence>
      {isOffline && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.22 }}
          className="overflow-hidden border-b border-amber-200 bg-amber-50 text-amber-900"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-center gap-2 px-4 py-2 text-xs font-medium">
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>{t('ux.offlineBanner')}</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
