/**
 * P0 Incident Recovery 004 — Runtime Capability Detection & Asynchronous Security Purge Integrity
 *
 * Permanent regression coverage for CI #181 / Deploy #103 (`7bdd052c2bd00aeaab880bfc90acc1de6062eb48`):
 *   TypeError: window.addEventListener is not a function
 *   Call chain:
 *     ensureVaultBroadcastChannel -> broadcastVaultEvent -> purgeAllProtectedClinicalDrafts
 *       -> setActiveBranchId -> getVerifiedSupabaseSession
 *
 * Verifies:
 *   1. Missing `window` (Node.js runtime)
 *   2. Partial `window` without `addEventListener` / `removeEventListener` / `dispatchEvent`
 *   3. Unavailable and throwing `BroadcastChannel` constructor
 *   4. Authentication & branch switching fail-closed isolation
 *   5. Rejected async purge operations & failed IndexedDB clear (zero unhandled rejections, never reports false success)
 *   6. Cross-tab revocation via BroadcastChannel
 *   7. Protected draft preservation & authorized recovery
 *   8. Strict global fixture isolation & cleanup (zero leakage across tests)
 */

import {
  createSafeBroadcastChannel,
  getRuntimeBrowserCapabilities,
  hasBroadcastChannelCapability,
  hasCacheStorageCapability,
  hasIndexedDbCapability,
  safeAddWindowListener,
  safeDispatchWindowEvent,
  safeGetLocalStorage,
  safeRemoveWindowListener,
} from '../src/platform/browserCapabilities';
import {
  ACTIVE_BRANCH_KEY,
  getActiveBranchId,
  getLastSecurityPurgeStatus,
  getPendingSecurityPurgePromise,
  getRuntimeAuthStatus,
  getVerifiedSupabaseSession,
  resetSecurityPurgeAuditForTest,
  setActiveBranchId,
  setRuntimeAuthSnapshot,
  setSecurityPurgeExecutorForTest,
} from '../src/services/authentication/authService';
import {
  clearRevokedClinicalDraftSessionsForTest,
  configureClinicalDraftSessionScopeResolver,
  getClinicalDraftRuntimeSessionId,
  isClinicalDraftSessionRevoked,
  setClinicalDraftRuntimeAuthStatus,
  setClinicalDraftRuntimeSessionId,
} from '../src/services/security/clinicalDraftScope';
import {
  CLINICAL_DRAFT_BROADCAST_CHANNEL_NAME,
  CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY,
  clearLastDraftVaultError,
  getDraftVaultPurgeEpochCounter,
  getLastDraftVaultError,
  inspectEncryptedDraftVaultForAudit,
  loadProtectedClinicalDraft,
  purgeAllProtectedClinicalDrafts,
  resetClinicalDraftVaultMemoryForBrowserReopenTest,
  saveProtectedClinicalDraft,
} from '../src/services/security/clinicalDraftVault';

export interface Incident004TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function runCase(name: string, fn: () => Promise<void> | void): Promise<Incident004TestResult> {
  try {
    await fn();
    return { name, passed: true };
  } catch (err) {
    return {
      name,
      passed: false,
      error: err instanceof Error ? err.stack || err.message : String(err),
    };
  }
}

interface GlobalSnapshot {
  hasWindow: boolean;
  windowVal: unknown;
  hasDocument: boolean;
  documentVal: unknown;
  hasLocalStorage: boolean;
  localStorageVal: unknown;
  hasSessionStorage: boolean;
  sessionStorageVal: unknown;
  hasIndexedDb: boolean;
  indexedDbVal: unknown;
  hasBroadcastChannel: boolean;
  broadcastChannelVal: unknown;
  hasCaches: boolean;
  cachesVal: unknown;
}

function captureGlobals(): GlobalSnapshot {
  const g = globalThis as Record<string, unknown>;
  return {
    hasWindow: Object.prototype.hasOwnProperty.call(g, 'window'),
    windowVal: g.window,
    hasDocument: Object.prototype.hasOwnProperty.call(g, 'document'),
    documentVal: g.document,
    hasLocalStorage: Object.prototype.hasOwnProperty.call(g, 'localStorage'),
    localStorageVal: g.localStorage,
    hasSessionStorage: Object.prototype.hasOwnProperty.call(g, 'sessionStorage'),
    sessionStorageVal: g.sessionStorage,
    hasIndexedDb: Object.prototype.hasOwnProperty.call(g, 'indexedDB'),
    indexedDbVal: g.indexedDB,
    hasBroadcastChannel: Object.prototype.hasOwnProperty.call(g, 'BroadcastChannel'),
    broadcastChannelVal: g.BroadcastChannel,
    hasCaches: Object.prototype.hasOwnProperty.call(g, 'caches'),
    cachesVal: g.caches,
  };
}

function restoreGlobals(snap: GlobalSnapshot): void {
  const g = globalThis as Record<string, unknown>;
  const restoreOne = (key: string, existed: boolean, val: unknown) => {
    if (existed) {
      g[key] = val;
    } else {
      delete g[key];
    }
  };
  restoreOne('window', snap.hasWindow, snap.windowVal);
  restoreOne('document', snap.hasDocument, snap.documentVal);
  restoreOne('localStorage', snap.hasLocalStorage, snap.localStorageVal);
  restoreOne('sessionStorage', snap.hasSessionStorage, snap.sessionStorageVal);
  restoreOne('indexedDB', snap.hasIndexedDb, snap.indexedDbVal);
  restoreOne('BroadcastChannel', snap.hasBroadcastChannel, snap.broadcastChannelVal);
  restoreOne('caches', snap.hasCaches, snap.cachesVal);
}

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    storage: {
      get length() {
        return map.size;
      },
      key: (i: number) => Array.from(map.keys())[i] ?? null,
      getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
      setItem: (k: string, v: string) => {
        map.set(k, String(v));
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
      clear: () => {
        map.clear();
      },
    } as Storage,
  };
}

function installIsolatedBrowserVaultHarness(options?: {
  withBroadcastChannel?: boolean;
  withWindowListeners?: boolean;
}) {
  const prev = captureGlobals();
  const ls = createMemoryStorage();
  const ss = createMemoryStorage();
  const idbStores = new Map<string, Map<string, unknown>>();
  let idbFailMode: 'none' | 'clear_error' = 'none';
  const dispatchedEvents: Array<{ type: string; detail: unknown }> = [];
  const winListeners = new Map<string, Set<EventListener>>();

  const ensureStore = (name: string) => {
    if (!idbStores.has(name)) idbStores.set(name, new Map());
    return idbStores.get(name)!;
  };

  const makeReq = (fn: (req: Record<string, unknown>) => void) => {
    const req: Record<string, unknown> = {
      result: undefined,
      onsuccess: null,
      onerror: null,
      onupgradeneeded: null,
      onblocked: null,
    };
    queueMicrotask(() => fn(req));
    return req;
  };

  const mockIndexedDB = {
    open: () =>
      makeReq((req) => {
        const db = {
          objectStoreNames: { contains: (n: string) => idbStores.has(n) },
          createObjectStore: (n: string) => {
            ensureStore(n);
            return {
              createIndex: () => ({}),
            };
          },
          close: () => {},
          transaction: (storeNames: string | string[]) => {
            const names = Array.isArray(storeNames) ? storeNames : [storeNames];
            names.forEach((n) => ensureStore(n));
            const tx: Record<string, unknown> = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore: (storeName: string) => {
                const store = ensureStore(storeName);
                const storeApi = {
                  index: () => ({
                    getAll: () =>
                      makeReq((r) => {
                        r.result = Array.from(store.values());
                        (r.onsuccess as (() => void) | null)?.();
                      }),
                    openCursor: () =>
                      makeReq((r) => {
                        r.result = null;
                        (r.onsuccess as (() => void) | null)?.();
                      }),
                  }),
                  get: (k: string) =>
                    makeReq((r) => {
                      r.result = store.get(k);
                      (r.onsuccess as (() => void) | null)?.();
                    }),
                  getAll: () =>
                    makeReq((r) => {
                      r.result = Array.from(store.values());
                      (r.onsuccess as (() => void) | null)?.();
                    }),
                  getAllKeys: () =>
                    makeReq((r) => {
                      r.result = Array.from(store.keys());
                      (r.onsuccess as (() => void) | null)?.();
                    }),
                  openCursor: () =>
                    makeReq((r) => {
                      r.result = null;
                      (r.onsuccess as (() => void) | null)?.();
                    }),
                  count: () =>
                    makeReq((r) => {
                      r.result = store.size;
                      (r.onsuccess as (() => void) | null)?.();
                    }),
                  put: (val: Record<string, unknown>) => {
                    const key = String(val?.id ?? val?.scopeKey ?? '');
                    return makeReq((r) => {
                      if (idbFailMode === 'clear_error' && val?.revoked === true) {
                        (r.onerror as (() => void) | null)?.();
                        (tx.onerror as (() => void) | null)?.();
                        return;
                      }
                      store.set(key, val);
                      (r.onsuccess as (() => void) | null)?.();
                      (tx.oncomplete as (() => void) | null)?.();
                    });
                  },
                  delete: (k: string) =>
                    makeReq((r) => {
                      if (idbFailMode === 'clear_error') {
                        (r.onerror as (() => void) | null)?.();
                        (tx.onerror as (() => void) | null)?.();
                        return;
                      }
                      store.delete(k);
                      (r.onsuccess as (() => void) | null)?.();
                      (tx.oncomplete as (() => void) | null)?.();
                    }),
                  clear: () =>
                    makeReq((r) => {
                      if (idbFailMode === 'clear_error') {
                        (r.onerror as (() => void) | null)?.();
                        (tx.onerror as (() => void) | null)?.();
                        return;
                      }
                      store.clear();
                      (r.onsuccess as (() => void) | null)?.();
                      (tx.oncomplete as (() => void) | null)?.();
                    }),
                };
                return storeApi;
              },
            };
            return tx;
          },
        };
        req.result = db;
        (req.onupgradeneeded as (() => void) | null)?.();
        (req.onsuccess as (() => void) | null)?.();
      }),
    deleteDatabase: () =>
      makeReq((req) => {
        if (idbFailMode === 'clear_error') {
          (req.onerror as (() => void) | null)?.();
          return;
        }
        idbStores.clear();
        (req.onsuccess as (() => void) | null)?.();
      }),
  };

  const bcRegistry = new Map<string, Set<MockBroadcastChannel>>();
  class MockBroadcastChannel {
    name: string;
    onmessage: ((ev: { data: unknown }) => void) | null = null;
    closed = false;
    constructor(name: string) {
      this.name = name;
      if (!bcRegistry.has(name)) bcRegistry.set(name, new Set());
      bcRegistry.get(name)!.add(this);
    }
    postMessage(data: unknown) {
      if (this.closed) return;
      const peers = bcRegistry.get(this.name);
      if (!peers) return;
      for (const peer of peers) {
        if (peer !== this && !peer.closed && typeof peer.onmessage === 'function') {
          peer.onmessage({ data });
        }
      }
    }
    close() {
      this.closed = true;
      bcRegistry.get(this.name)?.delete(this);
    }
  }

  const withWinListeners = options?.withWindowListeners !== false;
  const mockWin: Record<string, unknown> = {
    localStorage: ls.storage,
    sessionStorage: ss.storage,
    location: { href: 'http://127.0.0.1/', hash: '#/', pathname: '/', search: '' },
  };
  if (withWinListeners) {
    mockWin.addEventListener = (type: string, fn: EventListener) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    };
    mockWin.removeEventListener = (type: string, fn: EventListener) => {
      winListeners.get(type)?.delete(fn);
    };
    mockWin.dispatchEvent = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      dispatchedEvents.push({ type: ev.type, detail });
      winListeners.get(ev.type)?.forEach((fn) => fn(ev));
      return true;
    };
  }

  const g = globalThis as Record<string, unknown>;
  g.window = mockWin;
  g.document = { cookie: '' };
  g.localStorage = ls.storage;
  g.sessionStorage = ss.storage;
  g.indexedDB = mockIndexedDB;
  if (options?.withBroadcastChannel !== false) {
    g.BroadcastChannel = MockBroadcastChannel;
  } else {
    delete g.BroadcastChannel;
  }
  delete g.caches;

  return {
    lsMap: ls.map,
    idbStores,
    dispatchedEvents,
    MockBroadcastChannel,
    setIdbFailMode: (mode: 'none' | 'clear_error') => {
      idbFailMode = mode;
    },
    cleanup: () => {
      resetClinicalDraftVaultMemoryForBrowserReopenTest();
      clearLastDraftVaultError();
      clearRevokedClinicalDraftSessionsForTest();
      configureClinicalDraftSessionScopeResolver(null);
      setClinicalDraftRuntimeAuthStatus('unauthenticated');
      setClinicalDraftRuntimeSessionId(null);
      setRuntimeAuthSnapshot({ status: 'unauthenticated', serverVerifiedRole: null, tenantId: null, sessionId: null });
      resetSecurityPurgeAuditForTest();
      restoreGlobals(prev);
    },
  };
}

function createMockSupabaseMembershipClient(params: {
  userId: string;
  email: string;
  memberships: Array<{
    tenant_id: string;
    branch_id: string;
    role: string;
    active: boolean;
    all_branches?: boolean;
  }>;
  rpcRole: string | null;
}) {
  return {
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: 'mock_tok_incident004',
            user: {
              id: params.userId,
              email: params.email,
              app_metadata: {},
              user_metadata: {},
            },
          },
        },
        error: null,
      }),
    },
    from: (table: string) => {
      assert(table === 'clinic_memberships', `Unexpected table query: ${table}`);
      return {
        select: () => ({
          eq: () => ({
            eq: async () => ({
              data: params.memberships,
              error: null,
            }),
          }),
        }),
      };
    },
    rpc: async (fn: string) => {
      assert(fn === 'app_resolve_verified_role', `Unexpected rpc: ${fn}`);
      return { data: params.rpcRole, error: null };
    },
  };
}

export async function runAllP0Incident004Tests(): Promise<Incident004TestResult[]> {
  const results: Incident004TestResult[] = [];

  // TEST 1: Missing `window` (pure Node.js runtime)
  results.push(
    await runCase('INC004-01: Missing window (Node.js) capability detection and vault/branch purge operate without throwing', async () => {
      const prev = captureGlobals();
      const unhandled: unknown[] = [];
      const onUnhandled = (reason: unknown) => unhandled.push(reason);
      process.on('unhandledRejection', onUnhandled);
      try {
        const g = globalThis as Record<string, unknown>;
        delete g.window;
        delete g.document;
        delete g.localStorage;
        delete g.sessionStorage;
        delete g.BroadcastChannel;
        delete g.indexedDB;
        delete g.caches;

        const caps = getRuntimeBrowserCapabilities();
        assert(caps.hasWindow === false, 'hasWindow must be false when window is undefined');
        assert(caps.hasAddEventListener === false, 'hasAddEventListener must be false without window');
        assert(caps.hasRemoveEventListener === false, 'hasRemoveEventListener must be false without window');
        assert(caps.hasDispatchEvent === false, 'hasDispatchEvent must be false without window');
        assert(caps.hasLocalStorage === false, 'hasLocalStorage must be false without storage');
        assert(caps.hasBroadcastChannel === false, 'hasBroadcastChannel must be false without BroadcastChannel');
        assert(caps.hasIndexedDb === false, 'hasIndexedDb must be false without indexedDB');
        assert(caps.hasCacheStorage === false, 'hasCacheStorage must be false without caches');
        assert(safeAddWindowListener('pagehide', () => {}) === false, 'safeAddWindowListener must return false');
        assert(safeRemoveWindowListener('pagehide', () => {}) === false, 'safeRemoveWindowListener must return false');
        assert(safeDispatchWindowEvent('minadental-test', { ok: true }) === false, 'safeDispatchWindowEvent must return false');
        assert(safeGetLocalStorage() === null, 'safeGetLocalStorage must return null');
        assert(createSafeBroadcastChannel('test_ch') === null, 'createSafeBroadcastChannel must return null');

        resetSecurityPurgeAuditForTest();
        resetClinicalDraftVaultMemoryForBrowserReopenTest();
        const epochBefore = getDraftVaultPurgeEpochCounter();

        setActiveBranchId('main');
        setActiveBranchId('north');
        const pending = getPendingSecurityPurgePromise();
        assert(pending !== null, 'Branch switch without window must still trigger tracked security purge');
        const purgeOk = await pending;
        // Fail-closed: without IndexedDB to verify 0 residual keys/ciphertexts, purge MUST NOT falsely claim success.
        assert(purgeOk === false, 'Purge without IndexedDB must fail closed (never report false cleanup success)');
        assert(getDraftVaultPurgeEpochCounter() > epochBefore, 'Purge epoch counter must increment even without window');
        assert(
          getLastSecurityPurgeStatus().status === 'failed' && getLastSecurityPurgeStatus().ok === false,
          'Purge audit must honestly report failed when IndexedDB is unavailable'
        );
        assert(unhandled.length === 0, `Zero unhandled rejections allowed, got: ${unhandled.length}`);
      } finally {
        process.off('unhandledRejection', onUnhandled);
        resetSecurityPurgeAuditForTest();
        resetClinicalDraftVaultMemoryForBrowserReopenTest();
        restoreGlobals(prev);
      }
    })
  );

  // TEST 2: Partial `window` without `addEventListener`/`dispatchEvent` — exact CI #181 crash chain
  results.push(
    await runCase('INC004-02: Partial window ({ localStorage } without addEventListener) survives getVerifiedSupabaseSession -> setActiveBranchId -> purge chain', async () => {
      const prev = captureGlobals();
      const unhandled: unknown[] = [];
      const onUnhandled = (reason: unknown) => unhandled.push(reason);
      process.on('unhandledRejection', onUnhandled);
      try {
        const ls = createMemoryStorage();
        ls.storage.setItem(ACTIVE_BRANCH_KEY, 'north');

        class MinimalBroadcastChannel {
          name: string;
          onmessage: ((ev: { data: unknown }) => void) | null = null;
          constructor(name: string) {
            this.name = name;
          }
          postMessage(_data: unknown) {}
          close() {}
        }

        const g = globalThis as Record<string, unknown>;
        // Exact CI #181 failure condition: `window` exists with `localStorage` ONLY (no addEventListener/dispatchEvent),
        // while `BroadcastChannel` IS defined (like Node 20+ global BroadcastChannel)!
        g.window = { localStorage: ls.storage };
        g.localStorage = ls.storage;
        g.BroadcastChannel = MinimalBroadcastChannel;
        delete g.indexedDB;
        delete g.caches;
        delete g.document;

        const caps = getRuntimeBrowserCapabilities();
        assert(caps.hasWindow === true, 'Partial window exists');
        assert(caps.hasAddEventListener === false, 'Partial window lacks addEventListener');
        assert(caps.hasDispatchEvent === false, 'Partial window lacks dispatchEvent');
        assert(caps.hasLocalStorage === true, 'Partial window exposes localStorage');
        assert(caps.hasBroadcastChannel === true, 'Node 20+ exposes BroadcastChannel');

        resetSecurityPurgeAuditForTest();
        resetClinicalDraftVaultMemoryForBrowserReopenTest();

        // Trigger the exact CI #181 call chain:
        // getVerifiedSupabaseSession(undefined) with stale localStorage='north' -> recovers authorized branch 'main'
        // -> setActiveBranchId('main') -> purgeAllProtectedClinicalDrafts('branch_switched')
        // -> broadcastVaultEvent -> ensureVaultBroadcastChannel (NO TypeError: window.addEventListener is not a function!)
        const mockClient = createMockSupabaseMembershipClient({
          userId: 'u_inc004_partial_win',
          email: 'dentist@minadental.test',
          memberships: [
            { tenant_id: 't_inc004', branch_id: 'main', role: 'dentist', active: true, all_branches: false },
          ],
          rpcRole: 'dentist',
        });

        const session = await getVerifiedSupabaseSession(undefined, mockClient as any);
        assert(session.status === 'authenticated', `Expected authenticated session, got ${session.status}`);
        assert(session.serverVerifiedRole === 'dentist', 'Expected server-verified dentist role');
        assert(getActiveBranchId() === 'main', `Expected branch auto-recovered to main, got ${getActiveBranchId()}`);

        const pending = getPendingSecurityPurgePromise();
        assert(pending !== null, 'Branch recovery must invoke tracked security purge');
        const ok = await pending;
        // Without IndexedDB, purge fails closed cleanly (persists sentinel in localStorage) with zero TypeError!
        assert(ok === false, 'Without IndexedDB, fail-closed purge must report false while persisting sentinel');
        assert(ls.map.has(CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY), 'Pending-purge sentinel must persist to partial window localStorage');
        assert(getLastSecurityPurgeStatus().status === 'failed', 'Purge audit must honestly record failed when IDB unavailable');
        assert(unhandled.length === 0, `Zero unhandled rejections allowed, got ${unhandled.length}`);
      } finally {
        process.off('unhandledRejection', onUnhandled);
        setRuntimeAuthSnapshot({ status: 'unauthenticated', serverVerifiedRole: null, tenantId: null, sessionId: null });
        resetSecurityPurgeAuditForTest();
        resetClinicalDraftVaultMemoryForBrowserReopenTest();
        restoreGlobals(prev);
      }
    })
  );

  // TEST 3: Unavailable AND throwing `BroadcastChannel` constructor
  results.push(
    await runCase('INC004-03: Unavailable and throwing BroadcastChannel preserves session revocation, epoch rotation, and purge protection', async () => {
      const env = installIsolatedBrowserVaultHarness({ withBroadcastChannel: false });
      try {
        assert(hasBroadcastChannelCapability() === false, 'BroadcastChannel must report unavailable');
        assert(createSafeBroadcastChannel('test_unavailable') === null, 'createSafeBroadcastChannel returns null when absent');

        const scope = { tenantId: 't_bc', branchId: 'main', userId: 'u_bc_1' };
        configureClinicalDraftSessionScopeResolver(() => scope);
        setClinicalDraftRuntimeAuthStatus('authenticated');
        setClinicalDraftRuntimeSessionId('sid_bc_unavail_1');

        const draftKey = { patientId: 'pat_bc_1', formKey: 'clinical_note' };
        const saved = await saveProtectedClinicalDraft(draftKey, { note: 'BC_OFF_PROTECTED' });
        assert(saved === true, 'Draft save must succeed without BroadcastChannel');

        // Now inject a BroadcastChannel constructor that throws SecurityError
        (globalThis as Record<string, unknown>).BroadcastChannel = class ThrowingBroadcastChannel {
          constructor() {
            throw new Error('SecurityError: BroadcastChannel blocked in restricted WebView');
          }
        };
        assert(hasBroadcastChannelCapability() === true, 'Constructor function exists');
        assert(createSafeBroadcastChannel('test_throwing') === null, 'Throwing BroadcastChannel must be safely caught');

        resetClinicalDraftVaultMemoryForBrowserReopenTest();
        setClinicalDraftRuntimeAuthStatus('authenticated');
        setClinicalDraftRuntimeSessionId('sid_bc_unavail_1');
        const epochBefore = getDraftVaultPurgeEpochCounter();
        const purged = await purgeAllProtectedClinicalDrafts('sign_out');
        assert(purged === true, 'Vault purge must still succeed when BroadcastChannel throws');
        assert(getDraftVaultPurgeEpochCounter() > epochBefore, 'Purge epoch must still advance');
        assert(isClinicalDraftSessionRevoked('sid_bc_unavail_1') === true, 'Session revocation must still persist');
        const audit = await inspectEncryptedDraftVaultForAudit();
        assert(audit.keyCount === 0 && audit.ciphertextCount === 0, 'IndexedDB keys and ciphertexts must be fully wiped');
      } finally {
        env.cleanup();
      }
    })
  );

  // TEST 4: Auth transitions & branch switching isolation
  results.push(
    await runCase('INC004-04: Auth state transitions and branch switches enforce immediate revocation and purge without false triggers', async () => {
      const env = installIsolatedBrowserVaultHarness();
      try {
        let activeBranch = 'main';
        const scope = () => ({ tenantId: 't_switch', branchId: activeBranch, userId: 'u_switch_1' });
        configureClinicalDraftSessionScopeResolver(scope);

        setRuntimeAuthSnapshot({
          status: 'authenticated',
          serverVerifiedRole: 'dentist',
          tenantId: 't_switch',
          sessionId: 'sid_switch_01',
        });
        assert(getRuntimeAuthStatus() === 'authenticated', 'Runtime auth must be authenticated');

        setActiveBranchId('main');
        const draftKey = { patientId: 'pat_sw_1', formKey: 'treatment_plan' };
        assert((await saveProtectedClinicalDraft(draftKey, { tooth: '14' })) === true, 'Save in main branch must succeed');

        // Switching to a different branch MUST purge protected drafts and rotate epoch
        const epochBeforeBranchSwitch = getDraftVaultPurgeEpochCounter();
        activeBranch = 'north';
        setActiveBranchId('north');
        const branchPurge = getPendingSecurityPurgePromise();
        assert(branchPurge !== null, 'Branch change main->north must start tracked purge');
        assert((await branchPurge) === true, 'Branch change purge must succeed');
        assert(getDraftVaultPurgeEpochCounter() > epochBeforeBranchSwitch, 'Branch switch must rotate purge epoch');
        const afterSwitchAudit = await inspectEncryptedDraftVaultForAudit();
        assert(afterSwitchAudit.ciphertextCount === 0, 'Main branch draft must be wiped on branch switch');

        // Transitioning authenticated -> unauthorized MUST revoke session and purge drafts
        setClinicalDraftRuntimeSessionId('sid_switch_02');
        assert((await saveProtectedClinicalDraft(draftKey, { tooth: '24' })) === true, 'Save in north branch must succeed');
        setRuntimeAuthSnapshot({ status: 'unauthorized', serverVerifiedRole: null, tenantId: null, sessionId: null });
        const revokePurge = getPendingSecurityPurgePromise();
        assert(revokePurge !== null, 'Auth revocation must trigger tracked purge');
        assert((await revokePurge) === true, 'Auth revocation purge must complete');
        assert(getClinicalDraftRuntimeSessionId() === null, 'Active session ID must be cleared on unauthorized');
        assert(isClinicalDraftSessionRevoked('sid_switch_02') === true, 'Previous session ID must be revoked on unauthorized');
      } finally {
        env.cleanup();
      }
    })
  );

  // TEST 5: Rejected async purge operations & failed IndexedDB clear (fail-closed, zero false success)
  results.push(
    await runCase('INC004-05: Rejected async purge and IndexedDB clear failure report failed status, fire alert event, and produce zero unhandled rejections', async () => {
      const env = installIsolatedBrowserVaultHarness();
      const unhandled: unknown[] = [];
      const onUnhandled = (reason: unknown) => unhandled.push(reason);
      process.on('unhandledRejection', onUnhandled);
      try {
        // Part A: Rejected async purge executor during branch switch
        setActiveBranchId('main');
        setSecurityPurgeExecutorForTest(async () => {
          throw new Error('injected_async_purge_rejection');
        });

        setActiveBranchId('north');
        const rejPromise = getPendingSecurityPurgePromise();
        assert(rejPromise !== null, 'Branch switch must return tracked purge promise');
        const rejResult = await rejPromise;
        assert(rejResult === false, 'Rejected purge MUST resolve false (never report false success)');

        const rejStatus = getLastSecurityPurgeStatus();
        assert(rejStatus.status === 'failed', `Expected status=failed, got ${rejStatus.status}`);
        assert(rejStatus.ok === false, 'Expected ok=false on rejected purge');
        assert(rejStatus.reason === 'branch_switched', `Expected reason=branch_switched, got ${rejStatus.reason}`);
        assert(
          typeof rejStatus.error === 'string' && rejStatus.error.includes('injected_async_purge_rejection'),
          `Expected preserved error message, got ${String(rejStatus.error)}`
        );
        assert(
          env.dispatchedEvents.some((e) => e.type === 'minadental-security-purge-failed'),
          'Failed purge must emit minadental-security-purge-failed event'
        );

        // Part B: Real purgeAllProtectedClinicalDrafts failing IndexedDB clear -> must fail closed with pending sentinel
        setSecurityPurgeExecutorForTest(null);
        const scope = { tenantId: 't_fail', branchId: 'north', userId: 'u_fail_1' };
        configureClinicalDraftSessionScopeResolver(() => scope);
        setClinicalDraftRuntimeAuthStatus('authenticated');
        setClinicalDraftRuntimeSessionId('sid_fail_idb_1');
        assert(
          (await saveProtectedClinicalDraft({ patientId: 'p_fail', formKey: 'note' }, { text: 'SECRET_PHI' })) === true,
          'Draft save before fault injection must succeed'
        );

        env.setIdbFailMode('clear_error');
        setActiveBranchId('main');
        const idbFailPromise = getPendingSecurityPurgePromise();
        assert(idbFailPromise !== null, 'Real purge must be tracked');
        const idbFailOk = await idbFailPromise;
        assert(idbFailOk === false, 'IndexedDB clear failure MUST report false');
        assert(getLastSecurityPurgeStatus().status === 'failed', 'Audit status must be failed on IDB error');
        assert(getLastSecurityPurgeStatus().ok === false, 'Audit ok must be false on IDB error');
        assert(
          env.lsMap.has(CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY),
          'Pending purge sentinel must remain persisted when IDB clear fails'
        );
        assert(getLastDraftVaultError() !== null, 'Draft vault error must be recorded');
        assert(unhandled.length === 0, `Zero unhandled rejections allowed, got ${unhandled.length}`);
      } finally {
        process.off('unhandledRejection', onUnhandled);
        setSecurityPurgeExecutorForTest(null);
        env.setIdbFailMode('none');
        env.cleanup();
      }
    })
  );

  // TEST 6: Cross-tab revocation via BroadcastChannel
  results.push(
    await runCase('INC004-06: Cross-tab BroadcastChannel purge signal immediately revokes session and blocks stale draft recovery', async () => {
      const env = installIsolatedBrowserVaultHarness({ withBroadcastChannel: true });
      try {
        resetClinicalDraftVaultMemoryForBrowserReopenTest();
        const scope = { tenantId: 't_xtab', branchId: 'main', userId: 'u_xtab_1' };
        configureClinicalDraftSessionScopeResolver(() => scope);
        setClinicalDraftRuntimeAuthStatus('authenticated');
        setClinicalDraftRuntimeSessionId('sid_xtab_01');

        const draftKey = { patientId: 'pat_xtab_1', formKey: 'clinical_note' };
        assert(
          (await saveProtectedClinicalDraft(draftKey, { note: 'TAB1_SECRET_NOTE' })) === true,
          'Tab 1 must save encrypted draft'
        );

        const epochBefore = getDraftVaultPurgeEpochCounter();
        // Simulate Tab 2 broadcasting a cross-tab sign_out revocation
        const tab2Channel = new env.MockBroadcastChannel(CLINICAL_DRAFT_BROADCAST_CHANNEL_NAME);
        tab2Channel.postMessage({
          type: 'VAULT_PURGE_START',
          senderId: 'tab_remote_peer_02',
          reason: 'sign_out',
          epoch: epochBefore + 1,
          revokedSessionId: 'sid_xtab_01',
          timestamp: Date.now(),
        });

        assert(getDraftVaultPurgeEpochCounter() > epochBefore, 'Cross-tab signal must advance local purge epoch');
        assert(isClinicalDraftSessionRevoked('sid_xtab_01') === true, 'Cross-tab signal must immediately revoke sessionId');

        const recovered = await loadProtectedClinicalDraft(draftKey);
        assert(recovered === null, 'Draft recovery MUST fail closed after cross-tab revocation');
        tab2Channel.close();
      } finally {
        env.cleanup();
      }
    })
  );

  // TEST 7: Protected draft preservation & authorized recovery
  results.push(
    await runCase('INC004-07: Protected clinical drafts preserve encrypted data and recover only for matching authorized session/branch', async () => {
      const env = installIsolatedBrowserVaultHarness();
      try {
        resetClinicalDraftVaultMemoryForBrowserReopenTest();
        let activeBranch = 'main';
        configureClinicalDraftSessionScopeResolver(() => ({
          tenantId: 't_recover',
          branchId: activeBranch,
          userId: 'u_recover_1',
        }));
        setClinicalDraftRuntimeAuthStatus('authenticated');
        setClinicalDraftRuntimeSessionId('sid_recover_01');

        const draftKey = { patientId: 'pat_rec_1', formKey: 'treatment_note' };
        const payload = { diagnosis: 'SYNTH_ENDODONTIC_PLAN', toothNumber: '36' };
        assert((await saveProtectedClinicalDraft(draftKey, payload)) === true, 'Authorized save must succeed');

        // Same authorized session + branch -> MUST recover intact
        const loaded = await loadProtectedClinicalDraft<typeof payload>(draftKey);
        assert(loaded !== null, 'Matching authorized session must recover draft');
        assert(loaded.values.diagnosis === 'SYNTH_ENDODONTIC_PLAN', 'Recovered payload diagnosis must match');
        assert(loaded.values.toothNumber === '36', 'Recovered payload toothNumber must match');

        // Mismatched branch -> MUST fail closed
        activeBranch = 'north';
        const wrongBranchLoad = await loadProtectedClinicalDraft<typeof payload>(draftKey);
        assert(wrongBranchLoad === null, 'Different branch MUST NOT decrypt main-branch draft');

        // Return to authorized branch -> original draft still intact
        activeBranch = 'main';
        const stillIntact = await loadProtectedClinicalDraft<typeof payload>(draftKey);
        assert(stillIntact?.values.toothNumber === '36', 'Authorized branch recovery remains intact');

        // Clean purge -> draft removed, new authorized session can save & recover cleanly
        assert((await purgeAllProtectedClinicalDrafts('session_reset')) === true, 'Clean purge must succeed');
        assert((await loadProtectedClinicalDraft<typeof payload>(draftKey)) === null, 'Purged draft must not recover');

        setClinicalDraftRuntimeSessionId('sid_recover_02');
        assert((await saveProtectedClinicalDraft(draftKey, { diagnosis: 'POST_RESET_PLAN', toothNumber: '46' })) === true, 'New session save must succeed');
        const postReset = await loadProtectedClinicalDraft<typeof payload>(draftKey);
        assert(postReset?.values.toothNumber === '46', 'New authorized session must recover its own draft');
      } finally {
        env.cleanup();
      }
    })
  );

  // TEST 8: Strict test fixture isolation & cleanup
  results.push(
    await runCase('INC004-08: Harness teardown restores exact global descriptors and resets vault/auth state with zero leakage', async () => {
      const baseline = captureGlobals();
      const env = installIsolatedBrowserVaultHarness({ withBroadcastChannel: true, withWindowListeners: true });
      assert(hasIndexedDbCapability() === true, 'Harness provides indexedDB');
      assert(hasCacheStorageCapability() === false, 'Harness omits caches');

      setRuntimeAuthSnapshot({
        status: 'authenticated',
        serverVerifiedRole: 'manager',
        tenantId: 't_leak_check',
        sessionId: 'sid_leak_check',
      });
      setActiveBranchId('north');
      await getPendingSecurityPurgePromise();

      env.cleanup();

      const after = captureGlobals();
      assert(after.hasWindow === baseline.hasWindow && after.windowVal === baseline.windowVal, 'window descriptor must be restored identically');
      assert(after.hasDocument === baseline.hasDocument && after.documentVal === baseline.documentVal, 'document descriptor must be restored identically');
      assert(after.hasLocalStorage === baseline.hasLocalStorage && after.localStorageVal === baseline.localStorageVal, 'localStorage descriptor must be restored identically');
      assert(after.hasIndexedDb === baseline.hasIndexedDb && after.indexedDbVal === baseline.indexedDbVal, 'indexedDB descriptor must be restored identically');
      assert(
        after.hasBroadcastChannel === baseline.hasBroadcastChannel && after.broadcastChannelVal === baseline.broadcastChannelVal,
        'BroadcastChannel descriptor must be restored identically'
      );
      assert(getRuntimeAuthStatus() === 'unauthenticated', 'Auth status must reset to unauthenticated');
      assert(getClinicalDraftRuntimeSessionId() === null, 'Session ID must reset to null');
      assert(getLastSecurityPurgeStatus().status === 'idle', 'Purge audit status must reset to idle');
      assert(getPendingSecurityPurgePromise() === null, 'Pending purge promise must reset to null');
    })
  );

  return results;
}
