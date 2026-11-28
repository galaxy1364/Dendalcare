import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { computeOverlayZIndex } from '@/design-system/tokens/zIndex';

export type OverlayKind =
  | 'modal'
  | 'sheet'
  | 'drawer'
  | 'alertdialog'
  | 'command_palette'
  | 'popover';

export type OverlayDismissReason =
  | 'escape'
  | 'backdrop'
  | 'close_button'
  | 'swipe'
  | 'system_back'
  | 'navigation'
  | 'explicit_action';

export interface OverlayLayerConfig {
  id: string;
  kind: OverlayKind;
  onClose: () => void;
  closeOnEscape: boolean;
  closeOnBackdrop: boolean;
  closeOnSystemBack: boolean;
  lockBodyScroll: boolean;
  blockEdgeBack: boolean;
  /** Clinical safety lock: prevents accidental backdrop/Escape/swipe/back/navigation dismissal on destructive or clinical-critical flows */
  clinicalCritical: boolean;
  /** Prevents data loss when an active unsaved clinical draft exists inside the overlay across ALL exit paths */
  guardUnsavedDraft: boolean;
  /** Optional explicit predicate for unsaved draft detection in addition to DOM [data-unsaved-draft="true"] */
  hasUnsavedDraft?: () => boolean;
  /** Called whenever the central engine blocks a dismiss attempt due to clinicalCritical or unsaved draft */
  onDismissBlocked?: (reason: OverlayDismissReason) => void;
  restoreFocus: boolean;
  getContainer?: () => HTMLElement | null;
  getInitialFocus?: () => HTMLElement | null;
}

interface InternalOverlayEntry extends OverlayLayerConfig {
  orderSeq: number;
  zIndex: number;
  invokerElement: HTMLElement | null;
  focusInitialized: boolean;
}

interface SavedInertState {
  hadInertAttr: boolean;
  prevAriaHidden: string | null;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function queryOverlayFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return nodes.filter((el) => {
    if (el.getAttribute('aria-hidden') === 'true') return false;
    if (el.hasAttribute('inert')) return false;
    if (typeof el.closest === 'function' && el.closest('[inert], [aria-hidden="true"]')) return false;
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const style = window.getComputedStyle(el);
      if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
    }
    return true;
  });
}

function setElementInert(el: HTMLElement, savedMap: Map<HTMLElement, SavedInertState>): void {
  if (!savedMap.has(el)) {
    savedMap.set(el, {
      hadInertAttr: el.hasAttribute('inert'),
      prevAriaHidden: el.getAttribute('aria-hidden'),
    });
  }
  el.setAttribute('inert', '');
  (el as HTMLElement & { inert?: boolean }).inert = true;
  el.setAttribute('aria-hidden', 'true');
}

function restoreElementInert(el: HTMLElement, savedMap: Map<HTMLElement, SavedInertState>): void {
  const prev = savedMap.get(el);
  if (!prev) return;
  if (!prev.hadInertAttr) {
    el.removeAttribute('inert');
    (el as HTMLElement & { inert?: boolean }).inert = false;
  }
  if (prev.prevAriaHidden === null) {
    el.removeAttribute('aria-hidden');
  } else {
    el.setAttribute('aria-hidden', prev.prevAriaHidden);
  }
  savedMap.delete(el);
}

/**
 * GE-0027 Single Authoritative Overlay Controller
 * Owns ONE centralized lifecycle for:
 *  - Deterministic LIFO stacking order across 3+ nested layers, callback/prop updates & React StrictMode
 *  - Deterministic tokenized Z-index allocation (from Z_INDEX_TOKENS SSOT)
 *  - Unified dismissal routing for ALL exit paths: Escape, Backdrop, Close Button, Swipe, System Back & Navigation
 *  - Focus race-condition elimination via monotonic `focusEpoch` + pending rAF cancellation
 *  - Real DOM `inert` + `aria-hidden` isolation on `#root` AND all lower nested overlays
 *  - Reference-counted body scroll lock
 *  - Zero-data-loss clinical safety guardrails for `clinicalCritical` dialogs & unsaved clinical drafts
 */
class OverlayStackManager {
  private stack: InternalOverlayEntry[] = [];
  private listeners = new Set<() => void>();
  private nextOrderSeq = 1;
  private focusEpoch = 0;
  private pendingFocusRafId: number | null = null;
  private pendingRestoreRafId: number | null = null;
  private savedBodyOverflow: string | null = null;
  private scrollLockCount = 0;
  private keydownAttached = false;
  private beforeUnloadAttached = false;
  private inertElements = new Map<HTMLElement, SavedInertState>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }

  private cancelPendingFocusWork(): void {
    if (typeof cancelAnimationFrame === 'function') {
      if (this.pendingFocusRafId !== null) {
        cancelAnimationFrame(this.pendingFocusRafId);
      }
      if (this.pendingRestoreRafId !== null) {
        cancelAnimationFrame(this.pendingRestoreRafId);
      }
    }
    this.pendingFocusRafId = null;
    this.pendingRestoreRafId = null;
  }

  private recomputeZIndices(): void {
    this.stack = this.stack
      .slice()
      .sort((a, b) => a.orderSeq - b.orderSeq)
      .map((entry, idx) => ({
        ...entry,
        zIndex: computeOverlayZIndex(idx),
      }));
  }

  private syncBodyScrollLock(): void {
    if (typeof document === 'undefined' || !document.body) return;
    const nextLockCount = this.stack.filter((entry) => entry.lockBodyScroll).length;
    if (nextLockCount > 0 && this.scrollLockCount === 0) {
      this.savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    } else if (nextLockCount === 0 && this.scrollLockCount > 0) {
      document.body.style.overflow = this.savedBodyOverflow ?? '';
      this.savedBodyOverflow = null;
    }
    this.scrollLockCount = nextLockCount;
  }

  private syncInertIsolation(): void {
    if (typeof document === 'undefined' || !document.body) return;

    const top = this.getTop();
    const desiredInert = new Set<HTMLElement>();

    if (top) {
      const topContainer = top.getContainer?.() ?? null;

      // 1. Isolate app root & any non-topmost direct body children
      const rootEl = document.getElementById('root');
      if (rootEl && (!topContainer || !rootEl.contains(topContainer))) {
        desiredInert.add(rootEl);
      }

      const bodyChildren = Array.from(document.body.children) as HTMLElement[];
      for (const child of bodyChildren) {
        if (child.tagName === 'SCRIPT' || child.tagName === 'STYLE') continue;
        if (topContainer && (child === topContainer || child.contains(topContainer))) continue;
        desiredInert.add(child);
      }

      // 2. Explicitly isolate every lower overlay container in multi-layer nested modal stacks
      for (const entry of this.stack) {
        if (entry.id === top.id) continue;
        const lowerEl = entry.getContainer?.() ?? null;
        if (lowerEl && lowerEl !== topContainer && !lowerEl.contains(topContainer)) {
          desiredInert.add(lowerEl);
        }
      }

      // Ensure topmost container itself is never inert
      if (topContainer) {
        desiredInert.delete(topContainer);
        if (this.inertElements.has(topContainer)) {
          restoreElementInert(topContainer, this.inertElements);
        }
      }
    }

    // Restore elements that no longer need to be inert
    for (const el of Array.from(this.inertElements.keys())) {
      if (!desiredInert.has(el)) {
        restoreElementInert(el, this.inertElements);
      }
    }

    // Apply inert + aria-hidden to desired background/parent layers
    for (const el of desiredInert) {
      setElementInert(el, this.inertElements);
    }
  }

  private focusTopLayerIfNeeded(entry: InternalOverlayEntry): void {
    if (typeof document === 'undefined') return;
    const expectedEpoch = this.focusEpoch;
    const targetId = entry.id;

    const attemptFocus = () => {
      this.pendingFocusRafId = null;
      // Race-condition guard: abort immediately if a newer open/close/StrictMode cycle superseded this frame
      if (expectedEpoch !== this.focusEpoch || !this.isTop(targetId)) return;
      const liveEntry = this.getTop();
      if (!liveEntry || liveEntry.id !== targetId) return;

      const container = liveEntry.getContainer?.() ?? null;
      if (!container) return;

      const explicit = liveEntry.getInitialFocus?.() ?? null;
      if (
        explicit &&
        typeof explicit.focus === 'function' &&
        !explicit.hasAttribute('inert') &&
        !(typeof explicit.closest === 'function' && explicit.closest('[inert]'))
      ) {
        explicit.focus({ preventScroll: true });
        liveEntry.focusInitialized = true;
        return;
      }

      const active = document.activeElement as HTMLElement | null;
      if (active && container.contains(active) && active !== document.body) {
        liveEntry.focusInitialized = true;
        return;
      }

      const focusables = queryOverlayFocusableElements(container);
      if (focusables.length > 0) {
        focusables[0].focus({ preventScroll: true });
        liveEntry.focusInitialized = true;
      } else if (typeof container.focus === 'function') {
        if (!container.hasAttribute('tabindex')) {
          container.setAttribute('tabindex', '-1');
        }
        container.focus({ preventScroll: true });
        liveEntry.focusInitialized = true;
      }
    };

    if (typeof requestAnimationFrame === 'function') {
      if (this.pendingFocusRafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.pendingFocusRafId);
      }
      this.pendingFocusRafId = requestAnimationFrame(attemptFocus);
    } else {
      attemptFocus();
    }
  }

  private restoreFocusTo(invoker: HTMLElement | null, expectedTopIdAfterClose: string | null): void {
    if (!invoker || typeof document === 'undefined') return;
    const expectedEpoch = this.focusEpoch;

    const performRestore = () => {
      this.pendingRestoreRafId = null;
      // Race-condition guard: NEVER steal focus if another overlay opened/closed before this frame executed
      if (expectedEpoch !== this.focusEpoch) return;
      const currentTopId = this.getTop()?.id ?? null;
      if (currentTopId !== expectedTopIdAfterClose) return;

      if (
        document.contains(invoker) &&
        typeof invoker.focus === 'function' &&
        !invoker.hasAttribute('inert') &&
        !(typeof invoker.closest === 'function' && invoker.closest('[inert]'))
      ) {
        invoker.focus({ preventScroll: true });
      }
    };

    if (typeof requestAnimationFrame === 'function') {
      if (this.pendingRestoreRafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.pendingRestoreRafId);
      }
      this.pendingRestoreRafId = requestAnimationFrame(performRestore);
    } else {
      performRestore();
    }
  }

  private handleGlobalKeyDown = (e: KeyboardEvent): void => {
    const top = this.getTop();
    if (!top) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      if (typeof e.stopImmediatePropagation === 'function') {
        e.stopImmediatePropagation();
      } else {
        e.stopPropagation();
      }
      this.dismissTopOnEscape();
      return;
    }

    if (e.key === 'Tab') {
      const container = top.getContainer?.() ?? null;
      if (!container) return;

      const focusables = queryOverlayFocusableElements(container);
      if (focusables.length === 0) {
        e.preventDefault();
        if (typeof container.focus === 'function') {
          if (!container.hasAttribute('tabindex')) {
            container.setAttribute('tabindex', '-1');
          }
          container.focus({ preventScroll: true });
        }
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!current || current === first || !container.contains(current)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (!current || current === last || !container.contains(current)) {
          e.preventDefault();
          first.focus();
        }
      }
    }
  };

  private handleBeforeUnload = (e: BeforeUnloadEvent): void => {
    if (!this.hasAnyUnsavedDraft()) return;
    e.preventDefault();
    e.returnValue = '';
  };

  private syncGlobalKeyListener(): void {
    if (typeof window === 'undefined') return;
    if (this.stack.length > 0 && !this.keydownAttached) {
      window.addEventListener('keydown', this.handleGlobalKeyDown, true);
      this.keydownAttached = true;
    } else if (this.stack.length === 0 && this.keydownAttached) {
      window.removeEventListener('keydown', this.handleGlobalKeyDown, true);
      this.keydownAttached = false;
    }

    const needsUnloadGuard = this.stack.some((entry) => entry.guardUnsavedDraft);
    if (needsUnloadGuard && !this.beforeUnloadAttached) {
      window.addEventListener('beforeunload', this.handleBeforeUnload);
      this.beforeUnloadAttached = true;
    } else if (!needsUnloadGuard && this.beforeUnloadAttached) {
      window.removeEventListener('beforeunload', this.handleBeforeUnload);
      this.beforeUnloadAttached = false;
    }
  }

  register(config: OverlayLayerConfig): () => void {
    this.focusEpoch += 1;
    this.cancelPendingFocusWork();

    const existingIdx = this.stack.findIndex((item) => item.id === config.id);
    if (existingIdx !== -1) {
      // Preserve deterministic orderSeq & invokerElement if re-registered in-place
      const prev = this.stack[existingIdx];
      this.stack[existingIdx] = {
        ...prev,
        ...config,
      };
    } else {
      const invokerElement =
        typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      const entry: InternalOverlayEntry = {
        ...config,
        orderSeq: this.nextOrderSeq++,
        zIndex: computeOverlayZIndex(this.stack.length),
        invokerElement,
        focusInitialized: false,
      };
      this.stack = [...this.stack, entry];
    }

    this.recomputeZIndices();
    this.syncBodyScrollLock();
    this.syncInertIsolation();
    this.syncGlobalKeyListener();

    const top = this.getTop();
    if (top && top.id === config.id) {
      this.focusTopLayerIfNeeded(top);
    }

    this.emit();

    return () => {
      this.unregister(config.id);
    };
  }

  /**
   * Updates props/callbacks in-place WITHOUT altering LIFO orderSeq or focusEpoch.
   * Guarantees callback/prop re-renders never reorder nested modals.
   */
  update(id: string, patch: Partial<Omit<OverlayLayerConfig, 'id'>>): void {
    const idx = this.stack.findIndex((item) => item.id === id);
    if (idx === -1) return;
    const prev = this.stack[idx];
    this.stack = this.stack.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    this.syncBodyScrollLock();
    this.syncInertIsolation();

    const updated = this.stack[idx];
    if (updated && this.isTop(id) && !prev.getContainer && updated.getContainer) {
      this.focusTopLayerIfNeeded(updated);
    }
    this.emit();
  }

  /** Re-syncs DOM inert isolation after portal mount/ref assignment */
  refreshDomIsolation(id?: string): void {
    this.syncInertIsolation();
    if (id && this.isTop(id)) {
      const top = this.getTop();
      if (top && !top.focusInitialized) {
        this.focusTopLayerIfNeeded(top);
      }
    }
  }

  unregister(id: string): void {
    const idx = this.stack.findIndex((item) => item.id === id);
    if (idx === -1) return;

    this.focusEpoch += 1;
    this.cancelPendingFocusWork();

    const removed = this.stack[idx];
    const wasTop = idx === this.stack.length - 1;
    this.stack = this.stack.filter((item) => item.id !== id);

    this.recomputeZIndices();
    this.syncBodyScrollLock();
    this.syncInertIsolation();
    this.syncGlobalKeyListener();

    if (wasTop && removed.restoreFocus) {
      const nextTop = this.getTop();
      const nextTopContainer = nextTop?.getContainer?.() ?? null;
      const invoker = removed.invokerElement;
      const invokerUsable =
        invoker !== null &&
        typeof document !== 'undefined' &&
        document.contains(invoker) &&
        !invoker.hasAttribute('inert') &&
        !(typeof invoker.closest === 'function' && invoker.closest('[inert]')) &&
        (!nextTopContainer || nextTopContainer.contains(invoker));

      if (invokerUsable) {
        this.restoreFocusTo(invoker, nextTop?.id ?? null);
      } else if (nextTop) {
        nextTop.focusInitialized = false;
        this.focusTopLayerIfNeeded(nextTop);
      }
    }
    this.emit();
  }

  getTop(): InternalOverlayEntry | null {
    return this.stack.length > 0 ? this.stack[this.stack.length - 1] : null;
  }

  isTop(id: string): boolean {
    const top = this.getTop();
    return top !== null && top.id === id;
  }

  getZIndex(id: string): number {
    const found = this.stack.find((item) => item.id === id);
    return found ? found.zIndex : computeOverlayZIndex(this.stack.length);
  }

  getFocusEpoch(): number {
    return this.focusEpoch;
  }

  getSnapshot(): readonly InternalOverlayEntry[] {
    return this.stack;
  }

  getCount(): number {
    return this.stack.length;
  }

  hasEdgeBackBlockingOverlay(): boolean {
    return this.stack.some((entry) => entry.blockEdgeBack);
  }

  hasUnsavedDraftInLayer(entry: InternalOverlayEntry): boolean {
    if (entry.hasUnsavedDraft?.()) return true;
    const container = entry.getContainer?.() ?? null;
    if (!container) return false;
    if (container.getAttribute('data-unsaved-draft') === 'true') return true;
    return Boolean(container.querySelector('[data-unsaved-draft="true"]'));
  }

  hasAnyUnsavedDraft(): boolean {
    return this.stack.some(
      (entry) => entry.guardUnsavedDraft && this.hasUnsavedDraftInLayer(entry)
    );
  }

  private canEntryDismiss(
    entry: InternalOverlayEntry,
    reason: OverlayDismissReason,
    force: boolean
  ): boolean {
    if (force) return true;

    // 1. Clinical-critical lock: ONLY explicit close_button or explicit_action can dismiss
    if (entry.clinicalCritical) {
      if (reason !== 'close_button' && reason !== 'explicit_action') {
        return false;
      }
    }

    // 2. Unsaved clinical draft protection across ALL exit paths (escape, backdrop, close_button, swipe, system_back, navigation)
    if (entry.guardUnsavedDraft && this.hasUnsavedDraftInLayer(entry)) {
      return false;
    }

    // 3. Per-trigger configuration flags
    if (reason === 'escape' && !entry.closeOnEscape) return false;
    if (reason === 'backdrop' && !entry.closeOnBackdrop) return false;
    if (reason === 'system_back' && !entry.closeOnSystemBack) return false;

    return true;
  }

  /**
   * SINGLE AUTHORITATIVE DISMISS ENGINE
   * Routes Escape, Backdrop, Close Button, Swipe, System Back, Navigation & Explicit Action
   * through ONE clinical-safe, LIFO-enforced decision point.
   */
  requestDismiss(
    id: string,
    reason: OverlayDismissReason,
    options?: { force?: boolean }
  ): boolean {
    const force = Boolean(options?.force);
    const entry = this.stack.find((item) => item.id === id);
    if (!entry) return false;

    // Enforce LIFO strictly for non-forced user dismissals
    if (!force && reason !== 'navigation' && !this.isTop(id)) {
      return false;
    }

    if (!this.canEntryDismiss(entry, reason, force)) {
      entry.onDismissBlocked?.(reason);
      return false;
    }

    entry.onClose();
    return true;
  }

  requestDismissTop(reason: OverlayDismissReason, options?: { force?: boolean }): boolean {
    const top = this.getTop();
    if (!top) return false;
    return this.requestDismiss(top.id, reason, options);
  }

  /**
   * Centralized clinical-safe backdrop click handler.
   */
  requestBackdropDismiss(id: string): boolean {
    return this.requestDismiss(id, 'backdrop');
  }

  /**
   * Dismisses ONLY the topmost Escape-dismissible overlay in LIFO order.
   * Returns true whenever an active overlay consumed Escape (even if blocked by clinical safety).
   */
  dismissTopOnEscape(): boolean {
    const top = this.getTop();
    if (!top) return false;
    this.requestDismiss(top.id, 'escape');
    return true;
  }

  /**
   * Centralized System Back (popstate / Android Back / RTL Edge Swipe) handler.
   * Returns true whenever an active overlay intercepted System Back so the background route never navigates.
   */
  dismissTopOnSystemBack(): boolean {
    const top = this.getTop();
    if (!top) return false;
    this.requestDismiss(top.id, 'system_back');
    return true;
  }

  /**
   * Centralized Navigation Gate:
   * Evaluates ALL open overlays atomically before allowing route transitions (`navigate`, `resetToHome`).
   * If ANY overlay is `clinicalCritical` or has an active unsaved clinical draft, blocks navigation
   * with ZERO partial dismissal and notifies the blocking overlay via `onDismissBlocked('navigation')`.
   */
  requestDismissForNavigation(): boolean {
    if (this.stack.length === 0) return true;

    const topDown = this.stack.slice().reverse();
    for (const entry of topDown) {
      if (!this.canEntryDismiss(entry, 'navigation', false)) {
        entry.onDismissBlocked?.('navigation');
        return false;
      }
    }

    for (const entry of topDown) {
      entry.onClose();
    }
    return true;
  }

  /**
   * GE-0028 Security Session Reset:
   * Force-closes all active overlays on logout / account switch / branch switch so no
   * patient sheet or clinical modal remains visible across security boundaries.
   */
  forceDismissAllForSessionReset(): number {
    const topDown = this.stack.slice().reverse();
    let dismissed = 0;
    for (const entry of topDown) {
      try {
        entry.onClose();
      } catch {
        // continue purging remaining overlays
      }
      dismissed += 1;
    }
    this.focusEpoch += 1;
    this.cancelPendingFocusWork();
    this.stack = [];
    this.syncBodyScrollLock();
    this.syncInertIsolation();
    this.syncGlobalKeyListener();
    this.emit();
    return dismissed;
  }

  /** Deterministic cleanup for isolated unit/behavioral test runs */
  resetForTests(): void {
    this.focusEpoch += 1;
    this.cancelPendingFocusWork();
    this.stack = [];
    this.nextOrderSeq = 1;
    this.syncBodyScrollLock();
    this.syncInertIsolation();
    this.syncGlobalKeyListener();
    this.emit();
  }
}

export const overlayStack = new OverlayStackManager();

export function hasActiveModalOverlay(): boolean {
  return overlayStack.hasEdgeBackBlockingOverlay();
}

export function dismissTopOverlayOnEscape(): boolean {
  return overlayStack.dismissTopOnEscape();
}

export function dismissTopOverlayOnSystemBack(): boolean {
  return overlayStack.dismissTopOnSystemBack();
}

export function requestOverlayDismissForNavigation(): boolean {
  return overlayStack.requestDismissForNavigation();
}

export function useOverlayStackCount(): number {
  return useSyncExternalStore(
    overlayStack.subscribe,
    () => overlayStack.getCount(),
    () => 0
  );
}

export interface UseOverlayLayerOptions {
  open: boolean;
  kind?: OverlayKind;
  onClose: () => void;
  closeOnEscape?: boolean;
  closeOnBackdrop?: boolean;
  closeOnSystemBack?: boolean;
  lockBodyScroll?: boolean;
  blockEdgeBack?: boolean;
  clinicalCritical?: boolean;
  guardUnsavedDraft?: boolean;
  hasUnsavedDraft?: () => boolean;
  onDismissBlocked?: (reason: OverlayDismissReason) => void;
  restoreFocus?: boolean;
  containerRef?: RefObject<HTMLElement | null>;
  initialFocusRef?: RefObject<HTMLElement | null>;
  id?: string;
}

export interface OverlayLayerBinding {
  layerId: string;
  zIndex: number;
  isTop: boolean;
  /** Unified central close entrypoint for Close buttons, Back buttons, Swipes, and Explicit Discards */
  requestClose: (reason?: OverlayDismissReason, options?: { force?: boolean }) => boolean;
  handleBackdropClick: () => boolean;
  blockedDismissReason: OverlayDismissReason | null;
  clearBlockedDismiss: () => void;
}

/**
 * Deterministic React binding to the Single Overlay Controller.
 * - Registers strictly on `[open, layerId]` so callback/prop updates NEVER break LIFO order.
 * - Updates props in-place via `overlayStack.update`.
 * - Routes ALL exit triggers (Escape, Backdrop, Close Button, Swipe, System Back, Navigation) through ONE engine.
 */
export function useOverlayLayer({
  open,
  kind = 'modal',
  onClose,
  closeOnEscape = true,
  closeOnBackdrop = true,
  closeOnSystemBack = true,
  lockBodyScroll = true,
  blockEdgeBack = true,
  clinicalCritical = false,
  guardUnsavedDraft = false,
  hasUnsavedDraft,
  onDismissBlocked,
  restoreFocus = true,
  containerRef,
  initialFocusRef,
  id,
}: UseOverlayLayerOptions): OverlayLayerBinding {
  const autoId = useId();
  const layerId = id ?? `overlay_${kind}_${autoId}`;
  const [blockedDismissReason, setBlockedDismissReason] = useState<OverlayDismissReason | null>(null);

  const latestRef = useRef({
    kind,
    onClose,
    closeOnEscape,
    closeOnBackdrop,
    closeOnSystemBack,
    lockBodyScroll,
    blockEdgeBack,
    clinicalCritical,
    guardUnsavedDraft,
    hasUnsavedDraft,
    onDismissBlocked,
    restoreFocus,
    containerRef,
    initialFocusRef,
  });

  latestRef.current = {
    kind,
    onClose,
    closeOnEscape,
    closeOnBackdrop,
    closeOnSystemBack,
    lockBodyScroll,
    blockEdgeBack,
    clinicalCritical,
    guardUnsavedDraft,
    hasUnsavedDraft,
    onDismissBlocked,
    restoreFocus,
    containerRef,
    initialFocusRef,
  };

  useEffect(() => {
    if (!open) {
      setBlockedDismissReason(null);
    }
  }, [open]);

  // Register ONLY on open/close lifecycle — NEVER re-registers when callbacks or props change
  useEffect(() => {
    if (!open) return;
    const cfg = latestRef.current;
    const unregister = overlayStack.register({
      id: layerId,
      kind: cfg.kind,
      onClose: () => {
        setBlockedDismissReason(null);
        latestRef.current.onClose();
      },
      closeOnEscape: cfg.closeOnEscape,
      closeOnBackdrop: cfg.closeOnBackdrop,
      closeOnSystemBack: cfg.closeOnSystemBack,
      lockBodyScroll: cfg.lockBodyScroll,
      blockEdgeBack: cfg.blockEdgeBack,
      clinicalCritical: cfg.clinicalCritical,
      guardUnsavedDraft: cfg.guardUnsavedDraft,
      hasUnsavedDraft: () => latestRef.current.hasUnsavedDraft?.() ?? false,
      onDismissBlocked: (reason) => {
        setBlockedDismissReason(reason);
        latestRef.current.onDismissBlocked?.(reason);
      },
      restoreFocus: cfg.restoreFocus,
      getContainer: () => latestRef.current.containerRef?.current ?? null,
      getInitialFocus: () => latestRef.current.initialFocusRef?.current ?? null,
    });
    return unregister;
  }, [open, layerId]);

  // Update mutable properties in-place without disturbing LIFO order
  useEffect(() => {
    if (!open) return;
    overlayStack.update(layerId, {
      kind,
      closeOnEscape,
      closeOnBackdrop,
      closeOnSystemBack,
      lockBodyScroll,
      blockEdgeBack,
      clinicalCritical,
      guardUnsavedDraft,
      hasUnsavedDraft: () => latestRef.current.hasUnsavedDraft?.() ?? false,
      onDismissBlocked: (reason) => {
        setBlockedDismissReason(reason);
        latestRef.current.onDismissBlocked?.(reason);
      },
      restoreFocus,
      getContainer: () => latestRef.current.containerRef?.current ?? null,
      getInitialFocus: () => latestRef.current.initialFocusRef?.current ?? null,
    });
    overlayStack.refreshDomIsolation(layerId);
  }, [
    open,
    layerId,
    kind,
    closeOnEscape,
    closeOnBackdrop,
    closeOnSystemBack,
    lockBodyScroll,
    blockEdgeBack,
    clinicalCritical,
    guardUnsavedDraft,
    restoreFocus,
  ]);

  const zIndex = useSyncExternalStore(
    overlayStack.subscribe,
    () => overlayStack.getZIndex(layerId),
    () => computeOverlayZIndex(0)
  );

  const isTop = useSyncExternalStore(
    overlayStack.subscribe,
    () => overlayStack.isTop(layerId),
    () => false
  );

  const requestClose = useCallback(
    (reason: OverlayDismissReason = 'close_button', options?: { force?: boolean }) =>
      overlayStack.requestDismiss(layerId, reason, options),
    [layerId]
  );

  const handleBackdropClick = useCallback(
    () => overlayStack.requestDismiss(layerId, 'backdrop'),
    [layerId]
  );

  const clearBlockedDismiss = useCallback(() => setBlockedDismissReason(null), []);

  return {
    layerId,
    zIndex,
    isTop,
    requestClose,
    handleBackdropClick,
    blockedDismissReason,
    clearBlockedDismiss,
  };
}
