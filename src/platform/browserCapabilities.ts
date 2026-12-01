/**
 * MinaDental — Capability-Based Browser Runtime Detection (P0 Incident Recovery 004)
 *
 * Never assumes `typeof window !== 'undefined'` implies a complete browser environment.
 * Safely handles:
 * - Node.js (missing `window`)
 * - Incomplete / partial test stubs (e.g. `window = { localStorage }` without `addEventListener` / `dispatchEvent`)
 * - Restricted Android WebView / Private Browsing (missing or throwing `BroadcastChannel`, `localStorage`, `indexedDB`, `caches`)
 * - Full Chromium / WebKit / Mobile browsers
 */

export interface RuntimeBrowserCapabilities {
  hasWindow: boolean;
  hasAddEventListener: boolean;
  hasRemoveEventListener: boolean;
  hasDispatchEvent: boolean;
  hasLocalStorage: boolean;
  hasBroadcastChannel: boolean;
  hasIndexedDb: boolean;
  hasCacheStorage: boolean;
}

export function getSafeWindow(): Window | null {
  if (typeof window === 'undefined' || window === null) return null;
  return window;
}

export function hasWindowAddEventListener(): boolean {
  const win = getSafeWindow();
  return Boolean(win && typeof win.addEventListener === 'function');
}

export function hasWindowRemoveEventListener(): boolean {
  const win = getSafeWindow();
  return Boolean(win && typeof win.removeEventListener === 'function');
}

export function hasWindowDispatchEvent(): boolean {
  const win = getSafeWindow();
  return Boolean(win && typeof win.dispatchEvent === 'function');
}

export function hasBroadcastChannelCapability(): boolean {
  return typeof BroadcastChannel === 'function';
}

export function hasIndexedDbCapability(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null && typeof indexedDB.open === 'function';
  } catch {
    return false;
  }
}

export function hasCacheStorageCapability(): boolean {
  try {
    return typeof caches !== 'undefined' && caches !== null && typeof caches.open === 'function';
  } catch {
    return false;
  }
}

export function safeGetLocalStorage(): Storage | null {
  const win = getSafeWindow();
  try {
    const ls = win?.localStorage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (
      ls &&
      typeof ls.getItem === 'function' &&
      typeof ls.setItem === 'function' &&
      typeof ls.removeItem === 'function'
    ) {
      return ls;
    }
  } catch {
    // Storage access may throw SecurityError in restricted WebViews or private modes
  }
  return null;
}

export function getRuntimeBrowserCapabilities(): RuntimeBrowserCapabilities {
  return {
    hasWindow: getSafeWindow() !== null,
    hasAddEventListener: hasWindowAddEventListener(),
    hasRemoveEventListener: hasWindowRemoveEventListener(),
    hasDispatchEvent: hasWindowDispatchEvent(),
    hasLocalStorage: safeGetLocalStorage() !== null,
    hasBroadcastChannel: hasBroadcastChannelCapability(),
    hasIndexedDb: hasIndexedDbCapability(),
    hasCacheStorage: hasCacheStorageCapability(),
  };
}

export function safeAddWindowListener(
  type: string,
  listener: EventListenerOrEventListenerObject,
  options?: boolean | AddEventListenerOptions
): boolean {
  const win = getSafeWindow();
  if (!win || typeof win.addEventListener !== 'function') return false;
  try {
    win.addEventListener(type, listener, options);
    return true;
  } catch {
    return false;
  }
}

export function safeRemoveWindowListener(
  type: string,
  listener: EventListenerOrEventListenerObject,
  options?: boolean | EventListenerOptions
): boolean {
  const win = getSafeWindow();
  if (!win || typeof win.removeEventListener !== 'function') return false;
  try {
    win.removeEventListener(type, listener, options);
    return true;
  } catch {
    return false;
  }
}

export function safeDispatchWindowEvent(type: string, detail?: unknown): boolean {
  const win = getSafeWindow();
  if (!win || typeof win.dispatchEvent !== 'function') return false;
  try {
    const ev: Event =
      typeof CustomEvent === 'function'
        ? new CustomEvent(type, detail !== undefined ? { detail } : undefined)
        : ({ type, detail } as unknown as Event);
    win.dispatchEvent(ev);
    return true;
  } catch {
    return false;
  }
}

export function createSafeBroadcastChannel(name: string): BroadcastChannel | null {
  if (!hasBroadcastChannelCapability()) return null;
  try {
    const ch = new BroadcastChannel(name);
    if (!ch || typeof ch.postMessage !== 'function' || typeof ch.close !== 'function') {
      try {
        (ch as unknown as { close?: () => void })?.close?.();
      } catch {
        // ignore
      }
      return null;
    }
    return ch;
  } catch {
    return null;
  }
}
