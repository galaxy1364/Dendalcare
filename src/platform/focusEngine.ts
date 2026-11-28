import { useCallback, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';
import { overlayStack, queryOverlayFocusableElements } from './overlayStack';

export function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  return queryOverlayFocusableElements(container);
}

export interface FocusTrapOptions {
  onEscape?: () => void;
  initialFocusRef?: RefObject<HTMLElement | null>;
  restoreFocus?: boolean;
  /** Layer ID returned by useOverlayLayer; delegates 100% to the Single Overlay Controller */
  layerId?: string;
}

/**
 * P0 Unified Focus Engine Adapter (WCAG 2.2 AA 2.1.2 / 2.4.3 / 2.4.7)
 * - When `layerId` is provided, binds the containerRef & initialFocusRef directly to the
 *   Single Overlay Controller (`overlayStack`) with ZERO duplicate global keydown listeners.
 * - Provides a standalone fallback only for legacy callers without an overlay layerId.
 */
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  options: FocusTrapOptions = {}
): void {
  const { onEscape, initialFocusRef, restoreFocus = true, layerId } = options;

  useEffect(() => {
    if (!active || typeof document === 'undefined') return;

    // Primary path: delegate 100% to Single Overlay Controller (zero duplicate keydown handlers)
    if (layerId) {
      overlayStack.update(layerId, {
        getContainer: () => containerRef.current,
        getInitialFocus: () => initialFocusRef?.current ?? null,
        restoreFocus,
      });
      overlayStack.refreshDomIsolation(layerId);
      return;
    }

    // Legacy standalone fallback when no layerId was passed
    const fallbackId = `standalone_focus_trap_${Math.random().toString(36).slice(2, 9)}`;
    return overlayStack.register({
      id: fallbackId,
      kind: 'modal',
      onClose: () => onEscape?.(),
      closeOnEscape: Boolean(onEscape),
      closeOnBackdrop: false,
      closeOnSystemBack: Boolean(onEscape),
      lockBodyScroll: false,
      blockEdgeBack: true,
      clinicalCritical: false,
      guardUnsavedDraft: false,
      restoreFocus,
      getContainer: () => containerRef.current,
      getInitialFocus: () => initialFocusRef?.current ?? null,
    });
  }, [active, containerRef, initialFocusRef, onEscape, restoreFocus, layerId]);
}

/**
 * Computes the next roving index for RTL-aware horizontal toolbars & segmented tablists.
 */
export function resolveRovingNextIndex(
  key: string,
  currentIdx: number,
  length: number,
  isRtl: boolean
): number | null {
  if (length <= 1) return null;
  if (key === 'ArrowRight') {
    return isRtl ? (currentIdx - 1 + length) % length : (currentIdx + 1) % length;
  }
  if (key === 'ArrowLeft') {
    return isRtl ? (currentIdx + 1) % length : (currentIdx - 1 + length) % length;
  }
  if (key === 'Home') return 0;
  if (key === 'End') return length - 1;
  return null;
}

/**
 * RTL-aware keyboard roving focus for horizontal toolbars and segmented tablists.
 */
export function handleRovingToolbarKeyDown(
  e: ReactKeyboardEvent<HTMLElement>,
  itemSelector = 'button:not([disabled]), [role="tab"]:not([disabled])'
): number | null {
  const container = e.currentTarget;
  const items = Array.from(container.querySelectorAll<HTMLElement>(itemSelector));
  if (items.length <= 1) return null;

  const isRtl =
    container.dir === 'rtl' ||
    (typeof document !== 'undefined' && document.documentElement.dir === 'rtl');

  const currentIdx = items.indexOf(document.activeElement as HTMLElement);
  if (currentIdx === -1) return null;

  const nextIdx = resolveRovingNextIndex(e.key, currentIdx, items.length, isRtl);
  if (nextIdx === null) return null;

  e.preventDefault();
  items[nextIdx]?.focus();
  return nextIdx;
}

/**
 * Genuine WAI-ARIA Roving Tabindex hook (0 on active item, -1 on siblings).
 */
export function useRovingTabIndex(itemCount: number, initialIndex = 0) {
  const [activeIndex, setActiveIndex] = useState(() =>
    itemCount > 0 ? Math.min(Math.max(0, initialIndex), itemCount - 1) : 0
  );

  const safeActiveIndex = itemCount > 0 ? Math.min(activeIndex, itemCount - 1) : 0;

  const onContainerKeyDown = useCallback(
    (
      e: ReactKeyboardEvent<HTMLElement>,
      itemSelector = 'button:not([disabled]), [role="tab"]:not([disabled])'
    ) => {
      const next = handleRovingToolbarKeyDown(e, itemSelector);
      if (next !== null) {
        setActiveIndex(next);
      }
    },
    []
  );

  const getTabIndex = useCallback(
    (index: number): 0 | -1 => (index === safeActiveIndex ? 0 : -1),
    [safeActiveIndex]
  );

  return {
    activeIndex: safeActiveIndex,
    setActiveIndex,
    getTabIndex,
    onContainerKeyDown,
  };
}
