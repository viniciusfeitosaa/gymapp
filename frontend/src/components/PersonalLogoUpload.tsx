import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { resolveAssetUrl } from '../lib/resolveAssetUrl';
import { ImageCropModal } from './ImageCropModal';
import type { User } from '../types';

type Props = {
  user: User | null;
  onUpdated: (data: Partial<User>) => void;
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(file);
  });
}

export function PersonalLogoUpload({ user, onUpdated }: Props) {
  const { t } = useTranslation();
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');
  const [cropSrc, setCropSrc] = useState<string | null>(null);

  const logoSrc = resolveAssetUrl(user?.logoUrl);

  const resetFileInput = () => {
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  };

  const validateFile = (file: File): boolean => {
    setError('');

    if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
      setError(t('personal.logo.invalidType'));
      return false;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError(t('personal.logo.tooLarge'));
      return false;
    }
    return true;
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!validateFile(file)) {
      resetFileInput();
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setCropSrc(dataUrl);
    } catch {
      setError(t('personal.logo.uploadError'));
      resetFileInput();
    }
  };

  const uploadLogo = async (logo: string) => {
    setUploading(true);
    setError('');
    try {
      const res = await api.post<User>('/personal/me/logo', { logo });
      onUpdated(res.data);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      setError(
        apiErr.response?.data?.error ||
          (err instanceof Error ? err.message : t('personal.logo.uploadError'))
      );
    } finally {
      setUploading(false);
      resetFileInput();
    }
  };

  const handleCropConfirm = async (logo: string) => {
    setCropSrc(null);
    await uploadLogo(logo);
  };

  const handleCropCancel = () => {
    setCropSrc(null);
    resetFileInput();
  };

  const handleRemove = async () => {
    setError('');
    setRemoving(true);
    try {
      const res = await api.delete<User>('/personal/me/logo');
      onUpdated(res.data);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string } } };
      setError(apiErr.response?.data?.error || t('personal.logo.removeError'));
    } finally {
      setRemoving(false);
    }
  };

  const openGallery = () => {
    if (uploading || removing || cropSrc) return;
    galleryInputRef.current?.click();
  };

  return (
    <>
      <div className="rounded-xl border border-dark-100 bg-dark-50/40 p-4 md:p-5">
        <h4 className="text-base font-display font-bold text-dark-900 mb-4">{t('personal.logo.title')}</h4>

        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
          <div className="relative shrink-0">
            <div className="w-24 h-24 md:w-28 md:h-28 rounded-full border-2 border-dashed border-dark-200 bg-white flex items-center justify-center overflow-hidden shadow-soft">
              {logoSrc ? (
                <img
                  src={logoSrc}
                  alt={t('personal.logo.alt')}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-dark-300 gap-1">
                  <Camera className="w-8 h-8" />
                  <span className="text-[10px] font-medium">{t('personal.logo.empty')}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex-1 w-full space-y-2">
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/*"
              className="hidden"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
            <button
              type="button"
              disabled={uploading || removing || Boolean(cropSrc)}
              onClick={openGallery}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-accent text-white text-sm font-semibold shadow-medium hover:opacity-95 disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ImagePlus className="w-4 h-4" />
              )}
              {logoSrc ? t('personal.logo.changeLogo') : t('personal.logo.chooseGallery')}
            </button>
            {logoSrc && (
              <button
                type="button"
                disabled={uploading || removing || Boolean(cropSrc)}
                onClick={handleRemove}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-red-200 text-red-700 text-sm font-semibold hover:bg-red-50 disabled:opacity-60"
              >
                {removing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                {t('personal.logo.removeLogo')}
              </button>
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        </div>
      </div>

      {cropSrc && (
        <ImageCropModal
          imageSrc={cropSrc}
          aspect={1}
          cropShape="round"
          title={t('personal.logo.cropTitle')}
          hint={t('personal.logo.cropHint')}
          zoomLabel={t('personal.logo.cropZoom')}
          confirmLabel={t('personal.logo.cropConfirm')}
          onCancel={handleCropCancel}
          onConfirm={(logo) => void handleCropConfirm(logo)}
        />
      )}
    </>
  );
}
