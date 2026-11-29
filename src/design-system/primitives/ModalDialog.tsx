import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import { useFocusTrap } from '@/platform/focusEngine';
import { useOverlayLayer, type OverlayKind } from '@/platform/overlayStack';

export interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  role?: 'dialog' | 'alertdialog';
  kind?: OverlayKind;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  /** Blocks accidental backdrop/Escape/swipe/back/navigation dismissal for clinical-critical actions */
  clinicalCritical?: boolean;
  guardUnsavedDraft?: boolean;
  headerBg?: string;
  headerIcon?: ReactNode;
  headerBadge?: ReactNode;
  maxWidthClass?: string;
  align?: 'center' | 'top';
  testId?: string;
  closeButtonTestId?: string;
  closeLabel?: string;
  children: ReactNode;
}

/**
 * GE-0027 Enterprise Accessible Modal Dialog Primitive
 * - Routes ALL dismissal triggers (Escape, Backdrop, Close Button, System Back, Navigation) through Single Overlay Controller
 * - Displays an explicit clinical-safe unsaved-draft confirmation guard when exit is blocked by dirty clinical data
 * - Uses semantic design system CSS variables & strict 48 CSS px touch targets
 */
export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  role = 'dialog',
  kind = 'modal',
  closeOnBackdrop = true,
  closeOnEscape = true,
  clinicalCritical,
  guardUnsavedDraft = false,
  headerBg,
  headerIcon,
  headerBadge,
  maxWidthClass = 'max-w-lg',
  align = 'center',
  testId,
  closeButtonTestId,
  closeLabel = 'بستن پنجره',
  children,
}: ModalDialogProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const isClinicalCritical = clinicalCritical ?? role === 'alertdialog';

  const {
    layerId,
    zIndex,
    requestClose,
    handleBackdropClick,
    blockedDismissReason,
    clearBlockedDismiss,
  } = useOverlayLayer({
    open,
    kind: role === 'alertdialog' ? 'alertdialog' : kind,
    onClose,
    closeOnEscape: isClinicalCritical ? false : closeOnEscape,
    closeOnBackdrop: isClinicalCritical ? false : closeOnBackdrop,
    closeOnSystemBack: !isClinicalCritical,
    lockBodyScroll: true,
    blockEdgeBack: true,
    clinicalCritical: isClinicalCritical,
    guardUnsavedDraft,
    containerRef: dialogRef,
  });

  useFocusTrap(dialogRef, open, {
    onEscape: closeOnEscape && !isClinicalCritical ? () => void requestClose('escape') : undefined,
    layerId,
  });

  if (!open || typeof document === 'undefined') return null;

  const isColoredHeader = Boolean(headerBg);

  return createPortal(
    <div
      className={`fixed inset-0 flex justify-center px-3 sm:px-4 bg-[var(--md-backdrop)] backdrop-blur-sm animate-fade-in ${
        align === 'top' ? 'items-start pt-12 sm:pt-16 pb-6' : 'items-center py-4'
      }`}
      style={{ zIndex }}
      dir="rtl"
      data-testid={testId}
      data-overlay-layer-id={layerId}
      onClick={() => {
        handleBackdropClick();
      }}
    >
      <div
        ref={dialogRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? descId : undefined}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${maxWidthClass} max-h-[90dvh] flex flex-col bg-[var(--md-surface)] border border-[var(--md-border)] shadow-2xl rounded-[var(--radius-card)] overflow-hidden animate-scale-in text-[var(--md-ink)]`}
      >
        <div
          className={`flex items-start justify-between gap-3 px-4 py-3.5 shrink-0 ${
            isColoredHeader
              ? 'text-white'
              : 'border-b border-[var(--md-border)]'
          }`}
          style={isColoredHeader ? { background: headerBg } : undefined}
        >
          <div className="min-w-0 space-y-1 flex-1">
            {headerBadge && <div>{headerBadge}</div>}
            <div className="flex items-center gap-2 min-w-0">
              {headerIcon && <span className="shrink-0">{headerIcon}</span>}
              <h3 id={titleId} className="text-sm font-black leading-snug">
                {title}
              </h3>
            </div>
            {subtitle && (
              <p
                id={descId}
                className={`text-xs leading-relaxed ${
                  isColoredHeader ? 'text-white/90' : 'text-[var(--md-ink-secondary)]'
                }`}
              >
                {subtitle}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => requestClose('close_button')}
            aria-label={closeLabel}
            data-testid={closeButtonTestId}
            className={`min-w-[var(--md-touch-min)] min-h-[var(--md-touch-min)] w-12 h-12 rounded-[var(--radius-btn)] flex items-center justify-center shrink-0 transition-colors active:scale-95 ${
              isColoredHeader
                ? 'bg-white/15 hover:bg-white/25 text-white'
                : 'bg-[var(--md-surface-subtle)] hover:bg-[var(--md-surface-hover)] border border-[var(--md-border)] text-[var(--md-ink)]'
            }`}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {blockedDismissReason && guardUnsavedDraft && (
          <div
            role="alert"
            aria-live="assertive"
            data-testid="unsaved_draft_discard_guard"
            className="px-4 py-3 bg-[var(--md-critical-bg)] border-b border-[var(--md-critical-border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 shrink-0"
          >
            <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--md-critical)]">
              <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
              <span>اطلاعات ذخیره‌نشده بیمار وجود دارد. آیا مایل به بستن بدون ذخیره هستید؟</span>
            </div>
            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
              <button
                type="button"
                data-testid="unsaved_draft_keep_editing_btn"
                onClick={clearBlockedDismiss}
                className="flex-1 sm:flex-none min-h-[var(--md-touch-min)] px-3 rounded-[var(--radius-btn)] bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-ink)] text-xs font-extrabold"
              >
                ادامه ویرایش
              </button>
              <button
                type="button"
                data-testid="unsaved_draft_confirm_discard_btn"
                onClick={() => requestClose('explicit_action', { force: true })}
                className="flex-1 sm:flex-none min-h-[var(--md-touch-min)] px-3 rounded-[var(--radius-btn)] bg-[var(--md-critical)] text-[var(--md-on-critical,#FFFFFF)] text-xs font-extrabold"
              >
                بستن بدون ذخیره
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 desktop-scroll">{children}</div>
      </div>
    </div>,
    document.body
  );
}
