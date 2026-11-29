import { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles } from 'lucide-react';
import type { AtomicUpdateProgress, UpdateSnapshot } from '@/lib/updateManager';
import { useOverlayLayer } from '@/platform/overlayStack';

export interface ShellUpdateBannerProps {
  updateSnapshot: UpdateSnapshot;
  updateAvailable: boolean;
  otaUpdateInfo: {
    version: string;
    build?: number;
    releaseId?: string;
    releaseNotes: string;
    publishedBy: string;
  } | null;
  installingUpdate: boolean;
  atomicProgress: AtomicUpdateProgress | null;
  applyUpdate: (forceEvenIfBusy?: boolean) => Promise<void>;
  deferUpdate: (minutes?: number) => void;
  openNativeUpdateStore: () => void;
}

/**
 * GE-0026 Signed Atomic OTA Banner & Critical Update Activation Dialog:
 * - Critical update alertdialog wired to Single Overlay Controller (clinicalCritical=true, tokenized zIndex, inert isolation)
 * - Strict 48 CSS px touch targets across all action controls
 */
export function ShellUpdateBanner({
  updateSnapshot,
  updateAvailable,
  otaUpdateInfo,
  installingUpdate,
  atomicProgress,
  applyUpdate,
  deferUpdate,
  openNativeUpdateStore,
}: ShellUpdateBannerProps) {
  const criticalDialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  const showUpdateBanner =
    updateAvailable &&
    !(
      updateSnapshot.candidate?.deferredUntil &&
      Date.parse(updateSnapshot.candidate.deferredUntil) > Date.now() &&
      updateSnapshot.candidate.manifest.urgency !== 'critical'
    );

  const showCriticalModal =
    updateSnapshot.candidate?.manifest.urgency === 'critical' &&
    updateSnapshot.state === 'READY_TO_ACTIVATE';

  const { layerId, zIndex } = useOverlayLayer({
    open: showCriticalModal,
    kind: 'alertdialog',
    onClose: () => {
      // Critical security update dialog requires explicit activation; never dismissed via Escape/backdrop
    },
    closeOnEscape: false,
    closeOnBackdrop: false,
    closeOnSystemBack: false,
    lockBodyScroll: true,
    blockEdgeBack: true,
    clinicalCritical: true,
    containerRef: criticalDialogRef,
  });

  return (
    <>
      {showUpdateBanner && (
        <div
          data-testid="top_atomic_update_banner"
          className="p-2.5 rounded-[var(--radius-card)] bg-[#EFF6FF] dark:bg-[#102338] text-[var(--md-ink)] border border-[#BFDBFE] dark:border-[#1E3A5F] animate-fade-in"
        >
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
            <div className="flex items-start gap-2 text-xs font-bold min-w-0 flex-1">
              <Sparkles size={16} className="text-[#0369A1] dark:text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <span className="block leading-snug">
                  {updateSnapshot.state === 'NATIVE_STORE_REQUIRED'
                    ? updateSnapshot.platform === 'android' && !updateSnapshot.capabilities.supportsStoreDeepLink
                      ? `نسخه جدید اندروید v${otaUpdateInfo?.version} (#${otaUpdateInfo?.build}) آماده دانلود و نصب است`
                      : `نسخه جدید v${otaUpdateInfo?.version} در فروشگاه رسمی آماده است`
                    : updateSnapshot.state === 'WAITING_FOR_SAFE_POINT'
                    ? `نسخه v${otaUpdateInfo?.version} تأیید شد — در انتظار نقطه امن`
                    : updateSnapshot.state === 'READY_TO_ACTIVATE'
                    ? `نسخه v${otaUpdateInfo?.version} تأیید شد و آماده فعال‌سازی است`
                    : `انتشار جدید v${otaUpdateInfo?.version} (#${otaUpdateInfo?.build}) در دسترس است`}
                </span>
                {otaUpdateInfo?.releaseNotes && (
                  <span className="block text-xs font-medium text-[var(--md-ink-secondary)] leading-snug mt-0.5">
                    {otaUpdateInfo.releaseNotes}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {updateSnapshot.candidate?.manifest.urgency !== 'critical' && !installingUpdate && (
                <button
                  type="button"
                  onClick={() => deferUpdate(30)}
                  data-testid="top_update_defer_btn"
                  className="min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)] px-3 py-1.5 rounded-[var(--radius-btn)] bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-ink)] font-bold text-xs"
                >
                  بعداً
                </button>
              )}
              {updateSnapshot.state === 'NATIVE_STORE_REQUIRED' ? (
                <button
                  type="button"
                  onClick={openNativeUpdateStore}
                  data-testid="top_atomic_update_install_btn"
                  className="min-h-[var(--md-touch-min)] px-3.5 py-1.5 rounded-[var(--radius-btn)] bg-[#0369A1] text-white font-bold text-xs"
                >
                  {updateSnapshot.platform === 'android' && !updateSnapshot.capabilities.supportsStoreDeepLink
                    ? 'دانلود APK جدید'
                    : 'فروشگاه رسمی'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void applyUpdate(false)}
                  disabled={installingUpdate}
                  data-testid="top_atomic_update_install_btn"
                  className="min-h-[var(--md-touch-min)] px-3.5 py-1.5 rounded-[var(--radius-btn)] bg-[#0369A1] text-white font-bold text-xs disabled:opacity-70"
                >
                  {installingUpdate
                    ? atomicProgress?.determinate && atomicProgress.percent !== null
                      ? `بررسی (${atomicProgress.percent}%)...`
                      : 'در حال تأیید...'
                    : updateSnapshot.state === 'WAITING_FOR_SAFE_POINT'
                    ? 'فعال‌سازی امن'
                    : 'دریافت و فعال‌سازی'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showCriticalModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="critical_update_modal"
            data-overlay-layer-id={layerId}
            dir="rtl"
            style={{ zIndex }}
            className="fixed inset-0 bg-[var(--md-backdrop)] backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              ref={criticalDialogRef}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby={titleId}
              aria-describedby={descId}
              className="w-full max-w-sm rounded-[var(--radius-card)] bg-[var(--md-surface)] border border-[var(--md-border)] p-5 space-y-3 shadow-xl"
            >
              <h2 id={titleId} className="text-sm font-black text-[var(--md-ink)]">
                به‌روزرسانی امنیتی ضروری آماده فعال‌سازی است
              </h2>
              <p id={descId} className="text-xs text-[var(--md-ink-secondary)] leading-relaxed">
                نسخه v{updateSnapshot.candidate?.manifest.semver} ({updateSnapshot.candidate?.manifest.releaseId}) دریافت و با SHA-256 تأیید شده است. تمامی پرونده‌ها، فرم‌های پیش‌نویس و صف آفلاین محفوظ می‌مانند.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void applyUpdate(false)}
                  className="flex-1 min-h-[var(--md-touch-min)] rounded-[var(--radius-btn)] bg-[var(--md-primary)] hover:bg-[var(--md-primary-hover)] text-[var(--md-on-primary,#FFFFFF)] text-xs font-extrabold"
                >
                  ذخیره و فعال‌سازی اکنون
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
