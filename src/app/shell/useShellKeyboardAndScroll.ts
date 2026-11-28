import { useEffect, type RefObject } from 'react';
import type { AppRouteId } from '@/lib/navigationStack';
import { hasActiveModalOverlay } from '@/platform/overlayStack';

interface UseShellKeyboardAndScrollParams {
  activeRoute: AppRouteId;
  mainRef: RefObject<HTMLDivElement | null>;
  getSavedScroll: (route: AppRouteId) => number;
  navigate: (route: AppRouteId) => void;
  openQBankMenu: (focusSearch?: boolean) => void;
  closeQBankMenu: () => void;
  setNotifOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setProjectFolderOpen: (open: boolean) => void;
  setUserModalOpen: (open: boolean) => void;
  setCallerIdOpen: (open: boolean) => void;
  clearSmartWorkflowPopup: () => void;
}

/**
 * GE-0026 Modular Shell Keyboard & Scroll Controller:
 * - Per-route scroll restoration
 * - Global shortcuts (Ctrl/Cmd+K Command Center, Alt+H Dashboard, F1-F9 excluding browser-native F5)
 * - ZERO duplicate Escape handling: all overlay Escape, Tab, and isolation are owned exclusively
 *   by the Single Overlay Controller (`src/platform/overlayStack.ts`).
 */
export function useShellKeyboardAndScroll({
  activeRoute,
  mainRef,
  getSavedScroll,
  navigate,
  openQBankMenu,
  setShortcutsOpen,
}: UseShellKeyboardAndScrollParams) {
  useEffect(() => {
    const targetTop = activeRoute === 'dashboard' ? 0 : getSavedScroll(activeRoute);
    requestAnimationFrame(() => {
      mainRef.current?.scrollTo({ top: targetTop, behavior: 'auto' });
    });
  }, [activeRoute, getSavedScroll, mainRef]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // While any modal overlay is active, Single Overlay Controller owns keyboard isolation
      if (hasActiveModalOverlay()) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openQBankMenu(true);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditable =
        Boolean(target) &&
        (target!.tagName === 'INPUT' ||
          target!.tagName === 'TEXTAREA' ||
          target!.tagName === 'SELECT' ||
          target!.isContentEditable);

      if (isEditable) {
        return;
      }

      // Never intercept browser-standard F5 reload; provide Alt+H for Dashboard home
      if (e.altKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        navigate('dashboard');
        return;
      }

      const shortcutRoutes: Record<string, AppRouteId> = {
        F2: 'patients',
        F3: 'appointments',
        F4: 'treatments',
        F6: 'finance',
        F7: 'implants',
        F8: 'lab',
        F9: 'calendar',
      };

      if (e.key === 'F1') {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (shortcutRoutes[e.key]) {
        e.preventDefault();
        navigate(shortcutRoutes[e.key]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate, openQBankMenu, setShortcutsOpen]);
}
