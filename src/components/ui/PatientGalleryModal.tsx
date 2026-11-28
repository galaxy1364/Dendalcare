import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Image as ImageIcon, X, Plus, Eye, Trash2, ShieldAlert } from 'lucide-react';
import type { Patient } from '@/lib/supabase';
import { useOverlayLayer } from '@/platform/overlayStack';
import { useFocusTrap } from '@/platform/focusEngine';
import { getActiveClinicalDraftSessionScope } from '@/design-system/primitives/FormEngine';

type Props = {
  open: boolean;
  onClose: () => void;
  patient: Patient | null;
};

type DentalImage = {
  id: string;
  url: string;
  category: 'opg' | 'periapical' | 'before' | 'after' | 'cbct';
  title: string;
  date: string;
};

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const MAX_CLINICAL_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

const CATEGORY_LABELS: Record<DentalImage['category'], { label: string; color: string }> = {
  opg: { label: 'رادیولوژی OPG', color: '#0369A1' },
  periapical: { label: 'تک‌دندان PA', color: '#176B52' },
  before: { label: 'قبل درمان', color: '#92510C' },
  after: { label: 'بعد درمان', color: '#5B3CC4' },
  cbct: { label: 'سی‌تی‌اسکن CBCT', color: '#B02364' },
};

/**
 * Volatile in-memory clinical gallery cache strictly partitioned by
 * tenant + branch + user + patient.
 * Patient radiographs are never persisted in browser Web Storage.
 */
const volatilePatientGalleryStore = new Map<string, DentalImage[]>();

let galleryCleanupListenersBound = false;

function buildPatientGalleryScopeKey(patientId: string): string {
  const scope = getActiveClinicalDraftSessionScope();
  const safePatient = (patientId || 'none').trim() || 'none';
  return `t:${scope.tenantId}|b:${scope.branchId}|u:${scope.userId}|p:${safePatient}`;
}

export function purgeLegacyPatientGalleryStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('dental_images_')) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore restricted storage access
  }
}

export function clearAllPatientGalleryMemory(): void {
  volatilePatientGalleryStore.clear();
  purgeLegacyPatientGalleryStorage();
}

export function getPatientGalleryMemoryCount(): number {
  return volatilePatientGalleryStore.size;
}

export function readVolatilePatientGallery(patientId: string): DentalImage[] {
  const list = volatilePatientGalleryStore.get(buildPatientGalleryScopeKey(patientId));
  return list ? [...list] : [];
}

export function writeVolatilePatientGallery(patientId: string, images: DentalImage[]): void {
  const key = buildPatientGalleryScopeKey(patientId);
  if (images.length === 0) {
    volatilePatientGalleryStore.delete(key);
    return;
  }
  volatilePatientGalleryStore.set(key, [...images]);
}

function bindPatientGalleryLifecycleCleanup(): void {
  if (galleryCleanupListenersBound || typeof window === 'undefined') return;
  galleryCleanupListenersBound = true;
  const purge = () => clearAllPatientGalleryMemory();
  window.addEventListener('minadental-user-changed', purge);
  window.addEventListener('minadental-branch-changed', purge);
  window.addEventListener('minadental-auth-changed', (ev: Event) => {
    const detail = (ev as CustomEvent<{ status?: string }>).detail;
    if (detail?.status && detail.status !== 'authenticated') {
      purge();
    }
  });
  window.addEventListener('pagehide', purge);
}

bindPatientGalleryLifecycleCleanup();

export function PatientGalleryModal({ open, onClose, patient }: Props) {
  const isVisible = Boolean(open && patient);
  const titleId = useId();
  const previewTitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  const patientId = patient?.id ?? '';
  const [images, setImages] = useState<DentalImage[]>(() =>
    patientId ? readVolatilePatientGallery(patientId) : []
  );
  const [activeCategory, setActiveCategory] = useState<'all' | DentalImage['category']>('all');
  const [selectedPreview, setSelectedPreview] = useState<DentalImage | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Purge any legacy plaintext radiographs and strictly re-isolate state on patient change
  useEffect(() => {
    purgeLegacyPatientGalleryStorage();
    setSelectedPreview(null);
    setActiveCategory('all');
    setUploadError(null);
    if (!patientId) {
      setImages([]);
      return;
    }
    setImages(readVolatilePatientGallery(patientId));
  }, [patientId, open]);

  // Clear local React state immediately on account/branch change or sign-out
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSessionChange = () => {
      setImages([]);
      setSelectedPreview(null);
      setUploadError(null);
    };
    window.addEventListener('minadental-user-changed', handleSessionChange);
    window.addEventListener('minadental-branch-changed', handleSessionChange);
    return () => {
      window.removeEventListener('minadental-user-changed', handleSessionChange);
      window.removeEventListener('minadental-branch-changed', handleSessionChange);
    };
  }, []);

  const { layerId, zIndex, handleBackdropClick, requestClose } = useOverlayLayer({
    id: `patient_gallery_modal_${patientId || 'none'}`,
    open: isVisible,
    kind: 'modal',
    onClose,
    closeOnEscape: true,
    closeOnBackdrop: true,
    containerRef: dialogRef,
  });

  useFocusTrap(dialogRef, isVisible && !selectedPreview, {
    layerId,
    onEscape: () => void requestClose('escape'),
  });

  const previewOverlay = useOverlayLayer({
    id: `patient_gallery_preview_${selectedPreview?.id ?? 'none'}`,
    open: Boolean(isVisible && selectedPreview),
    kind: 'modal',
    onClose: () => setSelectedPreview(null),
    closeOnEscape: true,
    closeOnBackdrop: true,
    containerRef: previewRef,
  });

  useFocusTrap(previewRef, Boolean(isVisible && selectedPreview), {
    layerId: previewOverlay.layerId,
    onEscape: () => void previewOverlay.requestClose('escape'),
  });

  const filtered = useMemo(
    () => (activeCategory === 'all' ? images : images.filter((img) => img.category === activeCategory)),
    [activeCategory, images]
  );

  if (!isVisible || !patient || typeof document === 'undefined') return null;

  const handleFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    category: DentalImage['category']
  ) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
      setUploadError('فرمت فایل مجاز نیست. لطفاً تصویر JPEG، PNG یا WebP انتخاب کنید.');
      return;
    }
    if (file.size > MAX_CLINICAL_IMAGE_BYTES) {
      setUploadError('حجم تصویر بیش از ۱۰ مگابایت است و قابل بارگذاری نیست.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const url = typeof event.target?.result === 'string' ? event.target.result : '';
      if (!url.startsWith('data:image/')) {
        setUploadError('محتوای فایل به‌عنوان تصویر معتبر تایید نشد.');
        return;
      }
      const newImg: DentalImage = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `img_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
        url,
        category,
        title: file.name.replace(/\.[^/.]+$/, '').slice(0, 80),
        date: new Date().toISOString().slice(0, 10),
      };

      setImages((prev) => {
        const updated = [newImg, ...prev];
        writeVolatilePatientGallery(patient.id, updated);
        return updated;
      });
    };
    reader.readAsDataURL(file);
  };

  const handleDelete = (id: string) => {
    setImages((prev) => {
      const updated = prev.filter((img) => img.id !== id);
      writeVolatilePatientGallery(patient.id, updated);
      return updated;
    });
    setSelectedPreview((curr) => (curr?.id === id ? null : curr));
  };

  return (
    <>
      {createPortal(
        <div
          className="fixed inset-0 flex items-center justify-center p-4 bg-[var(--md-backdrop)] backdrop-blur-sm animate-fade-in"
          style={{ zIndex }}
          dir="rtl"
          data-overlay-layer-id={layerId}
          onClick={() => handleBackdropClick()}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            data-testid="patient_gallery_modal"
            className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#11202E] border border-[#D8E2EA] dark:border-[#25394D] rounded-[var(--radius-modal,24px)] shadow-2xl p-6 text-[#14283B] dark:text-[#F1F5F9] animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 pb-4 mb-4 border-b border-[#D8E2EA] dark:border-[#25394D]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-[#E2F5F3] dark:bg-[#0D2E2D] text-[#087C76] dark:text-[#2DD4BF] flex items-center justify-center shrink-0">
                  <Camera size={20} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 id={titleId} className="text-base font-bold truncate">
                    گالری رادیولوژی و تصاویر بالینی
                  </h3>
                  <p className="text-xs text-[#526779] dark:text-[#9FB1C1] truncate">
                    بیمار: {patient.first_name} {patient.last_name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => requestClose('close_button')}
                aria-label="بستن گالری تصاویر بالینی"
                data-testid="patient_gallery_close_btn"
                className="min-w-[var(--md-touch-min)] min-h-[var(--md-touch-min)] w-12 h-12 rounded-full bg-[#EEF3F7] dark:bg-[#162738] hover:bg-[#D8E2EA] dark:hover:bg-[#1F354B] flex items-center justify-center text-[#14283B] dark:text-[#F1F5F9] shrink-0 transition-colors"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            {uploadError && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-[#FECDD3] bg-[#FFF1F2] dark:bg-[#2A1218] dark:border-[#7F1D1D] px-3 py-2.5 text-xs font-bold text-[#AD293C] dark:text-[#FDA4AF] flex items-center gap-2"
              >
                <ShieldAlert size={16} aria-hidden="true" className="shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}

            {/* Category Filters & Upload Button */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveCategory('all')}
                  aria-pressed={activeCategory === 'all'}
                  className={`min-h-[var(--md-touch-min)] px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                    activeCategory === 'all'
                      ? 'bg-[#087C76] text-white shadow-sm'
                      : 'bg-[#EEF3F7] dark:bg-[#162738] text-[#14283B] dark:text-[#F1F5F9]'
                  }`}
                >
                  همه ({images.length.toLocaleString('fa-IR')})
                </button>
                {(Object.entries(CATEGORY_LABELS) as Array<[DentalImage['category'], { label: string; color: string }]>).map(
                  ([cat, cfg]) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveCategory(cat)}
                      aria-pressed={activeCategory === cat}
                      className={`min-h-[var(--md-touch-min)] px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                        activeCategory === cat
                          ? 'text-white shadow-sm'
                          : 'bg-[#EEF3F7] dark:bg-[#162738] text-[#14283B] dark:text-[#F1F5F9]'
                      }`}
                      style={activeCategory === cat ? { background: cfg.color } : undefined}
                    >
                      {cfg.label}
                    </button>
                  )
                )}
              </div>

              <label className="cursor-pointer min-h-[var(--md-touch-min)] flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#087C76] hover:bg-[#065A56] text-white text-xs font-bold shadow-sm transition-colors">
                <Plus size={16} aria-hidden="true" />
                <span>افزودن تصویر / OPG</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  onChange={(e) => handleFileUpload(e, activeCategory === 'all' ? 'opg' : activeCategory)}
                />
              </label>
            </div>

            {/* Image Grid */}
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center border-2 border-dashed border-[#D8E2EA] dark:border-[#25394D] rounded-2xl">
                <ImageIcon size={40} className="text-[#526779] dark:text-[#9FB1C1] mb-2" aria-hidden="true" />
                <p className="text-sm font-semibold text-[#14283B] dark:text-[#F1F5F9]">
                  تصویری در این دسته ثبت نشده است
                </p>
                <p className="text-xs text-[#526779] dark:text-[#9FB1C1] mt-1">
                  تصاویر بالینی تنها در حافظه امن نشست جاری نگهداری می‌شوند و هنگام خروج پاکسازی می‌گردند.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {filtered.map((img) => {
                  const cfg = CATEGORY_LABELS[img.category] || CATEGORY_LABELS.opg;
                  return (
                    <div
                      key={img.id}
                      className="group relative rounded-2xl overflow-hidden bg-[#162738] border border-[#D8E2EA] dark:border-[#25394D] aspect-square flex flex-col justify-end"
                    >
                      <img
                        src={img.url}
                        alt={img.title}
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

                      {/* Actions overlay */}
                      <div className="relative z-10 p-2.5 flex items-center justify-between gap-2">
                        <span
                          className="px-2 py-1 rounded-md text-xs font-bold text-white shadow-sm truncate"
                          style={{ background: cfg.color }}
                        >
                          {cfg.label}
                        </span>
                        <div className="flex gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setSelectedPreview(img)}
                            aria-label={`بزرگ‌نمایی تصویر ${img.title}`}
                            className="min-w-[var(--md-touch-min)] min-h-[var(--md-touch-min)] w-12 h-12 rounded-xl bg-black/65 hover:bg-black/85 backdrop-blur-md flex items-center justify-center text-white"
                          >
                            <Eye size={16} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(img.id)}
                            aria-label={`حذف تصویر ${img.title}`}
                            className="min-w-[var(--md-touch-min)] min-h-[var(--md-touch-min)] w-12 h-12 rounded-xl bg-[#AD293C] hover:bg-[#8A1F2E] flex items-center justify-center text-white"
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* Nested L2 Fullscreen image viewer routed through central overlayStack */}
      {selectedPreview &&
        createPortal(
          <div
            className="fixed inset-0 bg-black/90 flex flex-col items-center justify-center p-4 animate-fade-in"
            style={{ zIndex: previewOverlay.zIndex }}
            dir="rtl"
            data-overlay-layer-id={previewOverlay.layerId}
            onClick={() => previewOverlay.handleBackdropClick()}
          >
            <div
              ref={previewRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={previewTitleId}
              className="relative flex flex-col items-center justify-center max-w-full max-h-full"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => previewOverlay.requestClose('close_button')}
                aria-label="بستن پیش‌نمایش تمام‌صفحه"
                className="self-end mb-3 min-w-[var(--md-touch-min)] min-h-[var(--md-touch-min)] w-12 h-12 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white"
              >
                <X size={20} aria-hidden="true" />
              </button>
              <img
                src={selectedPreview.url}
                alt={selectedPreview.title}
                className="max-w-full max-h-[75vh] object-contain rounded-xl shadow-2xl"
              />
              <p id={previewTitleId} className="mt-4 text-sm font-bold text-white">
                {selectedPreview.title}
              </p>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
