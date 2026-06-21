import { useCallback, useState } from 'react';
import Cropper, { type Area } from 'react-easy-crop';
import { useTranslation } from 'react-i18next';
import { Loader2, X, ZoomIn } from 'lucide-react';
import { ModalPortal } from './ModalPortal';
import { getCroppedImageDataUrl } from '../lib/cropImage';

type Props = {
  imageSrc: string;
  aspect?: number;
  cropShape?: 'round' | 'rect';
  title: string;
  hint: string;
  zoomLabel: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: (dataUrl: string) => void;
};

export function ImageCropModal({
  imageSrc,
  aspect = 1,
  cropShape = 'rect',
  title,
  hint,
  zoomLabel,
  confirmLabel,
  onCancel,
  onConfirm,
}: Props) {
  const { t } = useTranslation();
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [processing, setProcessing] = useState(false);

  const onCropComplete = useCallback((_area: Area, pixels: Area) => {
    setCroppedAreaPixels(pixels);
  }, []);

  const handleConfirm = async () => {
    if (!croppedAreaPixels || processing) return;
    setProcessing(true);
    try {
      const dataUrl = await getCroppedImageDataUrl(imageSrc, croppedAreaPixels, 512, 0.85, cropShape);
      onConfirm(dataUrl);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 backdrop-blur-sm p-4 animate-fadeIn"
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-crop-title"
      >
        <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl overflow-hidden">
          <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-2 border-b border-dark-100">
            <div className="min-w-0">
              <h3 id="image-crop-title" className="text-base font-display font-bold text-dark-900">
                {title}
              </h3>
              <p className="mt-0.5 text-xs text-dark-500 leading-snug">{hint}</p>
            </div>
            <button
              type="button"
              onClick={onCancel}
              disabled={processing}
              className="shrink-0 rounded-lg p-1.5 text-dark-400 hover:bg-dark-50 hover:text-dark-700 disabled:opacity-50"
              aria-label={t('common.close')}
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="relative h-[min(62vw,17.5rem)] sm:h-72 bg-dark-900">
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              aspect={aspect}
              cropShape={cropShape}
              showGrid={cropShape === 'rect'}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={onCropComplete}
            />
          </div>

          <div className="px-4 py-3 border-t border-dark-100 bg-dark-50/50">
            <label className="flex items-center gap-3 text-xs font-semibold text-dark-600">
              <ZoomIn className="h-4 w-4 shrink-0 text-dark-400" aria-hidden />
              <span className="shrink-0">{zoomLabel}</span>
              <input
                type="range"
                min={1}
                max={3}
                step={0.01}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-full accent-[var(--accent-primary,#f97316)]"
                aria-valuemin={1}
                aria-valuemax={3}
                aria-valuenow={zoom}
              />
            </label>
          </div>

          <div className="flex gap-2 px-4 pb-4 pt-1">
            <button
              type="button"
              onClick={onCancel}
              disabled={processing}
              className="flex-1 rounded-xl border border-dark-200 px-4 py-2.5 text-sm font-semibold text-dark-700 hover:bg-dark-50 disabled:opacity-60"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={processing || !croppedAreaPixels}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-accent px-4 py-2.5 text-sm font-semibold text-white shadow-medium hover:opacity-95 disabled:opacity-60"
            >
              {processing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
