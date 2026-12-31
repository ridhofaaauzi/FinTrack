import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Camera, ImagePlus, Loader2, Sparkles, SwitchCamera, X } from 'lucide-react';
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
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Live webcam / camera viewfinder state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraLoading(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      // Fallback to native file/camera input if getUserMedia is unavailable
      if (!navigator.mediaDevices?.getUserMedia) {
        cameraInputRef.current?.click();
        return;
      }

      stopCamera();
      setErrorMsg(null);
      setPreviewUrl(null);
      setCameraActive(true);
      setCameraLoading(true);

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
        } catch {
          // Fallback for desktop webcams that reject facingMode constraints
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraLoading(false);
      } catch {
        stopCamera();
        setErrorMsg(t('transactions.scanCameraDenied'));
      }
    },
    [stopCamera, t],
  );

  // Ensure camera stream stops when modal closes or unmounts
  useEffect(() => {
    if (!open) {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [open, stopCamera]);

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
      stopCamera();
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
    stopCamera();
    setErrorMsg(null);
    scanMutation.mutate(file);
  };

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const capturedFile = new File([blob], `receipt-${Date.now()}.jpg`, { type: 'image/jpeg' });
        stopCamera();
        handleFile(capturedFile);
      },
      'image/jpeg',
      0.92,
    );
  };

  const handleSwitchCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    void startCamera(next);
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
    stopCamera();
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
          {cameraActive ? (
            <div className="space-y-3">
              <div className="relative overflow-hidden rounded-2xl border border-[#DCEBE4] bg-slate-950">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="aspect-[4/3] w-full object-cover"
                />
                {/* Subtle receipt framing guide */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-4 rounded-xl border-2 border-dashed border-emerald-400/60"
                />
                {cameraLoading && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/75 text-white">
                    <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                    <p className="text-xs font-medium">{t('transactions.scanCameraStarting')}</p>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={stopCamera}
                  className="rounded-xl border border-[#DCEBE4] bg-white px-3.5 py-2 text-xs font-semibold text-[#5B736B] transition hover:bg-[#F5FBF8]"
                >
                  {t('common.cancel')}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSwitchCamera}
                    title={t('transactions.scanSwitchCamera')}
                    aria-label={t('transactions.scanSwitchCamera')}
                    className="inline-flex items-center justify-center rounded-xl border border-[#DCEBE4] bg-white p-2 text-[#132A23] transition hover:bg-[#E6F7EF]"
                  >
                    <SwitchCamera className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={cameraLoading}
                    onClick={handleCaptureFrame}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Camera className="h-4 w-4" />
                    {t('transactions.scanCaptureBtn')}
                  </button>
                </div>
              </div>
            </div>
          ) : previewUrl ? (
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
                  onClick={() => void startCamera(facingMode)}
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
