import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { HapticEngine } from '@/lib/hapticsAudio';
import { useFocusTrap } from '@/platform/focusEngine';
import { useOverlayLayer } from '@/platform/overlayStack';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  destructive?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

interface ContextMenuTriggerProps {
  items: ContextMenuItem[];
  title?: string;
  testId?: string;
  className?: string;
  children: ReactNode;
}

/**
 * Pure W3C WAI-ARIA APG Menu keyboard index resolver (`ArrowDown`, `ArrowUp`, `Home`, `End`).
 */
export function resolveContextMenuNextIndex(
  key: string,
  currentIndex: number,
  itemCount: number
): number | null {
  if (itemCount <= 0) return null;
  if (key === 'ArrowDown') {
    return currentIndex < 0 ? 0 : (currentIndex + 1) % itemCount;
  }
  if (key === 'ArrowUp') {
    return currentIndex < 0 ? itemCount - 1 : (currentIndex - 1 + itemCount) % itemCount;
  }
  if (key === 'Home') return 0;
  if (key === 'End') return itemCount - 1;
  return null;
}

/**
 * Pure W3C WAI-ARIA APG Menu character typeahead search (supports Persian & Latin item labels).
 */
export function resolveContextMenuTypeaheadIndex(
  labels: readonly string[],
  char: string,
  currentIndex: number
): number | null {
  if (labels.length === 0 || char.length !== 1 || /\s/.test(char)) return null;
  const target = char.toLocaleLowerCase();
  const start = currentIndex >= 0 ? (currentIndex + 1) % labels.length : 0;
  for (let offset = 0; offset < labels.length; offset += 1) {
    const idx = (start + offset) % labels.length;
    const label = labels[idx]?.trim().toLocaleLowerCase() ?? '';
    if (label.startsWith(target)) return idx;
  }
  return null;
}

/**
 * GE-0028 Full W3C WAI-ARIA APG Keyboard-Accessible Context Menu
 * - Triggers via Desktop Right-Click, Touch Long-Press (450ms), `ContextMenu` key, or `Shift+F10`
 * - Strict W3C APG Menu semantics: `role="menu"`, `aria-orientation="vertical"`, roving `tabIndex`
 * - Full keyboard navigation: `ArrowDown`, `ArrowUp`, `Home`, `End`, character typeahead, `Enter`, `Space`, `Tab` trap & `Escape`
 * - Routed 100% through Single Overlay Controller (`useOverlayLayer` + `useFocusTrap`) with strict 48 CSS px touch targets
 */
export function ContextMenuTrigger({
  items,
  title,
  testId,
  className = '',
  children,
}: ContextMenuTriggerProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const holdTimer = useRef<number | null>(null);
  const startCoord = useRef<{ x: number; y: number } | null>(null);
  const longPressFired = useRef(false);
  const triggerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const firstMenuItemRef = useRef<HTMLButtonElement>(null);

  const closeMenuState = useCallback(() => setOpen(false), []);

  const { layerId, zIndex, requestClose, handleBackdropClick } = useOverlayLayer({
    open,
    kind: 'popover',
    onClose: closeMenuState,
    closeOnEscape: true,
    closeOnBackdrop: true,
    closeOnSystemBack: true,
    lockBodyScroll: false,
    blockEdgeBack: true,
    containerRef: menuRef,
    initialFocusRef: firstMenuItemRef,
  });

  useFocusTrap(menuRef, open, {
    onEscape: () => void requestClose('escape'),
    initialFocusRef: firstMenuItemRef,
    layerId,
  });

  const clearTimer = () => {
    if (holdTimer.current !== null) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  const openAt = (clientX: number, clientY: number) => {
    if (items.length === 0) return;
    HapticEngine.impact('medium');
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
    const safeX = Math.max(16, Math.min(vw - 246, clientX - 115));
    const safeY = Math.max(20, Math.min(vh - 220, clientY - 24));
    setPos({ x: safeX, y: safeY });
    setActiveIndex(0);
    setOpen(true);
  };

  const handleTriggerKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (items.length === 0) return;
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      e.stopPropagation();
      const rect = triggerRef.current?.getBoundingClientRect();
      const cx = rect ? rect.left + rect.width / 2 : 180;
      const cy = rect ? rect.top + rect.height / 2 : 180;
      openAt(cx, cy);
    }
  };

  const handleMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const container = menuRef.current;
    if (!container) return;
    const menuItems = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])')
    );
    if (menuItems.length === 0) return;

    const currentIdx = menuItems.indexOf(document.activeElement as HTMLButtonElement);
    const nextIdx = resolveContextMenuNextIndex(e.key, currentIdx, menuItems.length);
    if (nextIdx !== null) {
      e.preventDefault();
      setActiveIndex(nextIdx);
      menuItems[nextIdx]?.focus();
      return;
    }

    if ((e.key === 'Enter' || e.key === ' ') && currentIdx !== -1) {
      e.preventDefault();
      menuItems[currentIdx]?.click();
      return;
    }

    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
      const labels = menuItems.map((el) => el.textContent ?? '');
      const matchIdx = resolveContextMenuTypeaheadIndex(labels, e.key, currentIdx);
      if (matchIdx !== null) {
        e.preventDefault();
        setActiveIndex(matchIdx);
        menuItems[matchIdx]?.focus();
      }
    }
  };

  return (
    <>
      <div
        ref={triggerRef}
        data-testid={testId}
        data-context-menu-open={open ? 'true' : 'false'}
        className={className}
        onKeyDown={handleTriggerKeyDown}
        onContextMenu={(e) => {
          if (items.length === 0) return;
          e.preventDefault();
          e.stopPropagation();
          openAt(e.clientX, e.clientY);
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          longPressFired.current = false;
          startCoord.current = { x: e.clientX, y: e.clientY };
          clearTimer();
          holdTimer.current = window.setTimeout(() => {
            longPressFired.current = true;
            openAt(e.clientX, e.clientY);
          }, 450);
        }}
        onPointerMove={(e) => {
          if (!startCoord.current || holdTimer.current === null) return;
          const dist = Math.hypot(e.clientX - startCoord.current.x, e.clientY - startCoord.current.y);
          if (dist > 10) clearTimer();
        }}
        onPointerUp={() => clearTimer()}
        onPointerCancel={() => clearTimer()}
        onClickCapture={(e) => {
          if (longPressFired.current) {
            e.preventDefault();
            e.stopPropagation();
            longPressFired.current = false;
          }
        }}
      >
        {children}
      </div>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 bg-[var(--md-backdrop)] backdrop-blur-[2px] animate-fade-in"
            style={{ zIndex }}
            dir="rtl"
            data-overlay-layer-id={layerId}
            onClick={() => handleBackdropClick()}
          >
            <div
              ref={menuRef}
              role="menu"
              aria-orientation="vertical"
              aria-label={title || 'عملیات سریع'}
              data-testid={testId ? `${testId}_context_menu` : 'ios27_context_menu'}
              onKeyDown={handleMenuKeyDown}
              onClick={(e) => e.stopPropagation()}
              style={{ top: pos.y, left: pos.x }}
              className="fixed w-[230px] rounded-[var(--radius-card)] bg-[var(--md-surface)] border border-[var(--md-border)] shadow-2xl overflow-hidden animate-scale-in"
            >
              <div className="px-3 py-1.5 border-b border-[var(--md-border)] flex items-center justify-between bg-[var(--md-surface-subtle)]">
                <span className="text-xs font-black text-[var(--md-ink)] truncate">
                  {title || 'عملیات سریع'}
                </span>
                <button
                  type="button"
                  onClick={() => requestClose('close_button')}
                  aria-label="بستن منو"
                  className="min-w-[var(--md-touch-min)] min-h-[var(--md-touch-min)] w-12 h-12 rounded-full flex items-center justify-center text-[var(--md-ink-secondary)] hover:bg-[var(--md-surface-hover)] shrink-0"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              <div className="p-1.5 space-y-0.5">
                {items.map((item, idx) => (
                  <button
                    key={item.id}
                    ref={idx === 0 ? firstMenuItemRef : undefined}
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    aria-disabled={item.disabled || undefined}
                    tabIndex={idx === activeIndex ? 0 : -1}
                    onFocus={() => setActiveIndex(idx)}
                    onClick={() => {
                      if (item.disabled) return;
                      HapticEngine.selection();
                      requestClose('explicit_action');
                      item.onSelect();
                    }}
                    className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-[var(--radius-btn)] text-xs font-extrabold text-right transition-colors min-h-[var(--md-touch-min)] disabled:opacity-45 ${
                      item.destructive
                        ? 'text-[var(--md-critical)] hover:bg-[var(--md-critical-bg)]'
                        : 'text-[var(--md-ink)] hover:bg-[var(--md-surface-subtle)]'
                    }`}
                  >
                    {item.icon && <span className="shrink-0" aria-hidden="true">{item.icon}</span>}
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
