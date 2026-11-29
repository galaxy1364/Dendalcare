import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ArrowRight, ShieldCheck, Lock, AlertTriangle } from 'lucide-react';
import { HapticEngine, playTactileFeedback } from '@/lib/hapticsAudio';
import { useFocusTrap } from '@/platform/focusEngine';
import { useOverlayLayer } from '@/platform/overlayStack';
import { useUpdateSafePointGuard } from '@/services/updates';

type SheetProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  color?: string;
  /** Blocks accidental dismissal across ALL exit paths when an unsaved clinical form draft is active (default: true) */
  guardUnsavedDraft?: boolean;
  children: ReactNode;
};

export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  icon,
  color = 'var(--md-primary)',
  guardUnsavedDraft = true,
  children,
}: SheetProps) {
  const sheetGuardId = useId();
  const titleId = useId();
  const subtitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useUpdateSafePointGuard(
    `sheet_${sheetGuardId}`,
    open,
    `فرم باز: ${title || 'ثبت اطلاعات کلینیک'}`
  );

  const {
    layerId,
    zIndex,
    requestClose,
    handleBackdropClick,
    blockedDismissReason,
    clearBlockedDismiss,
  } = useOverlayLayer({
    open,
    kind: 'sheet',
    onClose,
    closeOnEscape: true,
    closeOnBackdrop: true,
    closeOnSystemBack: true,
    lockBodyScroll: true,
    blockEdgeBack: true,
    guardUnsavedDraft,
    containerRef: dialogRef,
  });

  useFocusTrap(dialogRef, open, { onEscape: () => void requestClose('escape'), layerId });

  const [swipeBackX, setSwipeBackX] = useState(0);
  const swipeRef = useRef<{ active: boolean; startX: number; startY: number }>({
    active: false,
    startX: 0,
    startY: 0,
  });

  useEffect(() => {
    if (!open) {
      setSwipeBackX(0);
    }
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 flex flex-col justify-end sm:justify-center bg-[var(--md-backdrop)] backdrop-blur-md animate-fade-in"
      style={{ zIndex }}
      dir="rtl"
      data-testid="fullscreen_modal_sheet"
      data-overlay-layer-id={layerId}
      onClick={() => {
        if (handleBackdropClick()) {
          playTactileFeedback('soft');
        }
      }}
    >
      {/* Full-Screen Push Route on Mobile (100dvh), Centered Sheet on iPad/Desktop */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitleId}
        data-testid="ios27_registration_sheet"
        className="ios27-sheet-surface relative w-full h-[100dvh] sm:h-[92dvh] max-w-2xl mx-auto flex flex-col bg-[var(--md-bg)] rounded-none sm:rounded-[var(--radius-card)] shadow-2xl overflow-hidden animate-scale-in border-0 sm:border sm:border-[var(--md-border)] safe-top safe-bottom"
        style={{
          boxShadow: '0 -12px 48px rgba(15, 23, 42, 0.24), 0 20px 60px rgba(15, 23, 42, 0.28)',
          transform: swipeBackX < 0 ? `translateX(${swipeBackX}px)` : undefined,
          transition: swipeRef.current.active ? 'none' : 'transform var(--md-motion-base) var(--ease-out)',
        }}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
          if (e.clientX >= vw - 48) {
            swipeRef.current = { active: true, startX: e.clientX, startY: e.clientY };
          }
        }}
        onPointerMove={(e) => {
          if (!swipeRef.current.active) return;
          const dx = e.clientX - swipeRef.current.startX;
          const dy = Math.abs(e.clientY - swipeRef.current.startY);
          if (dy > 48 && Math.abs(dx) < 20) {
            swipeRef.current.active = false;
            setSwipeBackX(0);
            return;
          }
          if (dx < 0) {
            setSwipeBackX(Math.max(-180, dx * 0.85));
          }
        }}
        onPointerUp={(e) => {
          if (!swipeRef.current.active) return;
          const dx = e.clientX - swipeRef.current.startX;
          swipeRef.current.active = false;
          setSwipeBackX(0);
          if (dx < -72) {
            if (requestClose('swipe')) {
              HapticEngine.selection();
            }
          }
        }}
        onPointerCancel={() => {
          swipeRef.current.active = false;
          setSwipeBackX(0);
        }}
      >
        {/* Decorative Top Grabber Indicator */}
        <div
          aria-hidden="true"
          className="pt-2 pb-1 flex flex-col items-center justify-center bg-[var(--md-surface)]/95 backdrop-blur-2xl shrink-0"
          data-testid="ios27_sheet_grabber_pill"
        >
          <div className="w-10 h-1.5 rounded-full bg-[var(--md-border)]" />
        </div>

        {/* Sticky Navigation Bar Header */}
        <header className="ios27-sheet-navbar sticky top-0 z-20 flex items-center justify-between gap-2 px-4 py-2.5 bg-[var(--md-surface)]/95 dark:bg-[#11202E] backdrop-blur-2xl border-b border-[var(--md-border)] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (requestClose('close_button')) {
                  playTactileFeedback('soft');
                }
              }}
              aria-label="بازگشت و بستن"
              className="min-w-[var(--md-touch-min)] min-h-[var(--md-touch-min)] w-12 h-12 rounded-full flex items-center justify-center bg-[var(--md-surface-subtle)] hover:bg-[var(--md-surface-hover)] text-[var(--md-ink)] border border-[var(--md-border)] transition-all haptic active:scale-90 shrink-0"
            >
              <ArrowRight size={18} aria-hidden="true" />
            </button>

            {icon && (
              <div
                aria-hidden="true"
                className="w-9 h-9 rounded-2xl flex items-center justify-center text-white shadow-sm shrink-0"
                style={{
                  background: color.startsWith('var(') ? color : `linear-gradient(135deg, ${color}, ${color}dd)`,
                }}
              >
                {icon}
              </div>
            )}

            <div className="min-w-0">
              <h2 id={titleId} className="text-[0.9375rem] font-black text-[var(--md-ink)] truncate leading-tight">
                {title}
              </h2>
              <p id={subtitleId} className="text-xs font-medium text-[var(--md-ink-secondary)] truncate mt-0.5">
                {subtitle || 'فرم ثبت تمام‌صفحه • مینادنتال'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (requestClose('close_button')) {
                playTactileFeedback('soft');
              }
            }}
            aria-label="بستن پنجره"
            data-testid="close_fullscreen_modal_btn"
            className="px-3.5 py-2 rounded-full flex items-center gap-1.5 bg-[var(--md-surface-subtle)] hover:bg-[var(--md-surface-hover)] text-[var(--md-ink)] font-extrabold text-xs border border-[var(--md-border)] transition-all haptic active:scale-92 shrink-0 min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)]"
          >
            <X size={16} aria-hidden="true" />
            <span>بستن</span>
          </button>
        </header>

        {/* GE-0027 Clinical-Safe Unsaved Draft Guard Banner */}
        {blockedDismissReason && guardUnsavedDraft && (
          <div
            role="alert"
            aria-live="assertive"
            data-testid="unsaved_draft_discard_guard"
            className="px-4 py-3 bg-[var(--md-critical-bg)] border-b border-[var(--md-critical-border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 shrink-0"
          >
            <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--md-critical)]">
              <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
              <span>پیش‌نویس ذخیره‌نشده بیمار در این فرم وجود دارد. برای حفظ اطلاعات ادامه دهید یا خروج را صراحتاً تأیید کنید.</span>
            </div>
            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
              <button
                type="button"
                data-testid="unsaved_draft_keep_editing_btn"
                onClick={clearBlockedDismiss}
                className="flex-1 sm:flex-none min-h-[var(--md-touch-min)] px-3.5 rounded-[var(--radius-btn)] bg-[var(--md-surface)] border border-[var(--md-border)] text-[var(--md-ink)] text-xs font-extrabold"
              >
                ادامه ویرایش
              </button>
              <button
                type="button"
                data-testid="unsaved_draft_confirm_discard_btn"
                onClick={() => {
                  playTactileFeedback('warning');
                  requestClose('explicit_action', { force: true });
                }}
                className="flex-1 sm:flex-none min-h-[var(--md-touch-min)] px-3.5 rounded-[var(--radius-btn)] bg-[var(--md-critical)] text-[var(--md-on-critical,#FFFFFF)] text-xs font-extrabold"
              >
                بستن بدون ذخیره
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Inset Grouped Content Area */}
        <div
          className="flex-1 overflow-y-auto p-3.5 sm:p-5 pb-24 safe-bottom desktop-scroll"
          style={{ paddingBottom: 'calc(6rem + var(--keyboard-inset-bottom, 0px))' }}
        >
          <div className="max-w-2xl mx-auto space-y-3">{children}</div>
        </div>
      </div>
    </div>,
    document.body
  );
}

type ConfirmDialogProps = {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  color?: string;
  /** Enables genuine 2-step confirmation (defaults to true for safety & zero-loss compliance) */
  twoStep?: boolean;
  /** Optional 4-digit PIN required on Step 2 */
  expectedPin?: string;
};

/**
 * GE-0027 Clinical-Safe Two-Step Confirmation Dialog:
 * - Routes ALL exits through Single Overlay Controller (`clinicalCritical: true`)
 * - Blocks accidental backdrop, Escape, swipe, System Back & route navigation
 * - Initial focus lands safely on explicit Cancel button
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'تایید',
  color = 'var(--md-critical)',
  twoStep = true,
  expectedPin,
}: ConfirmDialogProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);

  const titleId = useId();
  const descId = useId();
  const pinInputId = useId();
  const pinErrorId = useId();
  const confirmDialogRef = useRef<HTMLDivElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  const { layerId, zIndex, requestClose, handleBackdropClick } = useOverlayLayer({
    open,
    kind: 'alertdialog',
    onClose,
    closeOnEscape: false,
    closeOnBackdrop: false,
    closeOnSystemBack: false,
    lockBodyScroll: true,
    blockEdgeBack: true,
    clinicalCritical: true,
    containerRef: confirmDialogRef,
    initialFocusRef: cancelBtnRef,
  });

  useFocusTrap(confirmDialogRef, open, {
    layerId,
    initialFocusRef: cancelBtnRef,
  });

  useEffect(() => {
    if (open) {
      setStep(1);
      setPinInput('');
      setPinError(false);
    }
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const handlePrimaryClick = () => {
    if (twoStep && step === 1) {
      playTactileFeedback('warning');
      setStep(2);
      return;
    }
    if (expectedPin && pinInput.trim() !== expectedPin) {
      playTactileFeedback('warning');
      setPinError(true);
      return;
    }
    playTactileFeedback('success');
    onConfirm();
    requestClose('explicit_action', { force: true });
  };

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-4 sm:p-6"
      style={{ zIndex }}
      dir="rtl"
      onClick={() => {
        // Routed through single overlay controller; clinicalCritical=true strictly blocks accidental dismissal
        handleBackdropClick();
      }}
      data-testid="two_step_confirm_dialog"
      data-overlay-layer-id={layerId}
      data-clinical-critical="true"
    >
      <div className="absolute inset-0 sheet-overlay animate-fade-in" />
      <div
        ref={confirmDialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="relative glass-card p-6 w-full max-w-sm animate-bounce-in bg-[var(--md-surface)] shadow-2xl border border-[var(--md-border)] rounded-[var(--radius-card)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Two-Step Progress Pill */}
        {twoStep && (
          <div className="flex items-center justify-between mb-3">
            <span className="inline-flex items-center gap-1 text-xs font-black px-2.5 py-1 rounded-full bg-[var(--md-surface-subtle)] text-[var(--md-ink)]">
              {step === 1 ? (
                <ShieldCheck size={13} className="text-[var(--md-warning)]" aria-hidden="true" />
              ) : (
                <Lock size={13} className="text-[var(--md-critical)]" aria-hidden="true" />
              )}
              {step === 1 ? 'تایید دو مرحله‌ای (گام ۱ از ۲)' : 'تایید نهایی (گام ۲ از ۲)'}
            </span>
            <div className="flex items-center gap-1" aria-hidden="true">
              <span className="w-4 h-1.5 rounded-full" style={{ background: color }} />
              <span
                className="w-4 h-1.5 rounded-full transition-colors"
                style={{ background: step === 2 ? color : 'var(--md-border)' }}
              />
            </div>
          </div>
        )}

        <h3 id={titleId} className="text-base font-black text-[var(--md-ink)] mb-2">
          {title}
        </h3>
        <p id={descId} className="text-sm text-[var(--md-ink-secondary)] mb-4 leading-relaxed">
          {step === 1
            ? message
            : 'برای اطمینان کامل و حفظ یکپارچگی اطلاعات کلینیک، تایید نهایی را لمس کنید (نسخه پشتیبان خودکار در گاوصندوق ضدحذف ذخیره می‌شود).'}
        </p>

        {step === 2 && expectedPin && (
          <div className="mb-4">
            <label
              htmlFor={pinInputId}
              className="text-xs font-bold text-[var(--md-ink)] block mb-1.5"
            >
              رمز تایید مدیر کلینیک:
            </label>
            <input
              id={pinInputId}
              type="password"
              inputMode="numeric"
              value={pinInput}
              aria-invalid={pinError || undefined}
              aria-describedby={pinError ? pinErrorId : undefined}
              onChange={(e) => {
                setPinInput(e.target.value);
                setPinError(false);
              }}
              placeholder="رمز ۴ رقمی..."
              className="ios27-input w-full min-h-[var(--md-touch-min)] px-3.5 py-2.5 rounded-[var(--radius-btn)] bg-[var(--md-surface-subtle)] border border-[var(--md-border)] text-[var(--md-ink)] text-center font-mono font-black tracking-widest text-sm"
            />
            {pinError && (
              <p
                id={pinErrorId}
                role="alert"
                aria-live="assertive"
                className="text-xs font-bold text-[var(--md-critical)] mt-1.5 text-center"
              >
                رمز تایید اشتباه است.
              </p>
            )}
          </div>
        )}

        <div className="flex gap-3">
          <button
            ref={cancelBtnRef}
            type="button"
            data-testid="confirm_cancel_btn"
            onClick={() => {
              playTactileFeedback('soft');
              requestClose('close_button', { force: true });
            }}
            className="flex-1 min-h-[var(--md-touch-min)] py-2.5 px-3 rounded-[var(--radius-btn)] bg-[var(--md-surface-subtle)] text-[var(--md-ink)] font-bold text-sm hover:bg-[var(--md-surface-hover)] border border-[var(--md-border)] transition-all haptic active:scale-95"
          >
            انصراف
          </button>
          <button
            type="button"
            data-testid={step === 1 ? 'confirm_step_1_btn' : 'confirm_step_2_final_btn'}
            onClick={handlePrimaryClick}
            className="flex-1 min-h-[var(--md-touch-min)] py-2.5 px-3 rounded-[var(--radius-btn)] text-white font-extrabold text-sm hover:opacity-95 transition-all haptic active:scale-95"
            style={{
              background: step === 1 && twoStep ? 'var(--md-navy)' : color,
            }}
          >
            {twoStep && step === 1 ? 'ادامه به گام ۲' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
