import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Camera, ImagePlus, Loader2, Sparkles, X } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import { compressReceiptImage } from '@/lib/image';
import type { ScannedReceipt } from '@/types/api';

interface ReceiptScanModalProps {
  open: boolean;
  onClose: () => void;
  onScanned: (result: ScannedReceipt) => void;
}

export function ReceiptScanModal({ open, onClose, onScanned }: ReceiptScanModalProps) {
  const { t } = useTranslation();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const scanMutation = useMutation({
    mutationFn: async (file: File) => {
      const compressed = await compressReceiptImage(file);
      setPreviewUrl(compressed.previewUrl);
      const res = await apiRequest<{ scan: ScannedReceipt }>('/transactions/scan-receipt', {
        method: 'POST',
        body: JSON.stringify({
          image_base64: compressed.base64,
          mime_type: compressed.mimeType,
        }),
      });
      return res.scan;
    },
    onSuccess: (scan) => {
      setErrorMsg(null);
      onScanned(scan);
      setPreviewUrl(null);
      onClose();
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Gagal membaca struk.';
      setErrorMsg(msg);
    },
  });

  const handleFile = (file: File | null | undefined) => {
    if (!file || scanMutation.isPending) return;
    setErrorMsg(null);
    scanMutation.mutate(file);
  };

  // Allow Ctrl+V paste of screenshots while modal is open
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [open, scanMutation.isPending]);

  if (!open) return null;

  const handleClose = () => {
    if (scanMutation.isPending) return;
    setPreviewUrl(null);
    setErrorMsg(null);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-3xl border border-[#DCEBE4] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#132A23]">{t('transactions.scanModalTitle')}</h2>
              <p className="text-xs text-[#5B736B]">{t('transactions.scanModalDesc')}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={scanMutation.isPending}
            onClick={handleClose}
            aria-label={t('common.close')}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Hidden file inputs */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            handleFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            handleFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        <div className="mt-5 space-y-4">
          {previewUrl ? (
            <div className="relative overflow-hidden rounded-2xl border border-[#DCEBE4] bg-slate-50">
              <img
                src={previewUrl}
                alt="Receipt preview"
                className="max-h-64 w-full object-contain"
              />
              {scanMutation.isPending && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/60 text-white backdrop-blur-[2px]">
                  <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
                  <p className="text-xs font-semibold">{t('transactions.scanningReceipt')}</p>
                </div>
              )}
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              className={`rounded-2xl border-2 border-dashed p-5 text-center transition ${
                isDragging
                  ? 'border-emerald-500 bg-emerald-50/60'
                  : 'border-[#DCEBE4] bg-[#F5FBF8]/60'
              }`}
            >
              <div className="grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
                >
                  <Camera className="h-4 w-4" />
                  {t('transactions.scanTakePhoto')}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#DCEBE4] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#132A23] transition hover:bg-[#E6F7EF]/60"
                >
                  <ImagePlus className="h-4 w-4 text-emerald-600" />
                  {t('transactions.scanChooseFile')}
                </button>
              </div>
              <p className="mt-3 text-[11px] text-[#5B736B]">{t('transactions.scanPasteHint')}</p>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {previewUrl && !scanMutation.isPending && (
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPreviewUrl(null);
                  setErrorMsg(null);
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t('transactions.scanTryAnother')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
