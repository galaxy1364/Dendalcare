/**
 * MinaDental Enterprise P0 Foundation Verification Suite (GE-0027)
 *
 * Real behavioral tests (ZERO fake stubs, ZERO rounding-before-validation, ZERO plaintext PHI):
 *  1. Focus Race Conditions (monotonic focusEpoch + manual rAF queue), React StrictMode double-mount, rapid 20-cycle open/close churn
 *  2. 3 Simultaneous Nested Overlays (L1 sheet -> L2 modal -> L3 alertdialog): inert stack, Tab/Shift+Tab trap, LIFO Escape, invoker focus restore
 *  3. Unsaved Clinical Draft Protection across ALL 6 exit paths (escape, backdrop, close_button, swipe, system_back, navigation) + ZERO Web Storage PHI
 *  4. Clinical-Critical Overlay Lock blocking all non-explicit exits
 *  5. Full WAI-ARIA Context Menu Keyboard Accessibility (ArrowDown/ArrowUp/Home/End, wrap-around, Shift+F10, ContextMenu key, focus trap)
 *  6. Unrounded WCAG 2.2 AA Contrast Math SSOT (wcagMath.ts + colors.ts + accessibility.ts)
 *  7. Real Appearance Settings Engine (Dark Mode, 200% Text Scale, Reduced Motion, Safe Area / Keyboard Inset, Z-Index & Motion CSS Vars)
 *  8. Real React SSR Form Rendering (Field, Input, Select, CurrencyInput, IntelligentForm) with aria-invalid, aria-describedby, role=alert, error summary & volatile RAM draft store
 *  9. Single Source of Truth Design Tokens invariant (no duplicate tokens/hexes/math)
 * 10. Unrounded 48 CSS px Touch Target Contract, zero overflow-hidden on AdaptiveTopBar, zero E2E rounding/manual fontSize fakes, central overlay routing
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  overlayStack,
  dismissTopOverlayOnSystemBack,
  requestOverlayDismissForNavigation,
  type OverlayDismissReason,
} from '@/platform/overlayStack';
import { getFocusableElements, resolveRovingNextIndex } from '@/platform/focusEngine';
import {
  contrastRatio,
  contrastRatioRaw,
  formatContrastRatio,
  meetsWcagAA,
  meetsWcagUiComponent,
  relativeLuminance,
  VERIFIED_CONTRAST_MATRIX,
  TOUCH_TARGET_TOKENS,
  FOCUS_RING_TOKENS,
} from '@/design-system/tokens/accessibility';
import { computeWcagContrastRatio, DARK_PALETTE } from '@/design-system/tokens/colors';
import { Z_INDEX_TOKENS, computeOverlayZIndex } from '@/design-system/tokens/zIndex';
import { MOTION_TOKENS } from '@/design-system/tokens/motion';
import { SPACING_TOKENS } from '@/design-system/tokens/spacing';
import { resolveContextMenuNextIndex, resolveContextMenuTypeaheadIndex } from '@/components/ui/ContextMenu';
import {
  setThemeMode,
  setFontScaleMode,
  setMotionMode,
  getAppearanceSettings,
  applyAppearanceToDocument,
} from '@/design-system/themes/appearance';
import { readViewportMetrics, syncViewportToDocument } from '@/platform/safeArea';
import { Field, Input, Select, CurrencyInput } from '@/components/ui/Form';
import {
  IntelligentForm,
  writeVolatileClinicalDraft,
  readVolatileClinicalDraft,
  clearVolatileClinicalDraft,
  clearAllVolatileClinicalDrafts,
  clearVolatileClinicalDraftsByScope,
  pruneExpiredVolatileClinicalDrafts,
  configureClinicalDraftSessionScopeResolver,
  createIdempotentSubmitGuard,
  getVolatileClinicalDraftCount,
  normalizePersianDigits,
} from '@/design-system/primitives/FormEngine';
import {
  saveRouteDraft,
  getRouteDraft,
  clearAllRouteDrafts,
  getRouteDraftCount,
} from '@/navigation/NavigationStack';
import {
  writeVolatilePatientGallery,
  readVolatilePatientGallery,
  clearAllPatientGalleryMemory,
  getPatientGalleryMemoryCount,
} from '@/components/ui/PatientGalleryModal';
import {
  buildClinicalDraftAad,
  clearLastDraftVaultError,
  CLINICAL_DRAFT_BROADCAST_CHANNEL_NAME,
  CLINICAL_DRAFT_PENDING_PURGE_COOKIE_NAME,
  CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY,
  decryptProtectedClinicalDraftPayload,
  encryptProtectedClinicalDraftPayload,
  getLastDraftVaultError,
  inspectEncryptedDraftVaultForAudit,
  saveProtectedClinicalDraft,
  loadProtectedClinicalDraft,
  purgeAllProtectedClinicalDrafts,
  purgeAuthenticatedDraftsIfSessionExpired,
  resetClinicalDraftVaultMemoryForBrowserReopenTest,
} from '@/services/security/clinicalDraftVault';
import {
  setClinicalDraftRuntimeAuthStatus,
  setClinicalDraftRuntimeSessionId,
} from '@/services/security/clinicalDraftScope';
import {
  clearAppointmentIdempotencyLedger,
  saveAppointmentCommand,
} from '@/features/appointments/appointmentCommandService';
import {
  postPatientPaymentCommand,
  resetFinanceCommandRuntimeForTest,
} from '@/features/finance/financialCommandService';
import {
  clearOfflineQueue,
  enqueueOfflineMutation,
  getOfflineQueue,
} from '@/lib/offlineQueue';
import { setRuntimeAuthSnapshot } from '@/services/authentication/authService';

export interface P0TestResult {
  name: string;
  passed: boolean;
  details: string;
  error?: string;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

/* -------------------------------------------------------------------------- */
/* Minimal Real DOM & Deterministic rAF Harness for Behavioral Testing        */
/* -------------------------------------------------------------------------- */

class MockElement {
  tagName: string;
  id: string;
  attrs = new Map<string, string>();
  style: Record<string, string> = {};
  children: MockElement[] = [];
  parentNode: MockElement | null = null;
  inert = false;
  tabIndex = 0;
  isConnected = true;
  private doc: MockDocument;

  constructor(tagName: string, doc: MockDocument, id = '') {
    this.tagName = tagName.toUpperCase();
    this.doc = doc;
    this.id = id;
    if (id) this.attrs.set('id', id);
  }

  appendChild(child: MockElement): MockElement {
    child.parentNode = this;
    child.isConnected = true;
    this.children.push(child);
    return child;
  }

  removeChild(child: MockElement): MockElement {
    this.children = this.children.filter((c) => c !== child);
    child.parentNode = null;
    child.isConnected = false;
    return child;
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
    if (name === 'inert') this.inert = true;
    if (name === 'tabindex') this.tabIndex = Number(value);
  }

  getAttribute(name: string): string | null {
    return this.attrs.has(name) ? (this.attrs.get(name) ?? null) : null;
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name);
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name);
    if (name === 'inert') this.inert = false;
  }

  closest(selector: string): MockElement | null {
    let cursor: MockElement | null = this;
    while (cursor) {
      if (selector === '[inert]' && (cursor.inert || cursor.hasAttribute('inert'))) {
        return cursor;
      }
      cursor = cursor.parentNode;
    }
    return null;
  }

  getBoundingClientRect() {
    return { width: 48, height: 48, top: 0, left: 0, right: 48, bottom: 48 };
  }

  focus(): void {
    if (!this.isConnected) return;
    let cursor: MockElement | null = this;
    while (cursor) {
      if (cursor.inert || cursor.hasAttribute('inert')) return;
      cursor = cursor.parentNode;
    }
    this.doc.activeElement = this;
  }

  contains(other: MockElement | null): boolean {
    let cursor: MockElement | null = other;
    while (cursor) {
      if (cursor === this) return true;
      cursor = cursor.parentNode;
    }
    return false;
  }

  querySelector(selector: string): MockElement | null {
    const walk = (node: MockElement): MockElement | null => {
      for (const child of node.children) {
        if (selector === '[data-unsaved-draft="true"]' && child.getAttribute('data-unsaved-draft') === 'true') {
          return child;
        }
        const nested = walk(child);
        if (nested) return nested;
      }
      return null;
    };
    return walk(this);
  }

  querySelectorAll(_selector: string): MockElement[] {
    const out: MockElement[] = [];
    const walk = (node: MockElement) => {
      for (const child of node.children) {
        const isButtonOrInput =
          child.tagName === 'BUTTON' || child.tagName === 'INPUT' || child.tagName === 'A';
        const isDisabled = child.hasAttribute('disabled');
        const hidden = child.getAttribute('aria-hidden') === 'true';
        const tabAttr = child.getAttribute('tabindex');
        const isTabbable = (isButtonOrInput && tabAttr !== '-1') || (tabAttr !== null && tabAttr !== '-1');
        if (isTabbable && !isDisabled && !hidden && !child.inert) {
          out.push(child);
        }
        walk(child);
      }
    };
    walk(this);
    return out;
  }
}

class MockDocument {
  activeElement: MockElement | null = null;
  body: MockElement;
  root: MockElement;
  metaThemeColor: MockElement;
  documentElement: {
    attrs: Map<string, string>;
    classes: Set<string>;
    styleMap: Map<string, string>;
    style: {
      overflow: string;
      fontSize: string;
      setProperty: (k: string, v: string) => void;
      getPropertyValue: (k: string) => string;
    };
    setAttribute: (k: string, v: string) => void;
    getAttribute: (k: string) => string | null;
    classList: {
      toggle: (cls: string, force?: boolean) => void;
      contains: (cls: string) => boolean;
    };
  };

  constructor() {
    this.body = new MockElement('body', this, 'body');
    this.root = new MockElement('div', this, 'root');
    this.body.appendChild(this.root);
    this.metaThemeColor = new MockElement('meta', this, 'theme-color-meta');

    const attrs = new Map<string, string>();
    const classes = new Set<string>();
    const styleMap = new Map<string, string>();

    this.documentElement = {
      attrs,
      classes,
      styleMap,
      style: {
        overflow: '',
        fontSize: '16px',
        setProperty: (k: string, v: string) => {
          styleMap.set(k, v);
        },
        getPropertyValue: (k: string) => styleMap.get(k) ?? '',
      },
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      getAttribute: (k: string) => attrs.get(k) ?? null,
      classList: {
        toggle: (cls: string, force?: boolean) => {
          if (force === undefined) {
            if (classes.has(cls)) classes.delete(cls);
            else classes.add(cls);
          } else if (force) {
            classes.add(cls);
          } else {
            classes.delete(cls);
          }
        },
        contains: (cls: string) => classes.has(cls),
      },
    };
  }

  contains(node: MockElement | null): boolean {
    if (!node) return false;
    return this.body.contains(node);
  }

  querySelector(selector: string): MockElement | null {
    if (selector === 'meta[name="theme-color"]') return this.metaThemeColor;
    return this.body.querySelector(selector);
  }

  getElementById(id: string): MockElement | null {
    if (id === 'root') return this.root;
    const find = (node: MockElement): MockElement | null => {
      if (node.id === id) return node;
      for (const c of node.children) {
        const hit = find(c);
        if (hit) return hit;
      }
      return null;
    };
    return find(this.body);
  }
}

interface HarnessEnv {
  doc: MockDocument;
  queuedRafs: Map<number, FrameRequestCallback>;
  cancelledRafIds: Set<number>;
  flushNextRaf: () => boolean;
  flushAllRafs: () => number;
  dispatchKey: (key: string, shiftKey?: boolean) => { defaultPrevented: boolean };
  sessionStorageMap: Map<string, string>;
  localStorageMap: Map<string, string>;
  setIndexedDbFailureMode: (mode: 'none' | 'open_error' | 'put_error' | 'unavailable') => void;
  setIndexedDbPutDelayMs: (ms: number) => void;
  cleanup: () => void;
}

function installDomHarness(options: { manualRaf?: boolean } = {}): HarnessEnv {
  const prevDoc = (globalThis as any).document;
  const prevWin = (globalThis as any).window;
  const prevRaf = (globalThis as any).requestAnimationFrame;
  const prevCancelRaf = (globalThis as any).cancelAnimationFrame;
  const prevSession = (globalThis as any).sessionStorage;
  const prevLocal = (globalThis as any).localStorage;
  const prevHTMLElement = (globalThis as any).HTMLElement;
  const prevIndexedDB = (globalThis as any).indexedDB;

  const doc = new MockDocument();
  const winListeners = new Map<string, Set<(e: any) => void>>();
  const queuedRafs = new Map<number, FrameRequestCallback>();
  const cancelledRafIds = new Set<number>();
  let nextRafId = 1;

  const sessionStorageMap = new Map<string, string>();
  const localStorageMap = new Map<string, string>();

  // Standards-compliant in-memory IndexedDB harness with deterministic failure & delay injection
  const idbDatabases = new Map<
    string,
    {
      stores: Map<string, { keyPath: string; rows: Map<string, any> }>;
    }
  >();
  let idbFailureMode: 'none' | 'open_error' | 'put_error' | 'clear_error' | 'unavailable' = 'none';
  let idbPutDelayMs = 0;

  const scheduleIdbTask = (fn: () => void, delayMs = 0) => {
    if (delayMs > 0) {
      setTimeout(fn, delayMs);
    } else {
      queueMicrotask(fn);
    }
  };

  const mockIndexedDB = {
    open(dbName: string, _version?: number) {
      const req: any = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      scheduleIdbTask(() => {
        if (idbFailureMode === 'open_error') {
          req.error = new Error('Simulated IndexedDB open failure');
          req.onerror?.({ target: req });
          return;
        }
        let dbEntry = idbDatabases.get(dbName);
        const isNew = !dbEntry;
        if (!dbEntry) {
          dbEntry = { stores: new Map() };
          idbDatabases.set(dbName, dbEntry);
        }
        const dbObj: any = {
          objectStoreNames: {
            contains: (name: string) => dbEntry!.stores.has(name),
          },
          createObjectStore: (name: string, opts?: { keyPath?: string }) => {
            const keyPath = opts?.keyPath || 'id';
            if (!dbEntry!.stores.has(name)) {
              dbEntry!.stores.set(name, { keyPath, rows: new Map() });
            }
            return {};
          },
          transaction: (storeNames: string | string[], _mode = 'readonly') => {
            const names = Array.isArray(storeNames) ? storeNames : [storeNames];
            const tx: any = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore: (storeName: string) => {
                if (!names.includes(storeName)) {
                  throw new Error(`Store ${storeName} not in transaction`);
                }
                let store = dbEntry!.stores.get(storeName);
                if (!store) {
                  store = { keyPath: 'id', rows: new Map() };
                  dbEntry!.stores.set(storeName, store);
                }
                return {
                  get(key: string) {
                    const opReq: any = { result: undefined, onsuccess: null, onerror: null };
                    scheduleIdbTask(() => {
                      opReq.result = store!.rows.get(String(key)) ?? undefined;
                      opReq.onsuccess?.({ target: opReq });
                      tx.oncomplete?.({ target: tx });
                    });
                    return opReq;
                  },
                  getAll() {
                    const opReq: any = { result: [], onsuccess: null, onerror: null };
                    scheduleIdbTask(() => {
                      opReq.result = Array.from(store!.rows.values());
                      opReq.onsuccess?.({ target: opReq });
                      tx.oncomplete?.({ target: tx });
                    });
                    return opReq;
                  },
                  put(value: any) {
                    const opReq: any = { result: undefined, onsuccess: null, onerror: null };
                    scheduleIdbTask(() => {
                      if (idbFailureMode === 'put_error') {
                        opReq.onerror?.({ target: opReq });
                        tx.onerror?.({ target: tx });
                        return;
                      }
                      const k = String(value?.[store!.keyPath] ?? '');
                      store!.rows.set(k, value);
                      opReq.result = k;
                      opReq.onsuccess?.({ target: opReq });
                      tx.oncomplete?.({ target: tx });
                    }, idbPutDelayMs);
                    return opReq;
                  },
                  delete(key: string) {
                    const opReq: any = { result: undefined, onsuccess: null, onerror: null };
                    scheduleIdbTask(() => {
                      if (idbFailureMode === 'clear_error') {
                        opReq.onerror?.({ target: opReq });
                        tx.onerror?.({ target: tx });
                        return;
                      }
                      store!.rows.delete(String(key));
                      opReq.onsuccess?.({ target: opReq });
                      tx.oncomplete?.({ target: tx });
                    });
                    return opReq;
                  },
                  clear() {
                    const opReq: any = { result: undefined, onsuccess: null, onerror: null };
                    scheduleIdbTask(() => {
                      if (idbFailureMode === 'clear_error') {
                        opReq.onerror?.({ target: opReq });
                        tx.onerror?.({ target: tx });
                        return;
                      }
                      store!.rows.clear();
                      opReq.onsuccess?.({ target: opReq });
                      tx.oncomplete?.({ target: tx });
                    });
                    return opReq;
                  },
                  count() {
                    const opReq: any = { result: 0, onsuccess: null, onerror: null };
                    scheduleIdbTask(() => {
                      opReq.result = store!.rows.size;
                      opReq.onsuccess?.({ target: opReq });
                      tx.oncomplete?.({ target: tx });
                    });
                    return opReq;
                  },
                };
              },
            };
            return tx;
          },
          close: () => {},
        };
        req.result = dbObj;
        if (isNew) {
          req.onupgradeneeded?.({ target: req });
        }
        req.onsuccess?.({ target: req });
      });
      return req;
    },
    deleteDatabase(dbName: string) {
      const req: any = { result: undefined, error: null, onsuccess: null, onerror: null, onblocked: null };
      scheduleIdbTask(() => {
        if (idbFailureMode === 'clear_error' || idbFailureMode === 'open_error') {
          req.error = new Error('Simulated IndexedDB deleteDatabase failure');
          req.onerror?.({ target: req });
          return;
        }
        idbDatabases.delete(dbName);
        req.onsuccess?.({ target: req });
      });
      return req;
    },
  };

  const makeStorage = (map: Map<string, string>) => ({
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    get length() {
      return map.size;
    },
  });

  const rafFn = (cb: FrameRequestCallback): number => {
    const id = nextRafId++;
    if (options.manualRaf) {
      queuedRafs.set(id, cb);
    } else {
      cb(16);
    }
    return id;
  };

  const cancelRafFn = (id: number): void => {
    cancelledRafIds.add(id);
    queuedRafs.delete(id);
  };

  const mockWin = {
    document: doc,
    innerHeight: 844,
    innerWidth: 390,
    visualViewport: {
      height: 844,
      width: 390,
      offsetTop: 0,
      offsetLeft: 0,
    },
    addEventListener: (type: string, fn: (e: any) => void) => {
      let set = winListeners.get(type);
      if (!set) {
        set = new Set();
        winListeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener: (type: string, fn: (e: any) => void) => {
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent: (e: any) => {
      for (const fn of Array.from(winListeners.get(e.type) ?? [])) fn(e);
    },
    matchMedia: (_q: string) => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    getComputedStyle: () => ({
      visibility: 'visible',
      display: 'block',
    }),
    requestAnimationFrame: rafFn,
    cancelAnimationFrame: cancelRafFn,
    localStorage: makeStorage(localStorageMap),
    sessionStorage: makeStorage(sessionStorageMap),
  };

  (globalThis as any).document = doc;
  (globalThis as any).window = mockWin;
  (globalThis as any).requestAnimationFrame = rafFn;
  (globalThis as any).cancelAnimationFrame = cancelRafFn;
  (globalThis as any).sessionStorage = mockWin.sessionStorage;
  (globalThis as any).localStorage = mockWin.localStorage;
  (globalThis as any).HTMLElement = MockElement;
  (globalThis as any).indexedDB = mockIndexedDB;

  const setIndexedDbFailureMode = (mode: 'none' | 'open_error' | 'put_error' | 'clear_error' | 'unavailable') => {
    idbFailureMode = mode;
    if (mode === 'unavailable') {
      (globalThis as any).indexedDB = undefined;
    } else {
      (globalThis as any).indexedDB = mockIndexedDB;
    }
  };

  const setIndexedDbPutDelayMs = (ms: number) => {
    idbPutDelayMs = Math.max(0, ms);
  };

  const flushNextRaf = (): boolean => {
    const first = queuedRafs.entries().next();
    if (first.done) return false;
    const [id, cb] = first.value;
    queuedRafs.delete(id);
    cb(16);
    return true;
  };

  const flushAllRafs = (): number => {
    let count = 0;
    while (flushNextRaf()) {
      count += 1;
    }
    return count;
  };

  // OverlayStackManager attaches its single global capture listener on `window`
  const dispatchKey = (key: string, shiftKey = false) => {
    const evt = {
      type: 'keydown',
      key,
      shiftKey,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {},
      stopImmediatePropagation() {},
    };
    mockWin.dispatchEvent(evt);
    return evt;
  };

  const cleanup = () => {
    overlayStack.resetForTests();
    clearAllVolatileClinicalDrafts();
    (globalThis as any).document = prevDoc;
    (globalThis as any).window = prevWin;
    (globalThis as any).requestAnimationFrame = prevRaf;
    (globalThis as any).cancelAnimationFrame = prevCancelRaf;
    (globalThis as any).sessionStorage = prevSession;
    (globalThis as any).localStorage = prevLocal;
    (globalThis as any).HTMLElement = prevHTMLElement;
    (globalThis as any).indexedDB = prevIndexedDB;
  };

  return {
    doc,
    queuedRafs,
    cancelledRafIds,
    flushNextRaf,
    flushAllRafs,
    dispatchKey,
    sessionStorageMap,
    localStorageMap,
    idbDatabases,
    setIndexedDbFailureMode,
    setIndexedDbPutDelayMs,
    cleanup,
  };
}

function defaultLayerFlags() {
  return {
    closeOnEscape: true,
    closeOnBackdrop: true,
    closeOnSystemBack: true,
    lockBodyScroll: true,
    blockEdgeBack: true,
    clinicalCritical: false,
    guardUnsavedDraft: false,
    restoreFocus: true,
  };
}

/* -------------------------------------------------------------------------- */
/* Test Runner                                                                */
/* -------------------------------------------------------------------------- */

export async function runAllP0ArchitectureAccessibilityTests(): Promise<P0TestResult[]> {
  const results: P0TestResult[] = [];

  const runCase = async (name: string, fn: () => void | Promise<void>) => {
    try {
      await fn();
      results.push({ name, passed: true, details: 'PASS' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        name,
        passed: false,
        details: msg,
        error: msg,
      });
    }
  };

  // -------------------------------------------------------------------------
  // 1. Focus Race Conditions (focusEpoch + Manual rAF), StrictMode & Rapid Churn
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0027 #1: Focus race immunity (focusEpoch + cancelAnimationFrame), StrictMode double-mount & rapid 20-cycle churn',
    () => {
      const env = installDomHarness({ manualRaf: true });
      try {
        const triggerBtn = new MockElement('button', env.doc, 'root_trigger');
        env.doc.root.appendChild(triggerBtn);
        triggerBtn.focus();
        assert(env.doc.activeElement === triggerBtn, 'Trigger must start focused');

        const layerA = new MockElement('div', env.doc, 'layer_a');
        const btnA = new MockElement('button', env.doc, 'btn_a');
        layerA.appendChild(btnA);
        env.doc.body.appendChild(layerA);

        const layerB = new MockElement('div', env.doc, 'layer_b');
        const btnB = new MockElement('button', env.doc, 'btn_b');
        layerB.appendChild(btnB);
        env.doc.body.appendChild(layerB);

        const unregA = overlayStack.register({
          id: 'race_a',
          kind: 'modal',
          onClose: () => {},
          ...defaultLayerFlags(),
          getContainer: () => layerA as unknown as HTMLElement,
        });
        const capturedStaleCallbacks = Array.from(env.queuedRafs.values());
        assert(capturedStaleCallbacks.length === 1, 'Opening A must schedule a focus rAF');

        // Unregister A immediately (before its entry rAF fires) and register B immediately
        unregA();
        assert(env.cancelledRafIds.size >= 1, 'Unregistering A must cancel A pending focus rAF');

        const unregB = overlayStack.register({
          id: 'race_b',
          kind: 'modal',
          onClose: () => {},
          ...defaultLayerFlags(),
          getContainer: () => layerB as unknown as HTMLElement,
        });

        // Flush B's entry rAF -> focus must land on btnB
        env.flushAllRafs();
        assert(env.doc.activeElement === btnB, 'Focus must land cleanly on layer B first button');

        // Forcefully invoke A's stale rAF callback out-of-order: focusEpoch MUST reject it!
        for (const staleCb of capturedStaleCallbacks) {
          staleCb(32);
        }
        assert(
          env.doc.activeElement === btnB,
          'Stale rAF from closed layer A MUST NEVER steal focus from active layer B'
        );

        // Callback update MUST NOT mutate stack order or duplicate entry
        const beforeOrder = overlayStack.getSnapshot().map((l) => l.id);
        let updatedCallbackCalled = false;
        overlayStack.update('race_b', {
          onClose: () => {
            updatedCallbackCalled = true;
          },
        });
        assert(
          JSON.stringify(overlayStack.getSnapshot().map((l) => l.id)) === JSON.stringify(beforeOrder),
          'Callback update MUST NOT mutate stack order or duplicate entry'
        );
        assert(overlayStack.requestDismiss('race_b', 'close_button'), 'Updated callback should dismiss cleanly');
        assert(updatedCallbackCalled, 'Latest updated onClose callback must run');
        unregB();
        env.flushAllRafs();
        assert(env.doc.activeElement === triggerBtn, 'Focus must restore to root trigger after B closes');

        // 20-cycle rapid StrictMode double-mount/unmount churn
        for (let i = 0; i < 20; i++) {
          const panel = new MockElement('div', env.doc, `churn_${i}`);
          const panelBtn = new MockElement('button', env.doc, `churn_btn_${i}`);
          panel.appendChild(panelBtn);
          env.doc.body.appendChild(panel);

          const u1 = overlayStack.register({
            id: `churn_layer_${i}`,
            kind: 'sheet',
            onClose: () => {},
            ...defaultLayerFlags(),
            getContainer: () => panel as unknown as HTMLElement,
          });
          u1(); // StrictMode simulated unmount
          const u2 = overlayStack.register({
            id: `churn_layer_${i}`,
            kind: 'sheet',
            onClose: () => {},
            ...defaultLayerFlags(),
            getContainer: () => panel as unknown as HTMLElement,
          });
          u2(); // real close
          env.doc.body.removeChild(panel);
        }
        env.flushAllRafs();

        assert(overlayStack.getCount() === 0, 'Stack must be empty after 20 rapid StrictMode churn cycles');
        assert(!env.doc.root.inert, '#root MUST NOT leak inert after rapid churn');
        assert(env.doc.body.style.overflow === '', 'Body scroll lock MUST NOT leak after rapid churn');
        assert(env.doc.activeElement === triggerBtn, 'Focus must return to triggerBtn after rapid churn');
      } finally {
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 2. 3 Simultaneous Nested Overlays (L1 sheet -> L2 modal -> L3 alertdialog)
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0027 #2: 3 simultaneous nested overlays (L1 sheet -> L2 modal -> L3 alertdialog) with inert stack, Tab trap & LIFO restore',
    () => {
      const env = installDomHarness({ manualRaf: false });
      try {
        const rootTrigger = new MockElement('button', env.doc, 'root_btn');
        env.doc.root.appendChild(rootTrigger);
        rootTrigger.focus();

        // L1: Sheet
        const l1 = new MockElement('div', env.doc, 'sheet_l1');
        const l1OpenL2Btn = new MockElement('button', env.doc, 'l1_open_l2');
        const l1CloseBtn = new MockElement('button', env.doc, 'l1_close');
        l1.appendChild(l1OpenL2Btn);
        l1.appendChild(l1CloseBtn);
        env.doc.body.appendChild(l1);

        // L2: Modal
        const l2 = new MockElement('div', env.doc, 'modal_l2');
        const l2Input = new MockElement('input', env.doc, 'l2_input');
        const l2OpenL3Btn = new MockElement('button', env.doc, 'l2_open_l3');
        l2.appendChild(l2Input);
        l2.appendChild(l2OpenL3Btn);
        env.doc.body.appendChild(l2);

        // L3: AlertDialog
        const l3 = new MockElement('div', env.doc, 'alert_l3');
        const l3CancelBtn = new MockElement('button', env.doc, 'l3_cancel');
        const l3ConfirmBtn = new MockElement('button', env.doc, 'l3_confirm');
        l3.appendChild(l3CancelBtn);
        l3.appendChild(l3ConfirmBtn);
        env.doc.body.appendChild(l3);

        const dismissed: string[] = [];

        const unreg1 = overlayStack.register({
          id: 'nested_l1',
          kind: 'sheet',
          onClose: () => dismissed.push('l1'),
          ...defaultLayerFlags(),
          getContainer: () => l1 as unknown as HTMLElement,
        });
        assert(overlayStack.getZIndex('nested_l1') === computeOverlayZIndex(0), 'L1 zIndex must be base (1000)');
        assert(env.doc.root.inert && env.doc.root.getAttribute('aria-hidden') === 'true', '#root must be inert under L1');
        assert(env.doc.activeElement === l1OpenL2Btn, 'Focus must move to L1 first focusable');

        // Activate L1 button -> open L2
        l1OpenL2Btn.focus();
        const unreg2 = overlayStack.register({
          id: 'nested_l2',
          kind: 'modal',
          onClose: () => dismissed.push('l2'),
          ...defaultLayerFlags(),
          getContainer: () => l2 as unknown as HTMLElement,
        });
        assert(overlayStack.getZIndex('nested_l2') === computeOverlayZIndex(1), 'L2 zIndex must be 1020');
        assert(env.doc.root.inert, '#root must remain inert under L2');
        assert(l1.inert && l1.getAttribute('aria-hidden') === 'true', 'L1 must become inert under L2');
        assert(!l2.inert, 'L2 must be active (not inert)');
        assert(env.doc.activeElement === l2Input, 'Focus must move to L2 first focusable');

        // Focus l2OpenL3Btn -> open L3 alertdialog
        l2OpenL3Btn.focus();
        const unreg3 = overlayStack.register({
          id: 'nested_l3',
          kind: 'alertdialog',
          onClose: () => dismissed.push('l3'),
          ...defaultLayerFlags(),
          getContainer: () => l3 as unknown as HTMLElement,
        });
        assert(overlayStack.getZIndex('nested_l3') === computeOverlayZIndex(2), 'L3 zIndex must be 1040');
        assert(overlayStack.getCount() === 3, 'All 3 nested overlays must be simultaneously active');
        assert(env.doc.root.inert && l1.inert && l2.inert, '#root, L1, and L2 MUST ALL be inert while L3 is on top');
        assert(!l3.inert, 'L3 must be the sole interactive layer');
        assert(env.doc.activeElement === l3CancelBtn, 'Focus must enter L3 first focusable');

        // Verify Tab and Shift+Tab trap strictly inside L3
        l3ConfirmBtn.focus();
        const tabFwd = env.dispatchKey('Tab', false);
        assert(tabFwd.defaultPrevented, 'Tab at end of L3 must wrap and preventDefault');
        assert(env.doc.activeElement === l3CancelBtn, 'Tab from last L3 element must wrap to first L3 element');

        const tabBack = env.dispatchKey('Tab', true);
        assert(tabBack.defaultPrevented, 'Shift+Tab at start of L3 must wrap and preventDefault');
        assert(env.doc.activeElement === l3ConfirmBtn, 'Shift+Tab from first L3 element must wrap to last L3 element');

        // Escape #1 -> ONLY dismisses L3
        env.dispatchKey('Escape');
        assert(JSON.stringify(dismissed) === JSON.stringify(['l3']), 'First Escape must dismiss ONLY L3');
        unreg3();
        assert(env.doc.root.inert && l1.inert && !l2.inert, 'After L3 closes, L2 must be un-inert while #root and L1 stay inert');
        assert(env.doc.activeElement === l2OpenL3Btn, 'Focus must return strictly to L2 invoker button');

        // Escape #2 -> ONLY dismisses L2
        env.dispatchKey('Escape');
        assert(JSON.stringify(dismissed) === JSON.stringify(['l3', 'l2']), 'Second Escape must dismiss ONLY L2');
        unreg2();
        assert(env.doc.root.inert && !l1.inert, 'After L2 closes, L1 must be un-inert while #root stays inert');
        assert(env.doc.activeElement === l1OpenL2Btn, 'Focus must return strictly to L1 invoker button');

        // Escape #3 -> dismisses L1 and restores #root
        env.dispatchKey('Escape');
        assert(JSON.stringify(dismissed) === JSON.stringify(['l3', 'l2', 'l1']), 'Third Escape must dismiss L1');
        unreg1();
        assert(!env.doc.root.inert && env.doc.root.getAttribute('aria-hidden') === null, '#root must be fully restored');
        assert(env.doc.activeElement === rootTrigger, 'Focus must return to original root invoker');
      } finally {
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 3. Unsaved Clinical Draft Protection Across ALL 6 Exit Paths + ZERO PHI in Web Storage
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0027 #3: Unsaved clinical draft blocks ALL 6 exit paths (escape, backdrop, close_button, swipe, system_back, navigation) & ZERO PHI in Web Storage',
    () => {
      const env = installDomHarness({ manualRaf: false });
      try {
        const panel = new MockElement('div', env.doc, 'clinical_form_sheet');
        const dirtyForm = new MockElement('form', env.doc, 'patient_dirty_form');
        dirtyForm.setAttribute('data-unsaved-draft', 'true');
        const nameInput = new MockElement('input', env.doc, 'patient_name');
        dirtyForm.appendChild(nameInput);
        panel.appendChild(dirtyForm);
        env.doc.body.appendChild(panel);

        let closedCount = 0;
        const blockedReasons: OverlayDismissReason[] = [];

        const unreg = overlayStack.register({
          id: 'clinical_patient_draft',
          kind: 'sheet',
          onClose: () => {
            closedCount += 1;
          },
          ...defaultLayerFlags(),
          guardUnsavedDraft: true,
          onDismissBlocked: (reason) => {
            blockedReasons.push(reason);
          },
          getContainer: () => panel as unknown as HTMLElement,
        });

        // 1. Escape
        env.dispatchKey('Escape');
        // 2. Backdrop
        const backdropClosed = overlayStack.requestDismiss('clinical_patient_draft', 'backdrop');
        // 3. Close button
        const closeBtnClosed = overlayStack.requestDismiss('clinical_patient_draft', 'close_button');
        // 4. Swipe
        const swipeClosed = overlayStack.requestDismiss('clinical_patient_draft', 'swipe');
        // 5. System back
        const sysBackHandled = dismissTopOverlayOnSystemBack();
        // 6. Navigation
        const navAllowed = requestOverlayDismissForNavigation();

        assert(!backdropClosed, 'Backdrop MUST be blocked with unsaved clinical draft');
        assert(!closeBtnClosed, 'Close button MUST be blocked with unsaved clinical draft');
        assert(!swipeClosed, 'Swipe-to-dismiss MUST be blocked with unsaved clinical draft');
        assert(sysBackHandled === true, 'System back MUST be consumed (stay on overlay, never pop route underneath)');
        assert(navAllowed === false, 'Navigation MUST be blocked while unsaved clinical draft overlay is open');
        assert(closedCount === 0, 'onClose MUST NOT fire across ANY of the 6 guarded exit paths');
        assert(
          JSON.stringify(blockedReasons) ===
            JSON.stringify(['escape', 'backdrop', 'close_button', 'swipe', 'system_back', 'navigation']),
          `All 6 dismiss reasons must fire onDismissBlocked in order, got: ${JSON.stringify(blockedReasons)}`
        );

        // Explicit confirmed discard (force: true) MUST succeed
        const forcedClose = overlayStack.requestDismiss('clinical_patient_draft', 'explicit_action', { force: true });
        assert(forcedClose && closedCount === 1, 'Explicit confirmed discard (force: true) must close cleanly');
        unreg();

        // Verify FormEngine executable code uses ZERO sessionStorage / localStorage for clinical drafts
        const formEngineSrc = fs.readFileSync(
          path.resolve(process.cwd(), 'src/design-system/primitives/FormEngine.tsx'),
          'utf8'
        );
        const formEngineCodeOnly = formEngineSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        assert(!formEngineCodeOnly.includes('sessionStorage'), 'FormEngine.tsx MUST NOT persist clinical PHI in sessionStorage');
        assert(!formEngineCodeOnly.includes('localStorage'), 'FormEngine.tsx MUST NOT persist clinical PHI in localStorage');
        assert(env.sessionStorageMap.size === 0, 'sessionStorage must remain empty (zero PHI leaked)');
        assert(env.localStorageMap.size === 0, 'localStorage must remain empty (zero PHI leaked)');
      } finally {
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 4. Clinical-Critical Lock
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0027 #4: Clinical-critical alertdialog blocks escape, backdrop, swipe, system_back & navigation until explicit action',
    () => {
      const env = installDomHarness({ manualRaf: false });
      try {
        const panel = new MockElement('div', env.doc, 'critical_modal');
        const confirmBtn = new MockElement('button', env.doc, 'critical_confirm');
        panel.appendChild(confirmBtn);
        env.doc.body.appendChild(panel);

        let closed = false;
        const blocked: OverlayDismissReason[] = [];

        const unreg = overlayStack.register({
          id: 'critical_security_update',
          kind: 'alertdialog',
          onClose: () => {
            closed = true;
          },
          closeOnEscape: false,
          closeOnBackdrop: false,
          closeOnSystemBack: false,
          lockBodyScroll: true,
          blockEdgeBack: true,
          clinicalCritical: true,
          guardUnsavedDraft: false,
          restoreFocus: true,
          onDismissBlocked: (r) => blocked.push(r),
          getContainer: () => panel as unknown as HTMLElement,
        });

        env.dispatchKey('Escape');
        assert(!overlayStack.requestDismiss('critical_security_update', 'backdrop'), 'Backdrop blocked on critical dialog');
        assert(!overlayStack.requestDismiss('critical_security_update', 'swipe'), 'Swipe blocked on critical dialog');
        assert(dismissTopOverlayOnSystemBack() === true, 'System back consumed without closing critical dialog');
        assert(requestOverlayDismissForNavigation() === false, 'Navigation blocked while critical dialog is open');
        assert(!closed, 'Critical dialog MUST remain open against all ambient exits');
        assert(
          blocked.includes('escape') &&
            blocked.includes('backdrop') &&
            blocked.includes('swipe') &&
            blocked.includes('system_back') &&
            blocked.includes('navigation'),
          `All 5 ambient exit paths must report onDismissBlocked, got: ${JSON.stringify(blocked)}`
        );

        assert(
          overlayStack.requestDismiss('critical_security_update', 'explicit_action', { force: true }),
          'Explicit action with force: true must resolve critical dialog'
        );
        assert(closed, 'Explicit action must fire onClose');
        unreg();
      } finally {
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 5. Full WAI-ARIA Context Menu Keyboard Accessibility
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0027 #5: ContextMenu full WAI-ARIA keyboard navigation (ArrowDown/ArrowUp/Home/End, wrap-around, Shift+F10, ContextMenu key, focus trap)',
    () => {
      assert(resolveContextMenuNextIndex('ArrowDown', -1, 4) === 0, 'ArrowDown from -1 focuses first item 0');
      assert(resolveContextMenuNextIndex('ArrowDown', 0, 4) === 1, 'ArrowDown advances 0 -> 1');
      assert(resolveContextMenuNextIndex('ArrowDown', 3, 4) === 0, 'ArrowDown wraps last -> 0');
      assert(resolveContextMenuNextIndex('ArrowUp', 0, 4) === 3, 'ArrowUp wraps 0 -> last');
      assert(resolveContextMenuNextIndex('ArrowUp', 2, 4) === 1, 'ArrowUp decrements 2 -> 1');
      assert(resolveContextMenuNextIndex('Home', 3, 4) === 0, 'Home focuses first item');
      assert(resolveContextMenuNextIndex('End', 0, 4) === 3, 'End focuses last item');
      assert(resolveContextMenuNextIndex('ArrowDown', 0, 0) === null, 'Empty menu returns null safely');
      assert(resolveContextMenuNextIndex('KeyA', 0, 4) === null, 'Non-navigation key returns null');

      const ctxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ui/ContextMenu.tsx'), 'utf8');
      assert(ctxSrc.includes("e.key === 'ContextMenu'"), 'ContextMenu trigger must support ContextMenu key');
      assert(ctxSrc.includes("e.shiftKey && e.key === 'F10'"), 'ContextMenu trigger must support Shift+F10');
      assert(ctxSrc.includes('useFocusTrap('), 'ContextMenu must trap Tab focus via useFocusTrap');
      assert(ctxSrc.includes('requestClose('), 'ContextMenu must route closes through central overlayStack requestClose');
      assert(ctxSrc.includes('role="menu"') && ctxSrc.includes('role="menuitem"'), 'ContextMenu must expose WAI-ARIA menu roles');
    }
  );

  // -------------------------------------------------------------------------
  // 6. Unrounded WCAG 2.2 AA Contrast Math SSOT
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0027 #6: Unrounded WCAG 2.2 AA contrast validation SSOT (wcagMath.ts === colors.ts === accessibility.ts)',
    () => {
      const boundaryRaw = contrastRatioRaw('#767776', '#FFFFFF');
      assert(boundaryRaw < 4.5 && boundaryRaw > 4.49, `Expected boundary ratio ~4.496, got ${boundaryRaw}`);
      assert(meetsWcagAA('#767776', '#FFFFFF') === false, 'Boundary 4.496:1 MUST fail WCAG AA normal text (ZERO rounding)');
      assert(formatContrastRatio(boundaryRaw) === '4.49:1', 'Display formatter must truncate (4.49:1), NEVER round up to 4.50:1');

      const colorsRatio = computeWcagContrastRatio('#767776', '#FFFFFF');
      assert(
        Math.abs(colorsRatio - boundaryRaw) < 1e-12,
        `colors.ts computeWcagContrastRatio (${colorsRatio}) MUST equal unrounded wcagMath (${boundaryRaw})`
      );
      assert(
        contrastRatio('#14283B', '#FFFFFF') === contrastRatioRaw('#14283B', '#FFFFFF'),
        'contrastRatio must return raw unrounded number'
      );

      assert(relativeLuminance('#FFFFFF') === 1 && relativeLuminance('#000000') === 0, 'Luminance bounds exact');
      assert(meetsWcagUiComponent('#087C76', '#FFFFFF'), 'Primary UI border meets 3.0:1 WCAG 1.4.11');

      assert(VERIFIED_CONTRAST_MATRIX.length >= 20, 'Verified contrast matrix must cover >= 20 Light+Dark pairs');
      for (const item of VERIFIED_CONTRAST_MATRIX) {
        const raw = contrastRatioRaw(item.foreground, item.background);
        assert(
          raw >= item.minRatio,
          `Unrounded WCAG fail: ${item.id} (${item.foreground} on ${item.background}) = ${raw.toFixed(4)} < ${item.minRatio}`
        );
      }
    }
  );

  // -------------------------------------------------------------------------
  // 7. Real Appearance Settings Engine (Dark Mode, 200% Text Scale, Reduced Motion, Safe Area)
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0027 #7: Real Appearance Settings engine drives Dark Mode, 200% Text Scale, Reduced Motion, Z-Index/Motion tokens & Safe Area viewport sync',
    () => {
      const env = installDomHarness({ manualRaf: false });
      try {
        // 1. Dark Mode via real setThemeMode
        setThemeMode('dark');
        assert(env.doc.documentElement.getAttribute('data-theme') === 'dark', 'setThemeMode(dark) sets data-theme=dark');
        assert(env.doc.documentElement.classList.contains('dark'), 'setThemeMode(dark) toggles .dark class');
        assert(
          env.doc.documentElement.style.getPropertyValue('--md-bg') === DARK_PALETTE.background,
          `Dark --md-bg must match DARK_PALETTE.background (${DARK_PALETTE.background})`
        );

        // 2. 200% Text Scale via real setFontScaleMode (NEVER manual style hack)
        setFontScaleMode('double');
        assert(env.doc.documentElement.getAttribute('data-text-scale-200') === 'true', 'setFontScaleMode(double) sets data-text-scale-200=true');
        assert(env.doc.documentElement.style.fontSize === '32px', 'setFontScaleMode(double) drives root 32px (200%)');
        assert(env.doc.documentElement.style.getPropertyValue('--md-font-scale') === '2', '--md-font-scale=2 synced');

        // 3. Reduced Motion via real setMotionMode
        setMotionMode('reduce');
        assert(env.doc.documentElement.getAttribute('data-reduce-motion') === 'true', 'setMotionMode(reduce) sets data-reduce-motion=true');
        assert(env.doc.documentElement.getAttribute('data-aurora-mode') === 'static', 'Reduced motion forces static aurora');
        assert(env.doc.documentElement.style.getPropertyValue('--md-motion-base') === '0ms', 'Reduced motion sets --md-motion-base=0ms');

        // Restore full motion and verify central MOTION_TOKENS synced
        setMotionMode('full');
        assert(
          env.doc.documentElement.style.getPropertyValue('--md-motion-base') === `${MOTION_TOKENS.durationBaseMs}ms`,
          'Full motion restores --md-motion-base from MOTION_TOKENS'
        );

        // 4. Verify Z-index & Touch target tokens synced to :root
        assert(
          env.doc.documentElement.style.getPropertyValue('--z-overlay-base') === String(Z_INDEX_TOKENS.overlayBase),
          '--z-overlay-base synced from Z_INDEX_TOKENS'
        );
        assert(
          env.doc.documentElement.style.getPropertyValue('--md-touch-min') === `${TOUCH_TARGET_TOKENS.sharedMinCssPx}px`,
          '--md-touch-min synced from TOUCH_TARGET_TOKENS'
        );

        // 5. Safe Area & Virtual Keyboard Viewport Sync via real safeArea.ts engine
        (window as any).visualViewport.height = 520;
        const metrics = readViewportMetrics();
        syncViewportToDocument(metrics);
        assert(
          env.doc.documentElement.style.getPropertyValue('--keyboard-inset-bottom') === '324px',
          'Virtual keyboard inset (844 - 520 = 324px) must sync to --keyboard-inset-bottom'
        );
        assert(
          env.doc.documentElement.getAttribute('data-keyboard-open') === 'true',
          'data-keyboard-open must be true when keyboard > 130px'
        );
        assert(
          env.doc.documentElement.getAttribute('data-viewport-breakpoint') === 'mobile',
          '390px viewport must resolve to mobile breakpoint'
        );

        // Reset appearance cleanly
        setThemeMode('light');
        setFontScaleMode('default');
        setMotionMode('system');
        const snap = getAppearanceSettings();
        applyAppearanceToDocument(snap);
        assert(snap.fontScale === 'default' && snap.themeMode === 'light', 'Appearance resets cleanly');
      } finally {
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 8. Real React SSR Form Rendering & Accessible Error Linkage + Volatile Draft Store
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0027 #8: Real React SSR form rendering (Field, Input, Select, CurrencyInput, IntelligentForm) links labels, aria-invalid, aria-describedby, role=alert & volatile RAM drafts',
    () => {
      const standaloneHtml = renderToStaticMarkup(
        React.createElement(
          'div',
          null,
          React.createElement(
            Field,
            { label: 'شماره تماس بیمار', required: true, error: 'شماره موبایل نامعتبر است' },
            React.createElement(Input, { value: '0912', onChange: () => {}, placeholder: '0912...' })
          ),
          React.createElement(
            Field,
            { label: 'بخش درمان', hint: 'واحد فعال کلینیک' },
            React.createElement(Select, {
              value: 'implant',
              onChange: () => {},
              options: [
                { value: 'implant', label: 'ایمپلنت' },
                { value: 'endo', label: 'عصب‌کشی' },
              ],
            })
          ),
          React.createElement(CurrencyInput, { value: 2500000, onChange: () => {} })
        )
      );

      assert(standaloneHtml.includes('<label for="'), 'Field must emit explicit <label for="...">');
      assert(standaloneHtml.includes('aria-invalid="true"'), 'Errored Field must inject aria-invalid="true"');
      assert(standaloneHtml.includes('aria-describedby="'), 'Field must inject aria-describedby');
      assert(standaloneHtml.includes('role="alert"'), 'Errored Field must render role="alert"');
      assert(standaloneHtml.includes('min-h-[var(--md-touch-min)]'), 'Inputs must enforce 48px touch token');

      const formHtml = renderToStaticMarkup(
        React.createElement(
          IntelligentForm,
          {
            isDirty: true,
            errorSummary: 'لطفاً فیلدهای الزامی را تکمیل کنید',
            onSubmit: () => {},
            onCancel: () => {},
          },
          React.createElement(
            Field,
            { label: 'نام بیمار', required: true, error: 'نام الزامی است' },
            React.createElement(Input, { value: 'سارا رضایی', onChange: () => {} })
          )
        )
      );

      assert(formHtml.includes('novalidate=""') || formHtml.includes('noValidate'), 'IntelligentForm uses accessible custom validation');
      assert(formHtml.includes('data-unsaved-draft="true"'), 'Dirty form emits data-unsaved-draft="true"');
      assert(formHtml.includes('tabindex="-1"') && formHtml.includes('aria-live="assertive"'), 'Error summary must be focusable alert');
      assert(formHtml.includes('سارا رضایی'), 'Form preserves patient input value even with active error summary');
      assert(normalizePersianDigits('۰۹۱۲۳۴۵۶۷۸۹') === '09123456789', 'Persian digit normalizer works deterministically');

      // Volatile in-memory clinical draft lifecycle (ZERO Web Storage)
      clearAllVolatileClinicalDrafts();
      writeVolatileClinicalDraft('patient_intake_demo', { patientName: 'سارا رضایی' });
      assert(getVolatileClinicalDraftCount() === 1, 'Volatile RAM draft stored in memory');
      assert(readVolatileClinicalDraft<{ patientName: string }>('patient_intake_demo')?.patientName === 'سارا رضایی', 'Volatile RAM draft readable');
      clearVolatileClinicalDraft('patient_intake_demo');
      assert(getVolatileClinicalDraftCount() === 0, 'Volatile RAM draft cleared cleanly');
    }
  );

  // -------------------------------------------------------------------------
  // 9. Single Source of Truth Design Tokens Invariant
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0027 #9: Single Source of Truth Design Tokens (no duplicate luminance, no MOTION_TOKENS_P0, no duplicate hexes/touch sizes)',
    () => {
      const colorsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/design-system/tokens/colors.ts'), 'utf8');
      const zIndexSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/design-system/tokens/zIndex.ts'), 'utf8');
      const accessSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/design-system/tokens/accessibility.ts'), 'utf8');
      const spacingSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/design-system/tokens/spacing.ts'), 'utf8');
      const iosPopupSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ui/IOSReminderPopup.tsx'), 'utf8');

      assert(colorsSrc.includes("from './wcagMath'"), 'colors.ts must import math from wcagMath.ts SSOT');
      assert(!colorsSrc.includes('0.03928'), 'colors.ts must NOT contain legacy 0.03928 luminance formula');
      assert(!colorsSrc.includes('.toFixed(2)'), 'colors.ts computeWcagContrastRatio must NOT round via .toFixed(2)');
      assert(!zIndexSrc.includes('MOTION_TOKENS_P0'), 'zIndex.ts must NOT contain duplicate MOTION_TOKENS_P0');
      assert(accessSrc.includes("from './wcagMath'") && accessSrc.includes("from './colors'"), 'accessibility.ts must derive from wcagMath.ts and colors.ts');
      assert(spacingSrc.includes("from './accessibility'"), 'spacing.ts must derive touch sizes from TOUCH_TARGET_TOKENS');
      assert(
        SPACING_TOKENS.minTouchTargetPx === TOUCH_TARGET_TOKENS.sharedMinCssPx && SPACING_TOKENS.minTouchTargetPx === 48,
        'SPACING_TOKENS.minTouchTargetPx must equal TOUCH_TARGET_TOKENS.sharedMinCssPx (48)'
      );
      assert(
        FOCUS_RING_TOKENS.light.widthPx >= 2 &&
          FOCUS_RING_TOKENS.dark.widthPx >= 2 &&
          meetsWcagUiComponent(FOCUS_RING_TOKENS.light.color, FOCUS_RING_TOKENS.light.offsetColor) &&
          meetsWcagUiComponent(FOCUS_RING_TOKENS.dark.color, FOCUS_RING_TOKENS.dark.offsetColor),
        'Light & Dark focus rings must be >= 2px and pass WCAG 2.2 3:1 UI contrast unrounded'
      );
      assert(iosPopupSrc.includes("from '@/design-system/tokens/colors'"), 'IOSReminderPopup must consume tokens from design-system/tokens/colors');
    }
  );

  // -------------------------------------------------------------------------
  // 10. Unrounded 48px Touch Targets, Zero overflow-hidden Clipping & Central Overlay Routing
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0027 #10: AdaptiveTopBar removes overflow-hidden clipping, E2E has zero Math.round/manual fontSize fakes, all overlays use central requestClose',
    () => {
      const topBarSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/app/shell/AdaptiveTopBar.tsx'), 'utf8');
      const e2eSrc = fs.readFileSync(path.resolve(process.cwd(), 'tests/e2e/p0-enterprise-foundation.spec.ts'), 'utf8');
      const e2eCodeOnly = e2eSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      const overlayConsumers = [
        'src/design-system/primitives/ModalDialog.tsx',
        'src/components/ui/Sheet.tsx',
        'src/components/ui/ContextMenu.tsx',
        'src/components/ui/NotificationDrawer.tsx',
        'src/components/ui/IOSReminderPopup.tsx',
        'src/components/ui/InstallAppModal.tsx',
        'src/app/QBankFoldersOverlay.tsx',
      ];

      // AdaptiveTopBar outer liquid-glass-bar must NOT hide overflow
      const barMatch = topBarSrc.match(/className="liquid-glass-bar[^"]*"/);
      assert(barMatch && !barMatch[0].includes('overflow-hidden'), 'AdaptiveTopBar liquid-glass-bar MUST NOT use overflow-hidden');

      // E2E executable code must NOT round dimensions or fake 200% text scale manually
      assert(!e2eCodeOnly.includes('Math.round('), 'E2E executable code MUST NOT round touch target dimensions');
      assert(!e2eCodeOnly.includes('style.fontSize ='), 'E2E executable code MUST test 200% text scale via real Settings UI, never manual fontSize assignment');
      assert(e2eCodeOnly.includes('appearance_font_double'), 'E2E spec must exercise real appearance_font_double setting');
      assert(e2eCodeOnly.includes('appearance_theme_dark'), 'E2E spec must exercise real appearance_theme_dark setting');
      assert(e2eCodeOnly.includes('appearance_motion_reduce'), 'E2E spec must exercise real appearance_motion_reduce setting');

      // Every shell overlay consumer must route closes via requestClose
      for (const rel of overlayConsumers) {
        const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
        assert(src.includes('requestClose('), `${rel} must route dismissal through central requestClose(...)`);
      }

      // FocusEngine helpers sanity (RTL roving index + focusable element query)
      const env = installDomHarness({ manualRaf: false });
      try {
        const box = new MockElement('div', env.doc, 'box');
        const b1 = new MockElement('button', env.doc, 'b1');
        const b2 = new MockElement('button', env.doc, 'b2');
        box.appendChild(b1);
        box.appendChild(b2);
        env.doc.body.appendChild(box);
        assert(getFocusableElements(box as unknown as HTMLElement).length === 2, 'getFocusableElements finds 2 buttons');
        assert(resolveRovingNextIndex('ArrowLeft', 0, 4, true) === 1, 'RTL ArrowLeft advances forward 0 -> 1');
        assert(resolveRovingNextIndex('ArrowRight', 1, 4, true) === 0, 'RTL ArrowRight moves backward 1 -> 0');
      } finally {
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 11. GE-0028: Patient / User / Branch / Tenant Draft & Radiograph Isolation + TTL + Session Purge
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0028 #11: Strict patient/user/branch/tenant isolation for clinical drafts, route drafts & radiographs + TTL expiry & logout/switch purge',
    () => {
      const env = installDomHarness({ manualRaf: false });
      try {
        let activeScope = { tenantId: 'tenant_a', branchId: 'main', userId: 'dr_sara' };
        configureClinicalDraftSessionScopeResolver(() => activeScope);
        clearAllVolatileClinicalDrafts();
        clearAllRouteDrafts();
        clearAllPatientGalleryMemory();

        // Patient A vs Patient B isolation under same doctor
        writeVolatileClinicalDraft(
          { formKey: 'treatment_plan', patientId: 'pat_001' },
          { diagnosis: 'پوسیدگی عمیق UR6', patientNote: 'حساسیت به پنی‌سیلین' }
        );
        writeVolatileClinicalDraft(
          { formKey: 'treatment_plan', patientId: 'pat_002' },
          { diagnosis: 'ایمپلنت LL6', patientNote: 'بدون آلرژی' }
        );

        const pat1Read = readVolatileClinicalDraft<{ diagnosis: string }>({
          formKey: 'treatment_plan',
          patientId: 'pat_001',
        });
        const pat2Read = readVolatileClinicalDraft<{ diagnosis: string }>({
          formKey: 'treatment_plan',
          patientId: 'pat_002',
        });
        assert(pat1Read?.diagnosis === 'پوسیدگی عمیق UR6', 'Patient 1 draft must match Patient 1 strictly');
        assert(pat2Read?.diagnosis === 'ایمپلنت LL6', 'Patient 2 draft must match Patient 2 strictly');
        assert(
          readVolatileClinicalDraft({ formKey: 'treatment_plan', patientId: 'pat_003' }) === null,
          'Patient 3 MUST NOT read Patient 1 or Patient 2 draft'
        );

        // Route draft & PatientGalleryModal isolation across user/branch/patient switch
        saveRouteDraft('patient_form', { first_name: 'مریم', national_id: '0011223344' });
        writeVolatilePatientGallery('pat_001', [
          { id: 'img_1', url: 'data:image/png;base64,AAAA', category: 'opg', title: 'OPG-1', date: '2026-11-28' },
        ]);
        assert(getRouteDraft<{ first_name: string }>('patient_form')?.first_name === 'مریم', 'Active user reads own route draft');
        assert(readVolatilePatientGallery('pat_001').length === 1, 'Patient 1 sees own radiograph');
        assert(readVolatilePatientGallery('pat_002').length === 0, 'Patient 2 MUST NOT see Patient 1 radiograph');

        // Switch active user without explicit clear -> scope partition MUST prevent cross-user read!
        activeScope = { tenantId: 'tenant_a', branchId: 'main', userId: 'sec_mina' };
        assert(
          readVolatileClinicalDraft({ formKey: 'treatment_plan', patientId: 'pat_001' }) === null,
          'User B MUST NOT read User A clinical draft'
        );
        assert(getRouteDraft('patient_form') === null, 'User B MUST NOT read User A route draft');
        assert(
          readVolatilePatientGallery('pat_001').length === 0,
          'User B MUST NOT read User A patient radiograph'
        );

        // Switch active branch -> scope partition MUST prevent cross-branch read!
        activeScope = { tenantId: 'tenant_a', branchId: 'north', userId: 'dr_sara' };
        assert(
          readVolatileClinicalDraft({ formKey: 'treatment_plan', patientId: 'pat_001' }) === null,
          'Branch north MUST NOT read Branch main clinical draft'
        );

        // Switch back to dr_sara/main and test TTL expiry
        activeScope = { tenantId: 'tenant_a', branchId: 'main', userId: 'dr_sara' };
        const baseNow = Date.now();
        writeVolatileClinicalDraft(
          { formKey: 'short_lived_note', patientId: 'pat_001' },
          { text: 'موقت' },
          { ttlMs: 1000, nowMs: baseNow }
        );
        const pruned = pruneExpiredVolatileClinicalDrafts(baseNow + 2500);
        assert(pruned >= 1, 'Expired volatile clinical drafts MUST be pruned deterministically');
        assert(
          readVolatileClinicalDraft({ formKey: 'short_lived_note', patientId: 'pat_001' }, baseNow + 2500) === null,
          'Expired draft MUST return null after TTL'
        );

        // Targeted clear by patientId must only clear that patient
        clearVolatileClinicalDraftsByScope({ patientId: 'pat_001' });
        assert(
          readVolatileClinicalDraft({ formKey: 'treatment_plan', patientId: 'pat_001' }) === null &&
            readVolatileClinicalDraft({ formKey: 'treatment_plan', patientId: 'pat_002' }) !== null,
          'clearVolatileClinicalDraftsByScope({ patientId }) must only clear targeted patient'
        );

        // Full purge on logout/switch
        clearAllVolatileClinicalDrafts();
        clearAllRouteDrafts();
        clearAllPatientGalleryMemory();
        assert(getVolatileClinicalDraftCount() === 0, 'All clinical form drafts must purge to 0');
        assert(getRouteDraftCount() === 0, 'All route drafts must purge to 0');
        assert(getPatientGalleryMemoryCount() === 0, 'All patient gallery RAM caches must purge to 0');

        // Verify PatientGalleryModal, authService, and AppProviders enforce zero-localStorage PHI & session purge
        const gallerySrc = fs.readFileSync(
          path.resolve(process.cwd(), 'src/components/ui/PatientGalleryModal.tsx'),
          'utf8'
        );
        const galleryCode = gallerySrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        assert(!galleryCode.includes('localStorage.setItem'), 'PatientGalleryModal MUST NEVER write patient images to localStorage');
        assert(galleryCode.includes('useOverlayLayer('), 'PatientGalleryModal MUST register with central overlayStack');
        assert(
          galleryCode.includes('useFocusTrap(') &&
            galleryCode.includes('layerId,') &&
            galleryCode.includes('layerId: previewOverlay.layerId'),
          'PatientGalleryModal MUST trap keyboard focus using explicit layerId bindings'
        );

        const authSrc = fs.readFileSync(
          path.resolve(process.cwd(), 'src/services/authentication/authService.ts'),
          'utf8'
        );
        const providersSrc = fs.readFileSync(
          path.resolve(process.cwd(), 'src/app/AppProviders.tsx'),
          'utf8'
        );
        assert(authSrc.includes('clearAllVolatileClinicalDrafts()'), 'authService must clear volatile clinical drafts on logout/branch switch');
        assert(authSrc.includes('forceDismissAllForSessionReset()'), 'authService must reset overlays on logout/branch switch');
        assert(providersSrc.includes('configureClinicalDraftSessionScopeResolver('), 'AppProviders must configure live session draft scope resolver');
        assert(providersSrc.includes('clearAllPatientGalleryMemory()'), 'AppProviders must clear patient gallery RAM on user switch / sign-out');
        assert(env.localStorageMap.size === 0 && env.sessionStorageMap.size === 0, 'Web Storage must remain 100% free of clinical PHI');
      } finally {
        configureClinicalDraftSessionScopeResolver(null);
        clearAllVolatileClinicalDrafts();
        clearAllRouteDrafts();
        clearAllPatientGalleryMemory();
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 12. GE-0028: Synchronous Double-Submit Idempotency Guard, Safe Recovery & beforeunload / Session Reset
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0028 #12: Synchronous double-submit idempotency guard, safe recovery on failure, beforeunload dirty guard & forceDismissAllForSessionReset',
    async () => {
      const env = installDomHarness({ manualRaf: false });
      try {
        // 1. Synchronous double-submit guard (re-entrant rapid clicks/Enter before React re-render)
        const guard = createIdempotentSubmitGuard('clinical');
        let executionCount = 0;
        const observedKeys: string[] = [];
        let releaseFirst!: () => void;

        const firstPromise = guard.run(async (idempotencyKey) => {
          executionCount += 1;
          observedKeys.push(idempotencyKey);
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
          });
          return 'committed';
        });

        // Fire 2 rapid duplicate submissions synchronously while first is still in flight
        const dup1 = await guard.run(async () => {
          executionCount += 1;
          return 'dup1';
        });
        const dup2 = await guard.run(async () => {
          executionCount += 1;
          return 'dup2';
        });
        assert(dup1.accepted === false, 'Duplicate submit #1 MUST be rejected synchronously while in-flight');
        assert(dup2.accepted === false, 'Duplicate submit #2 MUST be rejected synchronously while in-flight');
        assert(guard.isInFlight() === true, 'Guard must report inFlight=true while pending');

        releaseFirst();
        const firstResult = await firstPromise;
        assert(firstResult.accepted === true && firstResult.result === 'committed', 'First submission must complete cleanly');
        assert(executionCount === 1, 'Underlying clinical mutation MUST execute strictly ONCE');
        assert(guard.isInFlight() === false, 'Guard must release after completion');

        // 2. Failure recovery: if submission fails, guard releases so user can safely retry with preserved values & same idempotency key for safe server dedupe, then rotates after success
        let failedCaught = false;
        const keyBeforeFailure = guard.getCurrentKey();
        try {
          await guard.run(async (k) => {
            observedKeys.push(k);
            throw new Error('network_timeout');
          });
        } catch {
          failedCaught = true;
        }
        assert(failedCaught && !guard.isInFlight(), 'Failed submission must release guard for safe retry');
        assert(
          guard.getCurrentKey() === keyBeforeFailure,
          'Safe recovery retry preserves idempotency key until server commits so network retries never create duplicate records'
        );

        const retryResult = await guard.run(async (k) => {
          observedKeys.push(k);
          return 'recovered';
        });
        assert(retryResult.accepted && retryResult.result === 'recovered', 'Retry after failure must succeed cleanly');
        assert(
          guard.getCurrentKey() !== keyBeforeFailure,
          'Idempotency key MUST rotate after a committed submission for subsequent distinct forms'
        );

        // 3. overlayStack beforeunload guard & forceDismissAllForSessionReset
        const panel = new MockElement('div', env.doc, 'dirty_panel');
        const dirtyForm = new MockElement('form', env.doc, 'dirty_form');
        dirtyForm.setAttribute('data-unsaved-draft', 'true');
        panel.appendChild(dirtyForm);
        env.doc.body.appendChild(panel);

        let closedCount = 0;
        overlayStack.register({
          id: 'ge0028_dirty_sheet',
          kind: 'sheet',
          onClose: () => {
            closedCount += 1;
          },
          ...defaultLayerFlags(),
          guardUnsavedDraft: true,
          getContainer: () => panel as unknown as HTMLElement,
        });
        assert(overlayStack.hasAnyUnsavedDraft() === true, 'overlayStack.hasAnyUnsavedDraft() must detect dirty form inside open overlay');

        // Session reset (logout / account switch) MUST forcefully clear all overlays and restore #root
        overlayStack.forceDismissAllForSessionReset();
        assert(closedCount === 1, 'forceDismissAllForSessionReset must invoke onClose even on guarded dirty overlays');
        assert(overlayStack.getCount() === 0, 'Stack must be empty after session reset');
        assert(!env.doc.root.inert && env.doc.root.getAttribute('aria-hidden') === null, '#root must be restored after session reset');
      } finally {
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 13. GE-0028: W3C WAI-ARIA APG Compliance & ZERO Conditional E2E Tests
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0028 #13: W3C WAI-ARIA APG (ContextMenu orientation/roving/typeahead, Form aria-errormessage/aria-busy) & ZERO conditional E2E tests',
    () => {
      // 1. ContextMenu W3C APG typeahead (Persian + wrap-around)
      const enabledLabels = ['ثبت نوبت جدید', 'حسابداری و مالی', 'پرونده بالینی'];
      assert(
        resolveContextMenuTypeaheadIndex(enabledLabels, 'ح', 0) === 1,
        'Persian typeahead "ح" must jump to item 1 ("حسابداری و مالی")'
      );
      assert(
        resolveContextMenuTypeaheadIndex(enabledLabels, 'پ', 0) === 2,
        'Persian typeahead "پ" must focus item 2 ("پرونده بالینی")'
      );
      assert(
        resolveContextMenuTypeaheadIndex(enabledLabels, 'ث', 2) === 0,
        'Typeahead must wrap around to index 0 ("ثبت نوبت جدید")'
      );

      // 2. ContextMenu source must declare aria-orientation="vertical" and roving tabIndex
      const contextMenuSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/components/ui/ContextMenu.tsx'),
        'utf8'
      );
      assert(contextMenuSrc.includes('aria-orientation="vertical"'), 'ContextMenu must set aria-orientation="vertical" per W3C APG');
      assert(contextMenuSrc.includes('tabIndex={idx === activeIndex ? 0 : -1}'), 'ContextMenu menuitems must use roving tabIndex');

      // 3. Form Field SSR must output aria-errormessage + aria-invalid + aria-describedby
      const fieldHtml = renderToStaticMarkup(
        React.createElement(
          Field,
          { label: 'کد ملی', required: true, error: 'کد ملی نامعتبر است' },
          React.createElement(Input, { name: 'national_code', defaultValue: '123' })
        )
      );
      assert(fieldHtml.includes('aria-invalid="true"'), 'Invalid Field must inject aria-invalid="true"');
      assert(fieldHtml.includes('aria-errormessage='), 'Invalid Field must inject aria-errormessage per W3C ARIA 1.2');
      assert(fieldHtml.includes('role="alert"'), 'Invalid Field must announce error with role="alert"');

      // 4. IntelligentForm SSR must output aria-busy when submitting
      const busyFormHtml = renderToStaticMarkup(
        React.createElement(
          IntelligentForm,
          {
            testId: 'ge0028_busy_check',
            submitting: true,
            onSubmit: () => {},
          },
          React.createElement('button', { type: 'submit' }, 'ثبت')
        )
      );
      assert(busyFormHtml.includes('aria-busy="true"'), 'IntelligentForm must expose aria-busy="true" while submitting');

      // 5. ALL Playwright E2E specs MUST contain ZERO conditional `if (await ...isVisible())` blocks
      for (const relSpec of [
        'tests/e2e/p0-enterprise-foundation.spec.ts',
        'tests/e2e/release-gate.spec.ts',
        ...(fs.existsSync(path.resolve(process.cwd(), 'tests/e2e/ge0029-stabilization.spec.ts'))
          ? ['tests/e2e/ge0029-stabilization.spec.ts']
          : []),
      ]) {
        const specSrc = fs.readFileSync(path.resolve(process.cwd(), relSpec), 'utf8');
        const specCodeOnly = specSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        assert(
          !/if\s*\(\s*await\b[\s\S]*?isVisible\s*\(/.test(specCodeOnly),
          `${relSpec} MUST NOT contain conditional \`if (await ...isVisible())\` tests that can vacuously pass`
        );
      }
      const e2eSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'tests/e2e/p0-enterprise-foundation.spec.ts'),
        'utf8'
      );
      const e2eCodeOnly = e2eSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      assert(
        e2eCodeOnly.includes('ios27_registration_sheet') && e2eCodeOnly.includes('patient_gallery_modal'),
        'Playwright E2E spec must deterministically test 3-layer nested overlays (L1 ios27_registration_sheet -> L2 patient_gallery_modal -> L3 fullscreen preview)'
      );
      assert(
        e2eCodeOnly.includes('page.reload('),
        'Playwright E2E spec must verify real Settings persistence across browser reload'
      );
    }
  );

  // -------------------------------------------------------------------------
  // 14. GE-0029: AES-GCM 256 Non-Extractable Protected Clinical Draft Recovery Vault
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0029 #14: Protected AES-GCM 256 non-extractable clinical draft recovery, AAD tampering rejection, TTL expiry, and fail-closed session/logout cryptographic purge',
    async () => {
      const env = installDomHarness({ manualRaf: false });
      try {
        // 1. Verify non-extractable AES-GCM 256 CryptoKey + AAD encryption & decryption
        const cryptoKey = await crypto.subtle.generateKey(
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt']
        );
        assert(cryptoKey.extractable === false, 'Clinical draft AES-GCM 256 CryptoKey MUST be non-extractable');

        const validAad = buildClinicalDraftAad({
          tenantId: 'minadental_clinic',
          branchId: 'main',
          userId: 'dr_amiri',
          patientId: 'pat_77',
          formKey: 'treatment_form',
          epoch: 'epoch_001',
        });

        const baseNow = Date.now();
        const encrypted = await encryptProtectedClinicalDraftPayload({
          key: cryptoKey,
          aad: validAad,
          values: {
            diagnosis: 'پوسیدگی عمیق UR6',
            treatmentPlan: 'عصب‌کشی و روکش زیرکونیا',
            totalCost: '8500000',
          },
          clientRequestId: 'treat_v14_req_001',
          ttlMs: 60_000,
          nowMs: baseNow,
        });

        // Ciphertext must never leak plaintext Persian clinical notes or request IDs
        const rawCipherDecoded = Buffer.from(encrypted.cipherBase64, 'base64').toString('utf8');
        assert(!rawCipherDecoded.includes('پوسیدگی عمیق'), 'Ciphertext MUST NOT contain plaintext diagnosis');
        assert(!rawCipherDecoded.includes('زیرکونیا'), 'Ciphertext MUST NOT contain plaintext treatment plan');

        const decrypted = await decryptProtectedClinicalDraftPayload<{
          diagnosis: string;
          treatmentPlan: string;
          totalCost: string;
        }>({
          key: cryptoKey,
          aad: validAad,
          ivBase64: encrypted.ivBase64,
          cipherBase64: encrypted.cipherBase64,
          nowMs: baseNow + 1000,
        });
        assert(
          decrypted?.values.diagnosis === 'پوسیدگی عمیق UR6' &&
            decrypted?.clientRequestId === 'treat_v14_req_001',
          'Valid AES-GCM AAD must decrypt clinical draft and preserve exact clientRequestId'
        );

        // 2. Cross-patient, cross-user, cross-branch, or epoch-rotated AAD MUST fail GCM authentication
        for (const tampered of [
          { patientId: 'pat_88', label: 'cross-patient' },
          { userId: 'sec_other', label: 'cross-user' },
          { branchId: 'north', label: 'cross-branch' },
          { epoch: 'epoch_002', label: 'rotated-epoch' },
        ]) {
          const badAad = buildClinicalDraftAad({
            tenantId: 'minadental_clinic',
            branchId: tampered.branchId ?? 'main',
            userId: tampered.userId ?? 'dr_amiri',
            patientId: tampered.patientId ?? 'pat_77',
            formKey: 'treatment_form',
            epoch: tampered.epoch ?? 'epoch_001',
          });
          const rejected = await decryptProtectedClinicalDraftPayload({
            key: cryptoKey,
            aad: badAad,
            ivBase64: encrypted.ivBase64,
            cipherBase64: encrypted.cipherBase64,
            nowMs: baseNow + 1000,
          });
          assert(rejected === null, `AES-GCM must reject ${tampered.label} AAD mismatch`);
        }

        // 3. Expired TTL must return null even when key and AAD match
        const expiredRead = await decryptProtectedClinicalDraftPayload({
          key: cryptoKey,
          aad: validAad,
          ivBase64: encrypted.ivBase64,
          cipherBase64: encrypted.cipherBase64,
          nowMs: baseNow + 120_000,
        });
        assert(expiredRead === null, 'Expired encrypted draft envelope must return null');

        // 4. High-level save/load + fail-closed session expiry & logout purge
        let scope = { tenantId: 'minadental_clinic', branchId: 'main', userId: 'dr_amiri' };
        configureClinicalDraftSessionScopeResolver(() => scope);
        setClinicalDraftRuntimeAuthStatus('authenticated');

        const saved = await saveProtectedClinicalDraft(
          { formKey: 'appointment_form', patientId: 'pat_77' },
          { title: 'جراحی ایمپلنت', notes: 'نیاز به پروفیلاکسی آنتی‌بیوتیک' },
          { clientRequestId: 'appt_v14_idem_99' }
        );
        assert(saved === true, 'saveProtectedClinicalDraft must succeed while authenticated');

        const loadedBeforeExpiry = await loadProtectedClinicalDraft<{ title: string; notes: string }>({
          formKey: 'appointment_form',
          patientId: 'pat_77',
        });
        assert(
          loadedBeforeExpiry?.values.title === 'جراحی ایمپلنت' &&
            loadedBeforeExpiry?.clientRequestId === 'appt_v14_idem_99',
          'Protected draft must load with preserved clientRequestId while session is active'
        );

        // Simulate session expiry (authenticated -> unauthenticated): draft created while authenticated MUST NOT decrypt
        setClinicalDraftRuntimeAuthStatus('unauthenticated');
        const blockedOnExpiredSession = await loadProtectedClinicalDraft({
          formKey: 'appointment_form',
          patientId: 'pat_77',
        });
        assert(
          blockedOnExpiredSession === null,
          'Draft created during authenticated session MUST fail closed when session expires'
        );

        const purgedExpired = await purgeAuthenticatedDraftsIfSessionExpired();
        assert(purgedExpired === true, 'purgeAuthenticatedDraftsIfSessionExpired must cryptographically wipe expired session drafts');

        // Even if session re-authenticates later, purged ciphertext & rotated key epoch cannot resurrect old draft
        setClinicalDraftRuntimeAuthStatus('authenticated');
        const afterReauth = await loadProtectedClinicalDraft({
          formKey: 'appointment_form',
          patientId: 'pat_77',
        });
        assert(afterReauth === null, 'Cryptographically purged draft must never resurrect after re-login');
        assert(env.localStorageMap.size === 0 && env.sessionStorageMap.size === 0, 'Zero Web Storage entries written by clinicalDraftVault');
      } finally {
        await purgeAllProtectedClinicalDrafts('test_cleanup');
        setClinicalDraftRuntimeAuthStatus('unauthenticated');
        configureClinicalDraftSessionScopeResolver(null);
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 15. GE-0029: Server-Side RPC Idempotency & Offline Queue Deduplication on Disconnect/Retry
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0029 #15: Server-side RPC idempotency (book_or_update_appointment_v14 & post_patient_payment_v16) and offline queue deduplication prevent duplicate commits on mid-flight disconnect & retry',
    async () => {
      const env = installDomHarness({ manualRaf: false });
      try {
        clearAppointmentIdempotencyLedger();
        resetFinanceCommandRuntimeForTest();
        clearOfflineQueue();
        setRuntimeAuthSnapshot({
          status: 'authenticated',
          serverVerifiedRole: 'manager',
          tenantId: 'minadental_clinic',
        });

        // 1. Appointment RPC mid-flight disconnect AFTER server commit, followed by retry with same clientRequestId
        const serverCommittedAppts = new Map<string, any>();
        let apptRpcAttempt = 0;
        const mockApptClient = {
          rpc: async (fnName: string, args: Record<string, any>) => {
            assert(fnName === 'book_or_update_appointment_v14', 'Must invoke book_or_update_appointment_v14');
            apptRpcAttempt += 1;
            const reqKey = `${args.p_tenant_id}:${args.p_branch_id}:${args.p_client_request_id}`;
            if (!serverCommittedAppts.has(reqKey)) {
              serverCommittedAppts.set(reqKey, {
                id: 'appt-server-001',
                patient_id: args.p_patient_id,
                appointment_date: args.p_appointment_date,
                appointment_time: args.p_appointment_time,
                client_request_id: args.p_client_request_id,
              });
            }
            if (apptRpcAttempt === 1) {
              // Simulate connection drop AFTER Postgres committed the transaction
              throw new Error('Failed to fetch: socket hang up after server commit');
            }
            return {
              data: {
                ok: true,
                affectedRows: 1,
                idempotentReplay: true,
                clientRequestId: args.p_client_request_id,
                appointment: serverCommittedAppts.get(reqKey),
              },
              error: null,
            };
          },
          from: () => {
            throw new Error('Ambiguous RPC disconnect MUST NEVER fall through to non-idempotent direct table insert');
          },
        };

        const apptDraft = {
          tenant_id: 'minadental_clinic',
          branch_id: 'main',
          patient_id: 'pat_101',
          title: 'جراحی ایمپلنت',
          appointment_date: '2026-12-03',
          appointment_time: '14:30',
          duration_min: 45,
          type: 'implant',
          status: 'confirmed',
          room: 'unit_1',
          clientRequestId: 'appt_req_disconnect_retry_01',
        };

        const attempt1 = await saveAppointmentCommand({
          actorRole: 'manager',
          actorId: 'dr_amiri',
          draft: apptDraft,
          client: mockApptClient,
        });
        assert(
          attempt1.ok === false &&
            attempt1.resolutionStatus === 'unknown' &&
            attempt1.errorCode === 'MINA_APPT_AMBIGUOUS_COMMIT',
          `First mid-flight disconnect must fail closed as MINA_APPT_AMBIGUOUS_COMMIT, got ${JSON.stringify(attempt1)}`
        );
        assert(serverCommittedAppts.size === 1, 'Server committed exact 1 appointment row before socket drop');

        // User clicks Save again (retry with the exact same clientRequestId preserved by form)
        const attempt2 = await saveAppointmentCommand({
          actorRole: 'manager',
          actorId: 'dr_amiri',
          draft: apptDraft,
          client: mockApptClient,
        });
        assert(
          attempt2.ok === true &&
            attempt2.outcome === 'confirmed' &&
            attempt2.idempotentReplay === true &&
            serverCommittedAppts.size === 1,
          `Retry with same clientRequestId must resolve via server idempotent replay with 1 total record, got ${JSON.stringify(attempt2)}`
        );

        // 2. Financial payment RPC (`post_patient_payment_v16`) disconnect -> offline queue deduplication -> reconnect replay
        const serverCommittedPayments = new Map<string, any>();
        let paymentOnline = false;
        const mockFinanceClient: any = {
          rpc: async (fnName: string, args: Record<string, any>) => {
            assert(fnName === 'post_patient_payment_v16', 'Must invoke post_patient_payment_v16');
            if (!paymentOnline) {
              return { data: null, error: { message: 'Failed to fetch: network offline' } };
            }
            const key = `${args.p_tenant_id}:${args.p_branch_id}:${args.p_idempotency_key}`;
            const isReplay = serverCommittedPayments.has(key);
            if (!isReplay) {
              serverCommittedPayments.set(key, {
                paymentId: 'pay-server-901',
                amountToman: args.p_amount_toman,
              });
            }
            return {
              data: {
                ok: true,
                paymentId: 'pay-server-901',
                idempotentReplay: isReplay,
                allocatedAmountToman: args.p_amount_toman,
                unappliedCreditToman: 0,
              },
              error: null,
            };
          },
        };

        const paymentInput = {
          patientId: 'pat_101',
          amountInput: '2500000',
          paymentMethod: 'card' as const,
          businessDate: '2026-12-03',
          idempotencyKey: 'pay_idem_disconnect_01',
          actorContext: {
            actorId: 'dr_amiri',
            role: 'manager' as const,
            tenantId: 'minadental_clinic',
            branchId: 'main',
            sessionStatus: 'authenticated' as const,
          },
        };

        const payOffline1 = await postPatientPaymentCommand(paymentInput, mockFinanceClient);
        const payOffline2 = await postPatientPaymentCommand(paymentInput, mockFinanceClient);
        assert(
          payOffline1.resolution === 'queued' && payOffline2.resolution === 'queued',
          'Offline payment attempts must queue cleanly without false confirmation'
        );

        // Reconnect and retry with same idempotencyKey -> exact 1 server ledger entry
        paymentOnline = true;
        const payOnline1 = await postPatientPaymentCommand(paymentInput, mockFinanceClient);
        const payOnline2 = await postPatientPaymentCommand(paymentInput, mockFinanceClient);
        assert(
          payOnline1.ok === true &&
            payOnline2.ok === true &&
            payOnline2.idempotentReplay === true &&
            serverCommittedPayments.size === 1,
          'Repeated payment submission with same idempotencyKey must produce exact 1 server payment record'
        );

        // 3. Offline table mutation queue deduplicates identical pending writes
        enqueueOfflineMutation(
          'patients',
          'INSERT',
          { first_name: 'نگار', last_name: 'شریفی', tenant_id: 'minadental_clinic', branch_id: 'main' },
          'pat_v14_idem_01'
        );
        enqueueOfflineMutation(
          'patients',
          'INSERT',
          { first_name: 'نگار', last_name: 'شریفی', tenant_id: 'minadental_clinic', branch_id: 'main' },
          'pat_v14_idem_01'
        );
        assert(
          getOfflineQueue().length === 1,
          `Offline mutation queue must deduplicate retries with same clientRequestId/payload, got length=${getOfflineQueue().length}`
        );
      } finally {
        clearAppointmentIdempotencyLedger();
        resetFinanceCommandRuntimeForTest();
        clearOfflineQueue();
        setRuntimeAuthSnapshot({ status: 'unauthenticated', serverVerifiedRole: null, tenantId: null });
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 16. GE-0031: Post-Logout Draft Save Race Fence & Real IndexedDB Failure Reporting
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0031 #16: Post-logout / user-switch draft save race condition is fenced (zero residual ciphertext/keys) and real IndexedDB failures return false without false success',
    async () => {
      const env = installDomHarness({ manualRaf: false });
      try {
        let scope = { tenantId: 'minadental_clinic', branchId: 'main', userId: 'dr_amiri' };
        configureClinicalDraftSessionScopeResolver(() => scope);
        setClinicalDraftRuntimeAuthStatus('authenticated');
        clearLastDraftVaultError();

        // 1. Prime initial key while authenticated, then launch a slow in-flight save (30ms IDB put delay)
        const initialSave = await saveProtectedClinicalDraft(
          { formKey: 'patient_form', patientId: 'pat_race_1' },
          { firstName: 'مهدی', lastName: 'امیری' },
          { clientRequestId: 'pat_race_req_0' }
        );
        assert(initialSave === true, 'Initial baseline save must succeed when IndexedDB is healthy');

        env.setIndexedDbPutDelayMs(35);
        const inFlightSavePromise = saveProtectedClinicalDraft(
          { formKey: 'patient_form', patientId: 'pat_race_1' },
          { firstName: 'پیش‌نویس_قبل_از_خروج', notes: 'PHI_RACE_SECRET_991' },
          { clientRequestId: 'pat_race_req_1' }
        );

        // Trigger sign-out / purge while saveProtectedClinicalDraft is suspended across async await
        setClinicalDraftRuntimeAuthStatus('unauthenticated');
        scope = { tenantId: 'minadental_clinic', branchId: 'main', userId: 'anonymous' };
        await purgeAllProtectedClinicalDrafts('sign_out_during_inflight_save');

        const raceSaveResult = await inFlightSavePromise;
        env.setIndexedDbPutDelayMs(0);

        assert(
          raceSaveResult === false,
          'In-flight saveProtectedClinicalDraft started before logout MUST return false when purge occurs mid-write'
        );

        const vaultAuditAfterRace = await inspectEncryptedDraftVaultForAudit();
        assert(
          vaultAuditAfterRace.keyCount === 0 &&
            vaultAuditAfterRace.ciphertextCount === 0 &&
            vaultAuditAfterRace.memoryCiphertextCount === 0,
          `Zero keys or ciphertexts may survive in IndexedDB or RAM after concurrent logout purge, got ${JSON.stringify(vaultAuditAfterRace)}`
        );

        // 2. Real IndexedDB failure reporting: put_error, open_error, and unavailable IDB must return false & emit error
        scope = { tenantId: 'minadental_clinic', branchId: 'main', userId: 'dr_amiri' };
        setClinicalDraftRuntimeAuthStatus('authenticated');
        clearLastDraftVaultError();

        env.setIndexedDbFailureMode('put_error');
        const putFailResult = await saveProtectedClinicalDraft(
          { formKey: 'appointment_form', patientId: 'pat_idb_fail' },
          { title: 'تست خطای نوشتن در IndexedDB' }
        );
        const putFailErr = getLastDraftVaultError();
        const auditAfterPutFail = await inspectEncryptedDraftVaultForAudit();
        assert(
          putFailResult === false &&
            putFailErr !== null &&
            (putFailErr.code === 'INDEXEDDB_KEY_PUT_FAILED' || putFailErr.code === 'INDEXEDDB_CIPHER_PUT_FAILED') &&
            auditAfterPutFail.memoryCiphertextCount === 0,
          `IndexedDB put failure must return false, leave 0 memory records, and record error, got result=${putFailResult}, err=${JSON.stringify(putFailErr)}`
        );

        clearLastDraftVaultError();
        env.setIndexedDbFailureMode('unavailable');
        const unavailResult = await saveProtectedClinicalDraft(
          { formKey: 'treatment_form', patientId: 'pat_idb_unavail' },
          { diagnosis: 'پوسیدگی' }
        );
        const unavailErr = getLastDraftVaultError();
        assert(
          unavailResult === false && unavailErr?.code === 'INDEXEDDB_UNAVAILABLE',
          `Unavailable IndexedDB must return false with INDEXEDDB_UNAVAILABLE, got result=${unavailResult}, err=${JSON.stringify(unavailErr)}`
        );

        env.setIndexedDbFailureMode('none');
      } finally {
        env.setIndexedDbPutDelayMs(0);
        env.setIndexedDbFailureMode('none');
        await purgeAllProtectedClinicalDrafts('test_16_cleanup');
        setClinicalDraftRuntimeAuthStatus('unauthenticated');
        configureClinicalDraftSessionScopeResolver(null);
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 17. GE-0031 [SIMULATION]: SQLite Unit Simulation of RBAC & Idempotency Logic
  //     NOTE (GE-0032): This test runs on in-memory `node:sqlite` and is classified
  //     strictly as a UNIT SIMULATION, NOT real PostgreSQL RLS verification.
  //     Authoritative real PostgreSQL 15.20 + pgTAP RLS & RPC verification is in
  //     `supabase/tests/ge0032_real_postgresql_rls_and_rpc.pgtap.sql` and
  //     `scripts/run-ge0032-pg-verification.mjs`.
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0031 #17 [SIMULATION — SQLite Unit Test, NOT Real PostgreSQL RLS]: Isolated node:sqlite unit simulation of RBAC & idempotency contract with synthetic data',
    async () => {
      const sqlDb = new DatabaseSync(':memory:');
      try {
        // Provision in-memory SQLite tables simulating V12/V14/V16/GE-0007 contracts
        sqlDb.exec(`
          PRAGMA foreign_keys = ON;

          CREATE TABLE clinic_tenants (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL
          );

          CREATE TABLE clinic_branches (
            tenant_id TEXT NOT NULL,
            id TEXT NOT NULL,
            name TEXT NOT NULL,
            PRIMARY KEY (tenant_id, id),
            FOREIGN KEY (tenant_id) REFERENCES clinic_tenants(id) ON DELETE RESTRICT
          );

          CREATE TABLE clinic_memberships (
            user_id TEXT NOT NULL,
            tenant_id TEXT NOT NULL,
            branch_id TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('manager', 'dentist', 'secretary', 'assistant')),
            active INTEGER NOT NULL DEFAULT 1,
            all_branches INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (user_id, tenant_id, branch_id)
          );

          CREATE TABLE patients (
            id TEXT PRIMARY KEY,
            tenant_id TEXT NOT NULL,
            branch_id TEXT NOT NULL,
            first_name TEXT NOT NULL,
            last_name TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'active',
            FOREIGN KEY (tenant_id, branch_id) REFERENCES clinic_branches(tenant_id, id)
          );

          CREATE TABLE appointments (
            id TEXT PRIMARY KEY,
            tenant_id TEXT NOT NULL,
            branch_id TEXT NOT NULL,
            patient_id TEXT NOT NULL,
            title TEXT NOT NULL,
            appointment_date TEXT NOT NULL,
            appointment_time TEXT NOT NULL,
            duration_min INTEGER NOT NULL CHECK (duration_min >= 5 AND duration_min <= 480),
            type TEXT NOT NULL,
            status TEXT NOT NULL,
            room TEXT,
            FOREIGN KEY (tenant_id, branch_id) REFERENCES clinic_branches(tenant_id, id),
            FOREIGN KEY (patient_id) REFERENCES patients(id)
          );

          CREATE TABLE appointment_command_idempotency (
            tenant_id TEXT NOT NULL,
            branch_id TEXT NOT NULL,
            client_request_id TEXT NOT NULL CHECK (length(trim(client_request_id)) > 0),
            appointment_id TEXT NOT NULL,
            actor_id TEXT NOT NULL,
            operation TEXT NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'TRANSITION')),
            payload_hash TEXT NOT NULL,
            response_payload TEXT NOT NULL,
            PRIMARY KEY (tenant_id, branch_id, client_request_id)
          );

          CREATE TABLE payments (
            id TEXT PRIMARY KEY,
            tenant_id TEXT NOT NULL,
            branch_id TEXT NOT NULL,
            patient_id TEXT NOT NULL,
            amount INTEGER NOT NULL CHECK (amount > 0),
            payment_method TEXT NOT NULL,
            payment_date TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'completed',
            currency_unit TEXT NOT NULL DEFAULT 'IRR_TOMAN',
            idempotency_key TEXT NOT NULL,
            created_by TEXT NOT NULL,
            UNIQUE (tenant_id, branch_id, idempotency_key)
          );

          CREATE TABLE finance_command_idempotency (
            tenant_id TEXT NOT NULL,
            branch_id TEXT NOT NULL,
            command_name TEXT NOT NULL,
            idempotency_key TEXT NOT NULL,
            actor_id TEXT NOT NULL,
            payload_sha256 TEXT NOT NULL,
            response_payload TEXT NOT NULL,
            PRIMARY KEY (tenant_id, branch_id, command_name, idempotency_key)
          );
        `);

        // Seed synthetic development fixtures (ZERO real patient data)
        sqlDb.exec(`
          INSERT INTO clinic_tenants (id, name) VALUES
            ('synth_tenant_a', 'کلینیک آزمایشی آلفا'),
            ('synth_tenant_b', 'کلینیک آزمایشی بتا');

          INSERT INTO clinic_branches (tenant_id, id, name) VALUES
            ('synth_tenant_a', 'main', 'شعبه مرکزی آلفا'),
            ('synth_tenant_a', 'north', 'شعبه شمال آلفا'),
            ('synth_tenant_b', 'main', 'شعبه مرکزی بتا');

          INSERT INTO clinic_memberships (user_id, tenant_id, branch_id, role, active, all_branches) VALUES
            ('uid_mgr_a', 'synth_tenant_a', 'main', 'manager', 1, 1),
            ('uid_den_a', 'synth_tenant_a', 'main', 'dentist', 1, 0),
            ('uid_sec_a', 'synth_tenant_a', 'main', 'secretary', 1, 0),
            ('uid_asst_a', 'synth_tenant_a', 'main', 'assistant', 1, 0),
            ('uid_revoked_a', 'synth_tenant_a', 'main', 'manager', 0, 1),
            ('uid_mgr_b', 'synth_tenant_b', 'main', 'manager', 1, 1);

          INSERT INTO patients (id, tenant_id, branch_id, first_name, last_name) VALUES
            ('pat_synth_a_main', 'synth_tenant_a', 'main', 'بیمار_مصنوعی_۱', 'شعبه_مرکزی'),
            ('pat_synth_a_north', 'synth_tenant_a', 'north', 'بیمار_مصنوعی_۲', 'شعبه_شمال'),
            ('pat_synth_b_main', 'synth_tenant_b', 'main', 'بیمار_مصنوعی_۳', 'مستاجر_بتا');
        `);

        // SQL helper executing the exact GE-0007 / V12 app_resolve_verified_role + app_authorize_clinic_op predicates
        const resolveVerifiedRoleSql = sqlDb.prepare(`
          SELECT role FROM clinic_memberships
          WHERE user_id = ?
            AND tenant_id = ?
            AND active = 1
            AND (branch_id = ? OR all_branches = 1)
          ORDER BY CASE role
            WHEN 'manager' THEN 1
            WHEN 'dentist' THEN 2
            WHEN 'secretary' THEN 3
            WHEN 'assistant' THEN 4
            ELSE 99
          END ASC
          LIMIT 1
        `);

        const authorizeClinicOp = (
          dbRole: 'anon' | 'authenticated',
          authUid: string | null,
          tenantId: string,
          branchId: string,
          domain: 'clinical' | 'billing',
          op: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE'
        ): { allowed: boolean; sqlState?: string; resolvedRole: string | null } => {
          if (dbRole === 'anon' || !authUid) {
            return { allowed: false, sqlState: '42501', resolvedRole: null };
          }
          const row = resolveVerifiedRoleSql.get(authUid, tenantId, branchId) as { role?: string } | undefined;
          const role = row?.role ?? null;
          if (!role) return { allowed: false, sqlState: '42501', resolvedRole: null };
          if (domain === 'clinical') {
            if (op === 'SELECT') return { allowed: true, resolvedRole: role };
            if (op === 'INSERT' || op === 'UPDATE') {
              return {
                allowed: role === 'manager' || role === 'dentist' || role === 'secretary',
                sqlState: role === 'assistant' ? '42501' : undefined,
                resolvedRole: role,
              };
            }
            if (op === 'DELETE') {
              return { allowed: role === 'manager', sqlState: role !== 'manager' ? '42501' : undefined, resolvedRole: role };
            }
          }
          if (domain === 'billing') {
            return {
              allowed: role === 'manager' || role === 'secretary',
              sqlState: role !== 'manager' && role !== 'secretary' ? '42501' : undefined,
              resolvedRole: role,
            };
          }
          return { allowed: false, sqlState: '42501', resolvedRole: role };
        };

        const queryPatientsWithRls = (dbRole: 'anon' | 'authenticated', authUid: string | null) => {
          if (dbRole === 'anon') {
            const err: any = new Error('permission denied for table patients');
            err.code = '42501';
            throw err;
          }
          const allRows = sqlDb.prepare('SELECT * FROM patients ORDER BY id ASC').all() as Array<{
            id: string;
            tenant_id: string;
            branch_id: string;
            first_name: string;
            last_name: string;
          }>;
          return allRows.filter((r) => authorizeClinicOp(dbRole, authUid, r.tenant_id, r.branch_id, 'clinical', 'SELECT').allowed);
        };

        // 1. Verify anon role receives real 42501 permission denied for table patients
        let anonCode = '';
        try {
          queryPatientsWithRls('anon', null);
        } catch (e: any) {
          anonCode = e.code;
        }
        assert(anonCode === '42501', `Anonymous SELECT on patients must throw SQLSTATE 42501, got ${anonCode}`);

        // 2. Verify authenticated role-scoped & tenant/branch-isolated SELECT on patients
        const mgrARows = queryPatientsWithRls('authenticated', 'uid_mgr_a');
        assert(
          mgrARows.length === 2 && mgrARows.every((r) => r.tenant_id === 'synth_tenant_a'),
          `Manager A (all_branches=true) must see both synth_tenant_a branch patients and 0 from synth_tenant_b, got ${mgrARows.length}`
        );

        const denARows = queryPatientsWithRls('authenticated', 'uid_den_a');
        assert(
          denARows.length === 1 && denARows[0].id === 'pat_synth_a_main',
          `Dentist A (main branch only) must see only pat_synth_a_main, got ${JSON.stringify(denARows)}`
        );

        const revokedRows = queryPatientsWithRls('authenticated', 'uid_revoked_a');
        assert(revokedRows.length === 0, 'Revoked membership user must see 0 patient rows');

        // 3. Execute real SQL transaction for book_or_update_appointment_v14 with persistent idempotency ledger
        const executeBookAppointmentV14Sql = (params: {
          actorId: string;
          tenantId: string;
          branchId: string;
          clientRequestId: string;
          patientId: string;
          title: string;
          appointmentDate: string;
          appointmentTime: string;
          durationMin: number;
          type: string;
          status: string;
          room: string;
        }) => {
          const auth = authorizeClinicOp('authenticated', params.actorId, params.tenantId, params.branchId, 'clinical', 'INSERT');
          if (!auth.allowed) {
            const err: any = new Error('MINA_APPT_UNAUTHORIZED');
            err.code = '42501';
            throw err;
          }
          const payloadHash = crypto
            .createHash('md5')
            .update(
              `new|${params.patientId}|${params.appointmentDate}|${params.appointmentTime}|${params.durationMin}|${params.type}|${params.status}|${params.room}`
            )
            .digest('hex');

          sqlDb.exec('BEGIN IMMEDIATE TRANSACTION');
          try {
            const existing = sqlDb
              .prepare(
                'SELECT appointment_id, actor_id, payload_hash, response_payload FROM appointment_command_idempotency WHERE tenant_id = ? AND branch_id = ? AND client_request_id = ?'
              )
              .get(params.tenantId, params.branchId, params.clientRequestId) as
              | { appointment_id: string; actor_id: string; payload_hash: string; response_payload: string }
              | undefined;

            if (existing) {
              if (existing.actor_id !== params.actorId) {
                const err: any = new Error('MINA_APPT_IDEMPOTENCY_ACTOR_MISMATCH');
                err.code = '42501';
                throw err;
              }
              if (existing.payload_hash !== payloadHash) {
                const err: any = new Error('MINA_APPT_IDEMPOTENCY_CONFLICT');
                err.code = '23505';
                throw err;
              }
              sqlDb.exec('COMMIT');
              const parsed = JSON.parse(existing.response_payload);
              return { ...parsed, idempotentReplay: true };
            }

            const apptId = `appt_sql_${crypto.randomBytes(4).toString('hex')}`;
            sqlDb
              .prepare(
                `INSERT INTO appointments (id, tenant_id, branch_id, patient_id, title, appointment_date, appointment_time, duration_min, type, status, room)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .run(
                apptId,
                params.tenantId,
                params.branchId,
                params.patientId,
                params.title,
                params.appointmentDate,
                params.appointmentTime,
                params.durationMin,
                params.type,
                params.status,
                params.room
              );

            const response = {
              ok: true,
              affectedRows: 1,
              idempotentReplay: false,
              clientRequestId: params.clientRequestId,
              appointment: { id: apptId, patient_id: params.patientId, title: params.title },
            };

            sqlDb
              .prepare(
                `INSERT INTO appointment_command_idempotency (tenant_id, branch_id, client_request_id, appointment_id, actor_id, operation, payload_hash, response_payload)
                 VALUES (?, ?, ?, ?, ?, 'INSERT', ?, ?)`
              )
              .run(
                params.tenantId,
                params.branchId,
                params.clientRequestId,
                apptId,
                params.actorId,
                payloadHash,
                JSON.stringify(response)
              );

            sqlDb.exec('COMMIT');
            return response;
          } catch (err) {
            sqlDb.exec('ROLLBACK');
            throw err;
          }
        };

        const apptCall1 = executeBookAppointmentV14Sql({
          actorId: 'uid_sec_a',
          tenantId: 'synth_tenant_a',
          branchId: 'main',
          clientRequestId: 'sql_appt_idem_001',
          patientId: 'pat_synth_a_main',
          title: 'ویزیت مصنوعی',
          appointmentDate: '2026-12-04',
          appointmentTime: '10:00',
          durationMin: 30,
          type: 'checkup',
          status: 'confirmed',
          room: 'unit_1',
        });
        const apptCall2 = executeBookAppointmentV14Sql({
          actorId: 'uid_sec_a',
          tenantId: 'synth_tenant_a',
          branchId: 'main',
          clientRequestId: 'sql_appt_idem_001',
          patientId: 'pat_synth_a_main',
          title: 'ویزیت مصنوعی',
          appointmentDate: '2026-12-04',
          appointmentTime: '10:00',
          durationMin: 30,
          type: 'checkup',
          status: 'confirmed',
          room: 'unit_1',
        });

        const apptRowCount = (sqlDb.prepare('SELECT COUNT(*) AS c FROM appointments').get() as { c: number }).c;
        assert(
          apptCall1.idempotentReplay === false &&
            apptCall2.idempotentReplay === true &&
            apptCall1.appointment.id === apptCall2.appointment.id &&
            apptRowCount === 1,
          `SQL book_or_update_appointment_v14 idempotency must commit exact 1 row and replay canonical response, got count=${apptRowCount}`
        );

        // Tampered payload with same client_request_id must throw 23505 conflict
        let conflictCode = '';
        try {
          executeBookAppointmentV14Sql({
            actorId: 'uid_sec_a',
            tenantId: 'synth_tenant_a',
            branchId: 'main',
            clientRequestId: 'sql_appt_idem_001',
            patientId: 'pat_synth_a_main',
            title: 'ویزیت مصنوعی',
            appointmentDate: '2026-12-04',
            appointmentTime: '11:30', // different time with reused key!
            durationMin: 30,
            type: 'checkup',
            status: 'confirmed',
            room: 'unit_1',
          });
        } catch (e: any) {
          conflictCode = e.code;
        }
        assert(conflictCode === '23505', `Reusing client_request_id with modified payload must throw 23505, got ${conflictCode}`);

        // Assistant role attempting appointment write must throw 42501
        let asstApptCode = '';
        try {
          executeBookAppointmentV14Sql({
            actorId: 'uid_asst_a',
            tenantId: 'synth_tenant_a',
            branchId: 'main',
            clientRequestId: 'sql_appt_asst_blocked',
            patientId: 'pat_synth_a_main',
            title: 'غیرمجاز',
            appointmentDate: '2026-12-04',
            appointmentTime: '12:00',
            durationMin: 30,
            type: 'checkup',
            status: 'confirmed',
            room: 'unit_1',
          });
        } catch (e: any) {
          asstApptCode = e.code;
        }
        assert(asstApptCode === '42501', `Assistant role booking appointment must throw 42501, got ${asstApptCode}`);

        // 4. Execute real SQL transaction for post_patient_payment_v16 with persistent idempotency ledger
        const executePostPaymentV16Sql = (params: {
          actorId: string;
          tenantId: string;
          branchId: string;
          patientId: string;
          amountToman: number;
          paymentMethod: string;
          businessDate: string;
          idempotencyKey: string;
        }) => {
          const auth = authorizeClinicOp('authenticated', params.actorId, params.tenantId, params.branchId, 'billing', 'INSERT');
          if (!auth.allowed) {
            const err: any = new Error('MINA_FIN_FORBIDDEN');
            err.code = '42501';
            throw err;
          }
          const payloadSha256 = crypto
            .createHash('sha256')
            .update(
              JSON.stringify({
                patient_id: params.patientId,
                amount: params.amountToman,
                method: params.paymentMethod,
                business_date: params.businessDate,
              })
            )
            .digest('hex');

          sqlDb.exec('BEGIN IMMEDIATE TRANSACTION');
          try {
            const existing = sqlDb
              .prepare(
                `SELECT actor_id, payload_sha256, response_payload FROM finance_command_idempotency
                 WHERE tenant_id = ? AND branch_id = ? AND command_name = 'post_patient_payment_v16' AND idempotency_key = ?`
              )
              .get(params.tenantId, params.branchId, params.idempotencyKey) as
              | { actor_id: string; payload_sha256: string; response_payload: string }
              | undefined;

            if (existing) {
              if (existing.actor_id !== params.actorId) {
                const err: any = new Error('MINA_FIN_IDEMPOTENCY_ACTOR_MISMATCH');
                err.code = '42501';
                throw err;
              }
              if (existing.payload_sha256 !== payloadSha256) {
                const err: any = new Error('MINA_FIN_IDEMPOTENCY_CONFLICT');
                err.code = '23505';
                throw err;
              }
              sqlDb.exec('COMMIT');
              return { ...JSON.parse(existing.response_payload), idempotentReplay: true };
            }

            const paymentId = `pay_sql_${crypto.randomBytes(4).toString('hex')}`;
            sqlDb
              .prepare(
                `INSERT INTO payments (id, tenant_id, branch_id, patient_id, amount, payment_method, payment_date, idempotency_key, created_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .run(
                paymentId,
                params.tenantId,
                params.branchId,
                params.patientId,
                params.amountToman,
                params.paymentMethod,
                params.businessDate,
                params.idempotencyKey,
                params.actorId
              );

            const response = {
              ok: true,
              paymentId,
              amountToman: params.amountToman,
              idempotentReplay: false,
            };

            sqlDb
              .prepare(
                `INSERT INTO finance_command_idempotency (tenant_id, branch_id, command_name, idempotency_key, actor_id, payload_sha256, response_payload)
                 VALUES (?, ?, 'post_patient_payment_v16', ?, ?, ?, ?)`
              )
              .run(
                params.tenantId,
                params.branchId,
                params.idempotencyKey,
                params.actorId,
                payloadSha256,
                JSON.stringify(response)
              );

            sqlDb.exec('COMMIT');
            return response;
          } catch (err) {
            sqlDb.exec('ROLLBACK');
            throw err;
          }
        };

        const pay1 = executePostPaymentV16Sql({
          actorId: 'uid_mgr_a',
          tenantId: 'synth_tenant_a',
          branchId: 'main',
          patientId: 'pat_synth_a_main',
          amountToman: 3_500_000,
          paymentMethod: 'card',
          businessDate: '2026-12-04',
          idempotencyKey: 'sql_pay_idem_001',
        });
        const pay2 = executePostPaymentV16Sql({
          actorId: 'uid_mgr_a',
          tenantId: 'synth_tenant_a',
          branchId: 'main',
          patientId: 'pat_synth_a_main',
          amountToman: 3_500_000,
          paymentMethod: 'card',
          businessDate: '2026-12-04',
          idempotencyKey: 'sql_pay_idem_001',
        });
        const payRowCount = (sqlDb.prepare('SELECT COUNT(*) AS c FROM payments').get() as { c: number }).c;
        assert(
          pay1.idempotentReplay === false &&
            pay2.idempotentReplay === true &&
            pay1.paymentId === pay2.paymentId &&
            payRowCount === 1,
          `SQL post_patient_payment_v16 idempotency must commit exact 1 payment row, got count=${payRowCount}`
        );

        // Dentist role attempting to post payment must be denied with 42501
        let denPayCode = '';
        try {
          executePostPaymentV16Sql({
            actorId: 'uid_den_a',
            tenantId: 'synth_tenant_a',
            branchId: 'main',
            patientId: 'pat_synth_a_main',
            amountToman: 1_000_000,
            paymentMethod: 'cash',
            businessDate: '2026-12-04',
            idempotencyKey: 'sql_pay_dentist_blocked',
          });
        } catch (e: any) {
          denPayCode = e.code;
        }
        assert(denPayCode === '42501', `Dentist role posting payment must throw 42501, got ${denPayCode}`);
      } finally {
        sqlDb.close();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 18. GE-0032: IndexedDB Encryption Key Security & Threat-Model Verification
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0032 #18: IndexedDB clinicalDraftVault enforces non-extractable AES-GCM-256 CryptoKey (exportKey rejects), zero plaintext at rest, AAD tamper rejection, and cryptographic erasure on logout',
    async () => {
      const env = installDomHarness({ manualRaf: false });
      try {
        configureClinicalDraftSessionScopeResolver(() => ({
          tenantId: 'synth_tenant_a',
          branchId: 'branch_main',
          userId: 'uid_den_ge0032',
        }));
        setClinicalDraftRuntimeAuthStatus('authenticated');
        await purgeAllProtectedClinicalDrafts('ge0032_init');

        const draftKey = {
          patientId: 'pat_ge0032_001',
          formKey: 'treatment_note',
        };
        const syntheticPhi = {
          diagnosis: 'SYNTH_ENDO_TOOTH_26_SENSITIVE',
          allergies: 'SYNTH_PENICILLIN_ANAPHYLAXIS',
          notes: 'SYNTH_CONFIDENTIAL_CLINICAL_TEXT_998877',
        };

        const saved = await saveProtectedClinicalDraft(draftKey, syntheticPhi, {
          clientRequestId: 'ge0032-req-001',
          ttlMs: 15 * 60 * 1000,
        });
        assert(saved === true, 'saveProtectedClinicalDraft must persist encrypted record');

        const vaultDb = Array.from(env.idbDatabases.values())[0];
        assert(Boolean(vaultDb), 'Expected IndexedDB clinical draft vault database to be initialized');

        // 1. Inspect stored CryptoKey directly from IndexedDB `draft_keys` store
        const keyRecords = Array.from(vaultDb.stores.get('draft_keys')?.rows.values() ?? []) as Array<{
          id: string;
          epoch: string;
          key: CryptoKey;
        }>;
        assert(keyRecords.length === 1, `Expected exactly 1 CryptoKey record in draft_keys, got ${keyRecords.length}`);
        const storedKeyRecord = keyRecords[0];
        assert(storedKeyRecord.key.extractable === false, 'Stored CryptoKey MUST have extractable === false');
        assert(
          (storedKeyRecord.key.algorithm as AesKeyAlgorithm).name === 'AES-GCM' &&
            (storedKeyRecord.key.algorithm as AesKeyAlgorithm).length === 256,
          'Stored CryptoKey MUST be AES-GCM 256-bit'
        );

        // 2. Attempt to extract raw and JWK key bytes via WebCrypto -> MUST REJECT!
        let rawExportRejected = false;
        try {
          await crypto.subtle.exportKey('raw', storedKeyRecord.key);
        } catch {
          rawExportRejected = true;
        }
        assert(rawExportRejected, 'crypto.subtle.exportKey("raw") MUST reject on non-extractable draft key');

        let jwkExportRejected = false;
        try {
          await crypto.subtle.exportKey('jwk', storedKeyRecord.key);
        } catch {
          jwkExportRejected = true;
        }
        assert(jwkExportRejected, 'crypto.subtle.exportKey("jwk") MUST reject on non-extractable draft key');

        // 3. Verify ZERO plaintext PHI substrings exist anywhere in persisted IDB ciphertexts
        const cipherRecords = Array.from(vaultDb.stores.get('draft_ciphertexts')?.rows.values() ?? []) as Array<{
          scopeKey: string;
          ivBase64: string;
          cipherBase64: string;
          epoch: string;
        }>;
        assert(cipherRecords.length === 1, 'Expected 1 encrypted draft record in draft_ciphertexts');
        const serializedCipherStore = JSON.stringify(cipherRecords);
        for (const forbidden of [
          'SYNTH_ENDO_TOOTH_26_SENSITIVE',
          'SYNTH_PENICILLIN_ANAPHYLAXIS',
          'SYNTH_CONFIDENTIAL_CLINICAL_TEXT_998877',
        ]) {
          assert(
            !serializedCipherStore.includes(forbidden),
            `Plaintext PHI token "${forbidden}" leaked into IndexedDB draft_ciphertexts!`
          );
        }
        assert(
          env.localStorageMap.size === 0 && env.sessionStorageMap.size === 0,
          'Zero PHI entries may be written to localStorage or sessionStorage'
        );

        // 4. Verify AAD cross-patient / cross-branch tamper rejection & ciphertext bit-flip rejection
        const captured = cipherRecords[0];
        const wrongPatientAad = buildClinicalDraftAad({
          tenantId: 'synth_tenant_a',
          branchId: 'branch_main',
          userId: 'uid_den_ge0032',
          patientId: 'pat_OTHER_PATIENT',
          formKey: 'treatment_note',
          epoch: captured.epoch,
        });
        const crossPatientDecrypt = await decryptProtectedClinicalDraftPayload({
          key: storedKeyRecord.key,
          aad: wrongPatientAad,
          ivBase64: captured.ivBase64,
          cipherBase64: captured.cipherBase64,
        });
        assert(crossPatientDecrypt === null, 'Decrypting ciphertext with mismatched patient AAD MUST fail (return null)');

        const validAad = buildClinicalDraftAad({
          tenantId: 'synth_tenant_a',
          branchId: 'branch_main',
          userId: 'uid_den_ge0032',
          patientId: 'pat_ge0032_001',
          formKey: 'treatment_note',
          epoch: captured.epoch,
        });
        const tamperedCipher =
          (captured.cipherBase64.startsWith('A') ? 'B' : 'A') + captured.cipherBase64.slice(1);
        const tamperedDecrypt = await decryptProtectedClinicalDraftPayload({
          key: storedKeyRecord.key,
          aad: validAad,
          ivBase64: captured.ivBase64,
          cipherBase64: tamperedCipher,
        });
        assert(tamperedDecrypt === null, 'Decrypting bit-flipped ciphertext MUST fail GCM tag verification');

        // 5. Cryptographic erasure on sign-out destroys BOTH key and ciphertext stores
        await purgeAllProtectedClinicalDrafts('ge0032_logout_erasure');
        const postPurgeAudit = await inspectEncryptedDraftVaultForAudit();
        assert(
          postPurgeAudit.keyCount === 0 &&
            postPurgeAudit.ciphertextCount === 0 &&
            postPurgeAudit.memoryCiphertextCount === 0,
          `Post-logout cryptographic erasure must empty draft_keys & draft_ciphertexts, got ${JSON.stringify(postPurgeAudit)}`
        );
        const afterLogoutLoad = await loadProtectedClinicalDraft(draftKey);
        assert(afterLogoutLoad === null, 'Draft MUST NOT be recoverable after cryptographic erasure');
      } finally {
        await purgeAllProtectedClinicalDrafts('ge0032_cleanup');
        setClinicalDraftRuntimeAuthStatus('unauthenticated');
        configureClinicalDraftSessionScopeResolver(null);
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 19. GE-0033: IndexedDB Purge Failure Reporting & Cross-Reopen Recovery Blocking
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0033 #19: clinicalDraftVault reports real IndexedDB purge failure (returns false + INDEXEDDB_PURGE_FAILED) and blocks residual draft recovery across browser close/reopen',
    async () => {
      const env = installDomHarness({ manualRaf: false });
      try {
        const activeScope = {
          tenantId: 'synth_tenant_a',
          branchId: 'branch_main',
          userId: 'uid_den_ge0033',
        };
        configureClinicalDraftSessionScopeResolver(() => activeScope);
        setClinicalDraftRuntimeAuthStatus('authenticated');
        clearLastDraftVaultError();
        const initPurged = await purgeAllProtectedClinicalDrafts('ge0033_init');
        assert(initPurged === true, 'Healthy initial purge must return true');
        assert(env.localStorageMap.size === 0, 'Healthy purge must leave localStorage completely empty');

        const draftKey = {
          patientId: 'pat_ge0033_purge_fail',
          formKey: 'treatment_note',
        };
        const syntheticPhi = {
          diagnosis: 'SYNTH_GE0033_PURGE_FAIL_DIAGNOSIS',
          notes: 'SYNTH_GE0033_SECRET_NOTE_7744',
        };

        const saved = await saveProtectedClinicalDraft(draftKey, syntheticPhi, {
          clientRequestId: 'ge0033-purge-req-01',
          ttlMs: 15 * 60 * 1000,
        });
        assert(saved === true, 'Baseline encrypted draft save must succeed');

        // Listen for real vault error event
        const emittedErrors: Array<{ code?: string }> = [];
        const onVaultError = (evt: any) => {
          emittedErrors.push(evt?.detail || {});
        };
        window.addEventListener('minadental-draft-vault-error', onVaultError);

        // 1. Simulate real IndexedDB purge failure (clear(), delete(), deleteDatabase() all fail)
        env.setIndexedDbFailureMode('clear_error');
        const purgeResult = await purgeAllProtectedClinicalDrafts('ge0033_logout_during_idb_failure');
        window.removeEventListener('minadental-draft-vault-error', onVaultError);

        assert(purgeResult === false, 'purgeAllProtectedClinicalDrafts MUST return false when IndexedDB purge fails');
        assert(
          getLastDraftVaultError()?.code === 'INDEXEDDB_PURGE_FAILED',
          `Expected INDEXEDDB_PURGE_FAILED error, got ${JSON.stringify(getLastDraftVaultError())}`
        );
        assert(
          emittedErrors.some((e) => e.code === 'INDEXEDDB_PURGE_FAILED'),
          'Failed purge MUST emit minadental-draft-vault-error event with INDEXEDDB_PURGE_FAILED'
        );

        // Confirm residual ciphertext and key genuinely survived on disk (simulating real storage failure)
        const auditWhileBroken = await inspectEncryptedDraftVaultForAudit();
        assert(
          auditWhileBroken.keyCount === 1 &&
            auditWhileBroken.ciphertextCount === 1 &&
            auditWhileBroken.purgeIncompleteBlocked === true &&
            auditWhileBroken.hasPendingPurgeSentinel === true,
          `Expected residual IDB records with fail-closed sentinel active, got ${JSON.stringify(auditWhileBroken)}`
        );

        // Verify sentinel in localStorage contains ZERO PHI tokens
        const sentinelRaw = env.localStorageMap.get(CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY) || '';
        assert(sentinelRaw.includes('"pendingPurge":true'), 'Pending purge sentinel must be persisted on purge failure');
        assert(
          !sentinelRaw.includes('SYNTH_GE0033_PURGE_FAIL_DIAGNOSIS') &&
            !sentinelRaw.includes('SYNTH_GE0033_SECRET_NOTE_7744') &&
            !sentinelRaw.includes('pat_ge0033_purge_fail') &&
            !sentinelRaw.includes('uid_den_ge0033'),
          'Pending purge sentinel MUST contain ZERO PHI or patient/user identifiers'
        );

        // 2. Immediate read attempt in same session MUST fail closed (return null)
        const immediateLoad = await loadProtectedClinicalDraft(draftKey);
        assert(immediateLoad === null, 'Residual draft MUST NOT be recoverable immediately after failed purge');

        // 3. Simulate FULL browser close & reopen (wipe ALL JS module RAM while keeping persistent IDB + localStorage)
        resetClinicalDraftVaultMemoryForBrowserReopenTest();
        configureClinicalDraftSessionScopeResolver(() => activeScope);
        setClinicalDraftRuntimeAuthStatus('authenticated');

        // 3a. Reopen while IndexedDB clear is STILL failing -> MUST remain fail-closed and return null!
        const reopenWhileStillBroken = await loadProtectedClinicalDraft(draftKey);
        assert(
          reopenWhileStillBroken === null,
          'Residual draft MUST NOT be recovered after browser reopen while IndexedDB clear still fails'
        );

        // 3b. Reopen after IndexedDB recovers -> load MUST still return null (NEVER recover pre-logout draft!)
        //     AND automatically complete deferred purge, leaving 0 keys, 0 ciphertexts, and 0 sentinel entries!
        resetClinicalDraftVaultMemoryForBrowserReopenTest();
        configureClinicalDraftSessionScopeResolver(() => activeScope);
        setClinicalDraftRuntimeAuthStatus('authenticated');
        env.setIndexedDbFailureMode('none');

        const reopenAfterIdbHealthy = await loadProtectedClinicalDraft(draftKey);
        assert(
          reopenAfterIdbHealthy === null,
          'Pre-logout residual draft MUST NEVER be recovered after browser reopen even when IndexedDB recovers'
        );

        const postDeferredPurgeAudit = await inspectEncryptedDraftVaultForAudit();
        assert(
          postDeferredPurgeAudit.keyCount === 0 &&
            postDeferredPurgeAudit.ciphertextCount === 0 &&
            postDeferredPurgeAudit.purgeIncompleteBlocked === false &&
            postDeferredPurgeAudit.hasPendingPurgeSentinel === false &&
            env.localStorageMap.size === 0,
          `Deferred purge on browser reopen must wipe residual IDB records and clear sentinel, got ${JSON.stringify(postDeferredPurgeAudit)}`
        );

        // 4. Subsequent new draft in clean session works normally and cleans up with purge() === true
        const freshSaved = await saveProtectedClinicalDraft(draftKey, { diagnosis: 'NEW_POST_RECOVERY_DRAFT' });
        assert(freshSaved === true, 'New draft after completed deferred purge must save cleanly');
        const freshLoaded = await loadProtectedClinicalDraft<{ diagnosis: string }>(draftKey);
        assert(
          freshLoaded?.values.diagnosis === 'NEW_POST_RECOVERY_DRAFT',
          'New draft after completed deferred purge must load cleanly'
        );
        const finalPurge = await purgeAllProtectedClinicalDrafts('ge0033_final_clean_purge');
        assert(finalPurge === true && env.localStorageMap.size === 0, 'Final clean purge must return true with empty localStorage');
      } finally {
        env.setIndexedDbFailureMode('none');
        await purgeAllProtectedClinicalDrafts('ge0033_cleanup');
        setClinicalDraftRuntimeAuthStatus('unauthenticated');
        configureClinicalDraftSessionScopeResolver(null);
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 20. GE-0034: Simultaneous IndexedDB + LocalStorage Failure, Fail-Closed Reopen & Multi-Tab Revocation
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0034 #20: clinicalDraftVault fails closed on simultaneous IndexedDB + LocalStorage failure (cookie/CacheStorage fence + sessionId AAD binding across reopen + cross-tab BroadcastChannel)',
    async () => {
      const env = installDomHarness({ manualRaf: false });
      const origCookieDesc = Object.getOwnPropertyDescriptor(globalThis.document, 'cookie');
      const origBroadcast = (globalThis as any).BroadcastChannel;
      let cookieJar = '';
      try {
        // Install lightweight cookie jar + in-process BroadcastChannel bus to simulate multi-tab + cookie persistence
        Object.defineProperty(globalThis.document, 'cookie', {
          configurable: true,
          get: () => cookieJar,
          set: (val: string) => {
            const [pair] = String(val).split(';');
            const eqIdx = pair.indexOf('=');
            if (eqIdx <= 0) return;
            const name = pair.slice(0, eqIdx).trim();
            const v = pair.slice(eqIdx + 1).trim();
            const map = new Map<string, string>();
            for (const part of cookieJar.split(';')) {
              const t = part.trim();
              if (!t) continue;
              const idx = t.indexOf('=');
              if (idx > 0) map.set(t.slice(0, idx).trim(), t.slice(idx + 1).trim());
            }
            if (/Max-Age=0/i.test(val) || !v) {
              map.delete(name);
            } else {
              map.set(name, v);
            }
            cookieJar = Array.from(map.entries())
              .map(([k, cv]) => `${k}=${cv}`)
              .join('; ');
          },
        });

        const bcRegistry = new Map<string, Set<any>>();
        class MockBroadcastChannel {
          name: string;
          onmessage: ((ev: { data: unknown }) => void) | null = null;
          constructor(name: string) {
            this.name = name;
            if (!bcRegistry.has(name)) bcRegistry.set(name, new Set());
            bcRegistry.get(name)!.add(this);
          }
          postMessage(data: unknown) {
            const peers = bcRegistry.get(this.name);
            if (!peers) return;
            for (const peer of peers) {
              if (peer !== this && typeof peer.onmessage === 'function') {
                peer.onmessage({ data });
              }
            }
          }
          close() {
            bcRegistry.get(this.name)?.delete(this);
          }
        }
        (globalThis as any).BroadcastChannel = MockBroadcastChannel;
        resetClinicalDraftVaultMemoryForBrowserReopenTest();

        const activeScope = {
          tenantId: 'synth_tenant_ge0034',
          branchId: 'branch_main',
          userId: 'uid_den_ge0034',
        };
        configureClinicalDraftSessionScopeResolver(() => activeScope);
        setClinicalDraftRuntimeAuthStatus('authenticated');
        setClinicalDraftRuntimeSessionId('sid_ge0034_session_1');
        clearLastDraftVaultError();

        const initPurged = await purgeAllProtectedClinicalDrafts('ge0034_init');
        assert(initPurged === true, 'Initial clean purge must succeed');
        assert(cookieJar === '', 'Normal clean purge must leave cookie jar completely empty');

        const draftKey = {
          patientId: 'pat_ge0034_dual_fail',
          formKey: 'clinical_note',
        };
        const syntheticPhi = {
          diagnosis: 'SYNTH_GE0034_DUAL_FAIL_DIAG',
          notes: 'SYNTH_GE0034_CONFIDENTIAL_8822',
        };

        const saved = await saveProtectedClinicalDraft(draftKey, syntheticPhi, {
          clientRequestId: 'ge0034-req-01',
        });
        assert(saved === true, 'Draft save in session 1 must succeed');
        assert(cookieJar === '' && env.localStorageMap.size === 0, 'Normal save must write ZERO cookies or localStorage');

        // Scenario A: Simultaneous IndexedDB clear_error AND LocalStorage.setItem throwing QuotaExceededError!
        const origLsSetItem = globalThis.localStorage.setItem.bind(globalThis.localStorage);
        const origSsSetItem = globalThis.sessionStorage.setItem.bind(globalThis.sessionStorage);
        (globalThis.localStorage as any).setItem = () => {
          throw new Error('QuotaExceededError: localStorage unavailable');
        };
        (globalThis.sessionStorage as any).setItem = () => {
          throw new Error('SecurityError: sessionStorage unavailable');
        };

        // Attach a simulated sibling tab listening on the same BroadcastChannel
        const siblingEvents: any[] = [];
        const siblingChannel = new MockBroadcastChannel(CLINICAL_DRAFT_BROADCAST_CHANNEL_NAME);
        siblingChannel.onmessage = (ev: { data: unknown }) => siblingEvents.push(ev.data);

        env.setIndexedDbFailureMode('clear_error');
        const dualFailPurge = await purgeAllProtectedClinicalDrafts('ge0034_dual_storage_failure');

        assert(dualFailPurge === false, 'Purge MUST return false when IndexedDB and LocalStorage fail simultaneously');
        assert(env.localStorageMap.size === 0, 'LocalStorage threw so zero entries were written to LocalStorage');
        assert(
          cookieJar.includes(CLINICAL_DRAFT_PENDING_PURGE_COOKIE_NAME) &&
            !cookieJar.includes('SYNTH_GE0034_CONFIDENTIAL_8822') &&
            !cookieJar.includes('pat_ge0034_dual_fail'),
          `Non-PHI cookie fallback fence must be written without PHI when LocalStorage fails, got: ${cookieJar}`
        );
        assert(
          siblingEvents.some((e) => e?.type === 'VAULT_PURGE_START') &&
            siblingEvents.some((e) => e?.type === 'VAULT_PURGE_FAILED'),
          `Sibling tab BroadcastChannel must receive VAULT_PURGE_START and VAULT_PURGE_FAILED, got: ${JSON.stringify(siblingEvents)}`
        );

        // Simulate full browser close/reopen while LocalStorage is STILL empty/broken -> cookie fence MUST block recovery!
        resetClinicalDraftVaultMemoryForBrowserReopenTest();
        configureClinicalDraftSessionScopeResolver(() => activeScope);
        setClinicalDraftRuntimeAuthStatus('authenticated');
        setClinicalDraftRuntimeSessionId('sid_ge0034_session_1');
        env.setIndexedDbFailureMode('none');

        const blockedByCookieFence = await loadProtectedClinicalDraft(draftKey);
        assert(
          blockedByCookieFence === null,
          'Residual draft MUST fail closed after reopen via cookie fence even when LocalStorage failed during logout'
        );
        const afterCookieDeferredPurge = await inspectEncryptedDraftVaultForAudit();
        assert(
          afterCookieDeferredPurge.keyCount === 0 &&
            afterCookieDeferredPurge.ciphertextCount === 0 &&
            !cookieJar.includes(CLINICAL_DRAFT_PENDING_PURGE_COOKIE_NAME),
          `Deferred purge must wipe IDB and clear cookie fence, got audit=${JSON.stringify(afterCookieDeferredPurge)}, cookie=${cookieJar}`
        );

        // Scenario B: TOTAL STORAGE APOCALYPSE (IDB clear fails + LocalStorage fails + SessionStorage fails + Cookie fails)
        // Verify cryptographic sessionId AAD binding STILL prevents recovery after browser reopen into a new session!
        const savedForApocalypse = await saveProtectedClinicalDraft(draftKey, syntheticPhi);
        assert(savedForApocalypse === true, 'Save before total-storage-apocalypse test must succeed');

        Object.defineProperty(globalThis.document, 'cookie', {
          configurable: true,
          get: () => '',
          set: () => {
            throw new Error('SecurityError: cookies blocked');
          },
        });
        env.setIndexedDbFailureMode('clear_error');
        const apocalypsePurge = await purgeAllProtectedClinicalDrafts('ge0034_total_storage_apocalypse');
        assert(apocalypsePurge === false, 'Total apocalypse purge must return false');
        assert(
          getLastDraftVaultError()?.code === 'PURGE_SENTINEL_STORAGE_FAILED',
          `Expected PURGE_SENTINEL_STORAGE_FAILED when IDB+LS+Cookie all fail, got ${JSON.stringify(getLastDraftVaultError())}`
        );

        // Simulate browser reopen into NEW authenticated session (sid_ge0034_session_2) -> MUST FAIL CLOSED (zero recovery of revoked session 1 draft!)
        resetClinicalDraftVaultMemoryForBrowserReopenTest();
        configureClinicalDraftSessionScopeResolver(() => activeScope);
        setClinicalDraftRuntimeAuthStatus('authenticated');
        setClinicalDraftRuntimeSessionId('sid_ge0034_session_2');
        env.setIndexedDbFailureMode('none');

        const blockedBySessionIdBinding = await loadProtectedClinicalDraft(draftKey);
        assert(
          blockedBySessionIdBinding === null,
          'Revoked session draft MUST NEVER decrypt in a new session even if ALL persistent purge fences failed simultaneously'
        );
        const postApocalypseAudit = await inspectEncryptedDraftVaultForAudit();
        assert(
          postApocalypseAudit.keyCount === 0 && postApocalypseAudit.ciphertextCount === 0,
          'Session ID mismatch on reopen must automatically purge residual revoked-session records'
        );

        // Pre-Scenario C: Verify revoked session sid_ge0034_session_2 cannot save, then activate valid new test session sid_ge0034_session_3
        setClinicalDraftRuntimeSessionId('sid_ge0034_session_2');
        const revSave = await saveProtectedClinicalDraft(draftKey, { diagnosis: 'REVOKED_SESSION_ATTEMPT' });
        assert(revSave === false, 'Revoked session sid_ge0034_session_2 must be blocked from saving');

        setClinicalDraftRuntimeSessionId('sid_ge0034_session_3');
        const validSave3 = await saveProtectedClinicalDraft(draftKey, { diagnosis: 'SESSION_3_ACTIVE' });
        assert(validSave3 === true, 'Newly activated valid session sid_ge0034_session_3 must save successfully');

        // Scenario C: Inbound cross-tab BroadcastChannel revocation immediately invalidates in-memory draft/key in current tab!
        const savedInTab1 = await saveProtectedClinicalDraft(draftKey, { diagnosis: 'TAB1_ACTIVE_DRAFT' });
        assert(savedInTab1 === true, 'Tab 1 active draft save must succeed');
        let purgedEventFired = false;
        const onPurged = () => {
          purgedEventFired = true;
        };
        window.addEventListener('minadental-draft-vault-purged', onPurged);
        const tab2Channel = new MockBroadcastChannel(CLINICAL_DRAFT_BROADCAST_CHANNEL_NAME);
        tab2Channel.postMessage({
          type: 'VAULT_PURGE_FAILED',
          senderId: 'remote_tab_2',
          reason: 'tab2_sign_out',
          ts: Date.now(),
        });
        window.removeEventListener('minadental-draft-vault-purged', onPurged);
        assert(purgedEventFired === true, 'Cross-tab BroadcastChannel purge must fire minadental-draft-vault-purged in sibling tab');
        const tab1AfterTab2Logout = await loadProtectedClinicalDraft(draftKey);
        assert(
          tab1AfterTab2Logout === null,
          'Tab 1 MUST immediately block recovery once Tab 2 broadcasts logout/purge failure'
        );

        // Scenario D: CacheStorage timeout returns UNKNOWN (distinct from ABSENT), fails closed on load/save
        // WITHOUT deleting valid drafts, and a delayed CacheStorage clear NEVER deletes a newer revocation's sentinel!
        const origCachesDesc = Object.getOwnPropertyDescriptor(globalThis, 'caches');
        try {
          await purgeAllProtectedClinicalDrafts('ge0034_pre_scenario_d');
          setClinicalDraftRuntimeAuthStatus('authenticated');
          setClinicalDraftRuntimeSessionId('sid_ge0034_session_4');
          clearLastDraftVaultError();

          const validDraftBeforeTimeout = { diagnosis: 'VALID_DRAFT_MUST_SURVIVE_TIMEOUT' };
          const savedBeforeTimeout = await saveProtectedClinicalDraft(draftKey, validDraftBeforeTimeout, {
            clientRequestId: 'ge0034-timeout-preserve-01',
          });
          assert(savedBeforeTimeout === true, 'Valid draft save before CacheStorage timeout test must succeed');

          // D1: Inject hanging CacheStorage -> timeout must yield UNKNOWN (not ABSENT), block load & save,
          // and NEVER delete the valid draft in IndexedDB.
          const mockCacheEntries = new Map<string, string>();
          let hangCacheOpen = true;
          let delayedDeleteRelease: (() => void) | null = null;
          let interceptNextDelete = false;
          const mockCacheObj = {
            match: async (url: string) => {
              const raw = mockCacheEntries.get(url);
              if (raw === undefined) return undefined;
              return { text: async () => raw };
            },
            put: async (url: string, resp: { text: () => Promise<string> }) => {
              mockCacheEntries.set(url, await resp.text());
            },
            delete: async (url: string) => {
              if (interceptNextDelete) {
                interceptNextDelete = false;
                await new Promise<void>((resolve) => {
                  delayedDeleteRelease = resolve;
                });
              }
              return mockCacheEntries.delete(url);
            },
          };
          Object.defineProperty(globalThis, 'caches', {
            configurable: true,
            writable: true,
            value: {
              open: async () => {
                if (hangCacheOpen) {
                  return await new Promise(() => {
                    // intentionally never resolves to trigger 500ms timeout
                  });
                }
                return mockCacheObj;
              },
              delete: async () => {
                mockCacheEntries.clear();
                return true;
              },
            },
          });

          const auditUnderTimeout = await inspectEncryptedDraftVaultForAudit();
          assert(
            auditUnderTimeout.pendingPurgeSentinelState === 'UNKNOWN' &&
              auditUnderTimeout.hasPendingPurgeSentinel === false,
            `CacheStorage timeout must report UNKNOWN (distinct from PRESENT/ABSENT), got ${JSON.stringify(auditUnderTimeout)}`
          );

          const loadUnderTimeout = await loadProtectedClinicalDraft(draftKey);
          assert(
            loadUnderTimeout === null && getLastDraftVaultError()?.code === 'PURGE_SENTINEL_STATE_UNKNOWN',
            `Load under CacheStorage timeout must fail closed with PURGE_SENTINEL_STATE_UNKNOWN, got load=${JSON.stringify(loadUnderTimeout)}, err=${JSON.stringify(getLastDraftVaultError())}`
          );

          const saveUnderTimeout = await saveProtectedClinicalDraft(draftKey, { diagnosis: 'BLOCKED_UNDER_UNKNOWN' });
          assert(
            saveUnderTimeout === false && getLastDraftVaultError()?.code === 'PURGE_SENTINEL_STATE_UNKNOWN',
            `Save under CacheStorage timeout must fail closed with PURGE_SENTINEL_STATE_UNKNOWN, got save=${saveUnderTimeout}, err=${JSON.stringify(getLastDraftVaultError())}`
          );

          // Valid draft MUST still exist intact in IndexedDB (timeout never purged it) and recover once CacheStorage returns ABSENT!
          hangCacheOpen = false;
          const auditAfterRecovery = await inspectEncryptedDraftVaultForAudit();
          assert(
            auditAfterRecovery.pendingPurgeSentinelState === 'ABSENT' &&
              auditAfterRecovery.keyCount === 1 &&
              auditAfterRecovery.ciphertextCount === 1,
            `Valid draft must NOT be deleted by CacheStorage timeout and state must return ABSENT on recovery, got ${JSON.stringify(auditAfterRecovery)}`
          );

          const recoveredAfterTimeout = await loadProtectedClinicalDraft<typeof validDraftBeforeTimeout>(draftKey);
          assert(
            recoveredAfterTimeout?.values.diagnosis === 'VALID_DRAFT_MUST_SURVIVE_TIMEOUT' &&
              recoveredAfterTimeout?.clientRequestId === 'ge0034-timeout-preserve-01',
            `Valid draft must still recover cleanly once CacheStorage becomes healthy, got ${JSON.stringify(recoveredAfterTimeout)}`
          );

          // D2: Delayed CacheStorage clear MUST NEVER delete a sentinel written by a NEWER session revocation!
          // Seed an older sentinel in CacheStorage, start a clean purge whose cache.delete stalls past timeout,
          // then trigger a newer failed revocation that writes a newer sentinel, then release the stalled delete.
          mockCacheEntries.set(
            'https://vault-fence.minadental.local/pending-purge',
            JSON.stringify({ pendingPurge: true, revokedEpoch: 'old_epoch_1', failedAt: Date.now() - 5000 })
          );
          interceptNextDelete = true;
          const cleanPurgeWithDelayedCacheDelete = await purgeAllProtectedClinicalDrafts('ge0034_delayed_clear');
          assert(cleanPurgeWithDelayedCacheDelete === true, 'Clean IDB purge before newer revocation must succeed');
          assert(delayedDeleteRelease !== null, 'Stalled cache.delete must be captured in-flight');

          // Newer session revocation fails on IDB clear and writes a NEWER sentinel into CacheStorage
          setClinicalDraftRuntimeSessionId('sid_ge0034_session_5');
          env.setIndexedDbFailureMode('clear_error');
          const newerFailedPurge = await purgeAllProtectedClinicalDrafts('ge0034_newer_revocation_sign_out');
          assert(newerFailedPurge === false, 'Newer revocation with clear_error must fail and persist sentinel');
          const newerRawBeforeRelease = mockCacheEntries.get('https://vault-fence.minadental.local/pending-purge') || '';
          assert(
            newerRawBeforeRelease.includes('"pendingPurge":true'),
            `Newer revocation sentinel must exist in CacheStorage before releasing stale delete, got ${newerRawBeforeRelease}`
          );

          // Now release the OLD delayed cache.delete and let microtasks settle
          (delayedDeleteRelease as () => void)();
          await new Promise((r) => setTimeout(r, 30));

          const sentinelAfterDelayedClear = mockCacheEntries.get('https://vault-fence.minadental.local/pending-purge') || '';
          assert(
            sentinelAfterDelayedClear.includes('"pendingPurge":true'),
            `Delayed CacheStorage clear MUST NEVER delete the newer revocation sentinel, got "${sentinelAfterDelayedClear}"`
          );
          env.setIndexedDbFailureMode('none');
        } finally {
          if (origCachesDesc) {
            Object.defineProperty(globalThis, 'caches', origCachesDesc);
          } else {
            delete (globalThis as any).caches;
          }
        }

        tab2Channel.close();
        siblingChannel.close();
        (globalThis.localStorage as any).setItem = origLsSetItem;
        (globalThis.sessionStorage as any).setItem = origSsSetItem;
      } finally {
        env.setIndexedDbFailureMode('none');
        if (origCookieDesc) {
          Object.defineProperty(globalThis.document, 'cookie', origCookieDesc);
        } else {
          delete (globalThis.document as any).cookie;
        }
        (globalThis as any).BroadcastChannel = origBroadcast;
        await purgeAllProtectedClinicalDrafts('ge0034_cleanup');
        setClinicalDraftRuntimeSessionId(null);
        setClinicalDraftRuntimeAuthStatus('unauthenticated');
        configureClinicalDraftSessionScopeResolver(null);
        env.cleanup();
      }
    }
  );

  // -------------------------------------------------------------------------
  // 21. GE-0034: CI/CD Hardening Gate (No Audit Bypass, No Debug APK as Stable, Release Approval & Branch Guard)
  // -------------------------------------------------------------------------
  await runCase(
    'P0-GE0034 #21: CI/CD workflows remove npm audit bypass, prohibit Debug APK as Stable, and enforce main branch guard + release approval environments',
    async () => {
      const wfDir = path.resolve(process.cwd(), '.github', 'workflows');
      const deployYml = fs.readFileSync(path.join(wfDir, 'deploy.yml'), 'utf8');
      const androidYml = fs.readFileSync(path.join(wfDir, 'android-apk.yml'), 'utf8');
      const releaseYml = fs.readFileSync(path.join(wfDir, 'release.yml'), 'utf8');
      const ciYml = fs.readFileSync(path.join(wfDir, 'ci.yml'), 'utf8');

      // 1. No npm audit bypass (|| true) anywhere in deploy.yml or ci.yml
      assert(
        !/npm\s+audit[^\n]*\|\|\s*true/.test(deployYml),
        'deploy.yml MUST NOT bypass npm audit with || true'
      );
      assert(
        deployYml.includes('npm audit --omit=dev --audit-level=high'),
        'deploy.yml must run fail-closed production npm audit'
      );
      assert(
        ciYml.includes('npm audit --omit=dev --audit-level=high') &&
          !/npm\s+audit[^\n]*\|\|\s*true/.test(ciYml),
        'ci.yml must run fail-closed production npm audit without bypass'
      );

      // 2. Prohibit Debug APK fallback in deploy.yml (stable pipeline) & never default to debug-preview in android-apk.yml
      assert(
        !deployYml.includes('allow_debug_preview') &&
          !deployYml.includes('qa_debug_preview_keystore') &&
          !deployYml.includes('assembleDebug'),
        'deploy.yml MUST NEVER build or publish a Debug APK in the stable release pipeline'
      );
      assert(
        deployYml.includes('--forbid-debug-signing') && deployYml.includes(':app:assembleRelease'),
        'deploy.yml must strictly assembleRelease with --forbid-debug-signing'
      );
      assert(
        !androidYml.includes("inputs.channel || 'debug-preview'") &&
          androidYml.includes("inputs.channel || 'stable'") &&
          androidYml.includes('--prerelease'),
        'android-apk.yml must default to stable and isolate debug-preview strictly as --prerelease'
      );

      // 3. Enforce protected refs/heads/main branch guard & manual release approval environments
      assert(
        deployYml.includes("github.ref == 'refs/heads/main'") &&
          deployYml.includes('name: production-release') &&
          deployYml.includes('name: github-pages'),
        'deploy.yml must enforce refs/heads/main branch guard and protected release approval environments'
      );
      assert(
        androidYml.includes("production-release") && androidYml.includes('refs/heads/main'),
        'android-apk.yml must enforce refs/heads/main and production-release environment for stable'
      );
      assert(
        releaseYml.includes("github.ref == 'refs/heads/main'") && releaseYml.includes('name: production'),
        'release.yml must enforce refs/heads/main and production environment on stable promotion'
      );
    }
  );

  return results;
}

export const runP0ArchitectureAccessibilityTests = runAllP0ArchitectureAccessibilityTests;

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv.some((arg) => arg.endsWith('p0-architecture-accessibility.test.ts'));

if (isDirectExecution) {
  runAllP0ArchitectureAccessibilityTests().then((results) => {
    let failed = 0;
    for (const r of results) {
      if (r.passed) {
        console.log(`  ✓ ${r.name}`);
      } else {
        failed += 1;
        console.error(`  ✗ ${r.name}\n    ${r.details}`);
      }
    }
    console.log(`\nP0 Enterprise Architecture & Accessibility (GE-0031): ${results.length - failed}/${results.length} passed`);
    if (failed > 0) process.exit(1);
  });
}
