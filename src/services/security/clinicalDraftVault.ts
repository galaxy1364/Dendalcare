/**
 * MinaDental GE-0031 — Encrypted, Scope-Bound Clinical Draft Recovery Vault
 *
 * Security & OWASP PHI Guarantees:
 * 1. ZERO Web Storage PHI (`localStorage` / `sessionStorage` / URLs / cookies are never touched).
 * 2. Encrypts drafts at rest in IndexedDB using WebCrypto `AES-GCM 256` with a non-extractable
 *    `CryptoKey` (`extractable = false`) held inside a dedicated IDB keystore (`draft_keys`).
 * 3. Binds Additional Authenticated Data (AAD) to:
 *    `v1|<projectRef>|<tenantId>|<branchId>|<userId>|<patientId>|<formKey>|<authEpoch>`
 *    Preventing cross-patient, cross-user, cross-branch, cross-tenant, or cross-session replay.
 * 4. Bounded short-lived TTL (15 minutes default) with deterministic expiration purge.
 * 5. Fail-closed cryptographic erasure (`purgeAllProtectedClinicalDrafts`): increments monotonic
 *    `purgeEpochCounter`, aborts any in-flight `getOrCreateDraftKeyRecord` / `saveProtectedClinicalDraft`
 *    writes across every `await` boundary, clears RAM cache, deletes all encrypted ciphertexts,
 *    destroys all non-extractable CryptoKeys, and rotates `authEpoch` immediately on sign-out,
 *    session expiry, unauthorized membership, user switch, or branch switch.
 * 6. Real IndexedDB failure detection (`getLastDraftVaultError` / `'minadental-draft-vault-error'`):
 *    never reports false durability success when IndexedDB is unavailable, blocked, or fails on `put`.
 * 7. Persists `clientRequestId` alongside the encrypted form payload so retrying after an abrupt
 *    offline disconnect/reload reuses the exact same server idempotency key.
 */

import { SUPABASE_PROJECT_REF } from '@/lib/supabaseCore';
import {
  clearRevokedClinicalDraftSessionsForTest,
  getActiveClinicalDraftSessionScope,
  getClinicalDraftRuntimeAuthStatus,
  getClinicalDraftRuntimeSessionId,
  isClinicalDraftSessionRevoked,
  normalizeClinicalDraftScope,
  revokeClinicalDraftSessionId,
  setClinicalDraftRuntimeSessionId,
  type ClinicalDraftKeyInput,
  type ClinicalDraftScope,
} from '@/services/security/clinicalDraftScope';
import {
  createSafeBroadcastChannel,
  hasCacheStorageCapability,
  hasIndexedDbCapability,
  safeAddWindowListener,
  safeDispatchWindowEvent,
} from '@/platform/browserCapabilities';

export const CLINICAL_DRAFT_VAULT_VERSION = 1 as const;
export const DEFAULT_PROTECTED_DRAFT_TTL_MS = 15 * 60 * 1000;
export const CLINICAL_DRAFT_IDB_NAME = `MinaDentalClinicalDraftVault_v1__${SUPABASE_PROJECT_REF}`;
const IDB_VERSION = 1;
const STORE_KEYS = 'draft_keys';
const STORE_CIPHERS = 'draft_ciphertexts';
const KEY_RECORD_ID = 'active_session_draft_key';

export const CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY = `minadental_vault_pending_purge_v1__${SUPABASE_PROJECT_REF}`;
export const CLINICAL_DRAFT_PENDING_PURGE_COOKIE_NAME = `minadental_vault_pending_purge_${SUPABASE_PROJECT_REF.replace(/[^a-zA-Z0-9_]/g, '_')}`;
export const CLINICAL_DRAFT_PENDING_PURGE_CACHE_NAME = `minadental-vault-fence-v1__${SUPABASE_PROJECT_REF}`;
const PENDING_PURGE_CACHE_URL = 'https://vault-fence.minadental.local/pending-purge';
export const CLINICAL_DRAFT_BROADCAST_CHANNEL_NAME = `minadental-clinical-draft-vault-v1__${SUPABASE_PROJECT_REF}`;

export type DraftVaultErrorCode =
  | 'WEBCRYPTO_UNAVAILABLE'
  | 'INDEXEDDB_UNAVAILABLE'
  | 'INDEXEDDB_KEY_PUT_FAILED'
  | 'INDEXEDDB_CIPHER_PUT_FAILED'
  | 'INDEXEDDB_PURGE_FAILED'
  | 'PURGE_SENTINEL_STORAGE_FAILED'
  | 'PURGE_SENTINEL_STATE_UNKNOWN'
  | 'PURGE_INCOMPLETE_RECOVERY_BLOCKED'
  | 'LEGACY_DRAFT_MISSING_SESSION_ID'
  | 'REVOKED_SESSION_BLOCKED'
  | 'UNAUTHORIZED_SESSION'
  | 'PURGED_DURING_WRITE'
  | 'SCOPE_MISMATCH_DURING_WRITE';

export interface DraftVaultFailureInfo {
  code: DraftVaultErrorCode;
  message: string;
  timestamp: number;
  scopeKey?: string;
}

export interface ProtectedDraftEnvelope<T extends Record<string, unknown>> {
  version: typeof CLINICAL_DRAFT_VAULT_VERSION;
  values: T;
  clientRequestId?: string;
  savedAt: number;
  expiresAt: number;
}

export interface StoredEncryptedDraftRecord {
  scopeKey: string;
  projectRef: string;
  tenantId: string;
  branchId: string;
  userId: string;
  patientId: string;
  formKey: string;
  epoch: string;
  sessionId?: string;
  createdWhileAuthenticated: boolean;
  ivBase64: string;
  cipherBase64: string;
  savedAt: number;
  expiresAt: number;
}

interface StoredDraftKeyRecord {
  id: string;
  epoch: string;
  key?: CryptoKey;
  revoked?: boolean;
  createdAt: number;
}

export interface LoadedProtectedDraft<T extends Record<string, unknown>> {
  values: T;
  clientRequestId?: string;
  createdWhileAuthenticated?: boolean;
  savedAt: number;
  expiresAt: number;
}

const memoryEncryptedStore = new Map<string, StoredEncryptedDraftRecord>();
let memoryKeyRecord: StoredDraftKeyRecord | null = null;
let cachedEpoch = '';
let purgeEpochCounter = 0;
let purgeIncompleteBlocked = false;
const revokedKeyEpochs = new Set<string>();
let lastDraftVaultError: DraftVaultFailureInfo | null = null;
const inFlightWriteTasks = new Set<Promise<unknown>>();
let vaultTabInstanceId = `tab_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
let vaultBroadcastChannel: BroadcastChannel | null = null;
let cacheStorageSentinelMutationGen = 0;
let latestRequiredCacheSentinel: { gen: number; payload: PendingPurgeSentinel } | null = null;

export type PendingPurgeSentinelState = 'PRESENT' | 'ABSENT' | 'UNKNOWN';

interface PendingPurgeSentinel {
  pendingPurge: true;
  revokedEpoch?: string;
  failedAt: number;
  sentinelGen?: number;
}

type PendingPurgeSentinelCheckResult =
  | { state: 'PRESENT'; sentinel: PendingPurgeSentinel }
  | { state: 'ABSENT' }
  | { state: 'UNKNOWN'; reason: 'CACHE_STORAGE_TIMEOUT' | 'CACHE_STORAGE_ERROR' };

interface VaultBroadcastMessage {
  type: 'VAULT_PURGE_START' | 'VAULT_PURGE_FAILED' | 'VAULT_PURGE_COMPLETE';
  senderId: string;
  revokedEpoch?: string;
  revokedSessionId?: string;
  reason?: string;
  ts: number;
}

function parsePendingPurgeRaw(raw: string | null | undefined): PendingPurgeSentinel | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingPurgeSentinel>;
    if (parsed && parsed.pendingPurge === true) {
      return {
        pendingPurge: true,
        ...(typeof parsed.revokedEpoch === 'string' && parsed.revokedEpoch ? { revokedEpoch: parsed.revokedEpoch } : {}),
        failedAt: Number(parsed.failedAt || Date.now()),
        ...(typeof parsed.sentinelGen === 'number' && Number.isFinite(parsed.sentinelGen)
          ? { sentinelGen: parsed.sentinelGen }
          : {}),
      };
    }
  } catch {
    // Non-JSON compact marker (e.g. '1') still fails closed!
    if (raw.trim() === '1' || raw.trim() === 'true') {
      return { pendingPurge: true, failedAt: Date.now() };
    }
  }
  return null;
}

function readPendingPurgeCookie(): PendingPurgeSentinel | null {
  try {
    if (typeof document === 'undefined' || typeof document.cookie !== 'string') return null;
    const prefix = `${CLINICAL_DRAFT_PENDING_PURGE_COOKIE_NAME}=`;
    const parts = document.cookie.split(';');
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        const val = decodeURIComponent(trimmed.slice(prefix.length));
        if (val && val !== '0') {
          return {
            pendingPurge: true,
            ...(val !== '1' ? { revokedEpoch: val } : {}),
            failedAt: Date.now(),
          };
        }
      }
    }
  } catch {
    // ignore cookie read errors
  }
  return null;
}

function writePendingPurgeCookie(revokedEpoch?: string): boolean {
  try {
    if (typeof document === 'undefined' || typeof document.cookie !== 'string') return false;
    // ZERO PHI: stores only '1' or random hex epoch (never clinical/patient/user data).
    const safeVal = revokedEpoch && /^[a-f0-9_-]{8,64}$/i.test(revokedEpoch) ? revokedEpoch : '1';
    const secureAttr =
      typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${CLINICAL_DRAFT_PENDING_PURGE_COOKIE_NAME}=${encodeURIComponent(safeVal)}; Path=/; SameSite=Strict; Max-Age=86400${secureAttr}`;
    return readPendingPurgeCookie() !== null;
  } catch {
    return false;
  }
}

function clearPendingPurgeCookie(): void {
  try {
    if (typeof document === 'undefined' || typeof document.cookie !== 'string') return;
    document.cookie = `${CLINICAL_DRAFT_PENDING_PURGE_COOKIE_NAME}=; Path=/; SameSite=Strict; Max-Age=0`;
  } catch {
    // ignore cookie removal errors
  }
}

const CACHE_STORAGE_SENTINEL_TIMEOUT_MS = 500;

function raceWithCacheStorageTimeout<T>(
  work: Promise<T>
): Promise<{ ok: true; value: T } | { ok: false; timedOut: boolean; error?: unknown }> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ ok: false, timedOut: true });
      }
    }, CACHE_STORAGE_SENTINEL_TIMEOUT_MS);
    work
      .then((value) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ ok: true, value });
        }
      })
      .catch((error) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ ok: false, timedOut: false, error });
        }
      });
  });
}

async function readPendingPurgeCacheStorage(): Promise<PendingPurgeSentinelCheckResult> {
  try {
    if (!hasCacheStorageCapability()) {
      return { state: 'ABSENT' };
    }
    const result = await raceWithCacheStorageTimeout<PendingPurgeSentinelCheckResult>(
      (async () => {
        const cache = await caches.open(CLINICAL_DRAFT_PENDING_PURGE_CACHE_NAME);
        const matched = await cache.match(PENDING_PURGE_CACHE_URL);
        if (!matched) return { state: 'ABSENT' };
        const text = await matched.text();
        return {
          state: 'PRESENT',
          sentinel: parsePendingPurgeRaw(text) ?? { pendingPurge: true, failedAt: Date.now() },
        };
      })()
    );
    if (!result.ok) {
      return {
        state: 'UNKNOWN',
        reason: result.timedOut ? 'CACHE_STORAGE_TIMEOUT' : 'CACHE_STORAGE_ERROR',
      };
    }
    return result.value;
  } catch {
    return { state: 'UNKNOWN', reason: 'CACHE_STORAGE_ERROR' };
  }
}

async function writePendingPurgeCacheStorage(
  payload: PendingPurgeSentinel,
  expectedGen: number
): Promise<boolean> {
  try {
    if (!hasCacheStorageCapability() || typeof Response === 'undefined') {
      return false;
    }
    const result = await raceWithCacheStorageTimeout<boolean>(
      (async () => {
        if (cacheStorageSentinelMutationGen !== expectedGen) return false;
        const cache = await caches.open(CLINICAL_DRAFT_PENDING_PURGE_CACHE_NAME);
        if (cacheStorageSentinelMutationGen !== expectedGen) return false;
        await cache.put(
          PENDING_PURGE_CACHE_URL,
          new Response(JSON.stringify(payload), {
            headers: { 'content-type': 'application/json' },
          })
        );
        return true;
      })()
    );
    return result.ok ? result.value : false;
  } catch {
    return false;
  }
}

async function clearPendingPurgeCacheStorage(
  expectedGen: number,
  expectedPurgeCounter: number | undefined,
  clearStartedAt: number
): Promise<void> {
  try {
    if (!hasCacheStorageCapability()) return;
    const isSuperseded = () =>
      cacheStorageSentinelMutationGen !== expectedGen ||
      (expectedPurgeCounter !== undefined && purgeEpochCounter !== expectedPurgeCounter) ||
      purgeIncompleteBlocked ||
      latestRequiredCacheSentinel !== null;

    await raceWithCacheStorageTimeout<void>(
      (async () => {
        if (isSuperseded()) return;
        const cache = await caches.open(CLINICAL_DRAFT_PENDING_PURGE_CACHE_NAME);
        if (isSuperseded()) return;
        const matched = await cache.match(PENDING_PURGE_CACHE_URL);
        if (!matched || isSuperseded()) return;
        const existingText = await matched.text();
        if (isSuperseded()) return;
        const existing = parsePendingPurgeRaw(existingText);
        // Never delete a newer cross-tab or newer-revocation sentinel created after this clear began
        if (
          existing &&
          ((typeof existing.failedAt === 'number' && existing.failedAt > clearStartedAt) ||
            (typeof existing.sentinelGen === 'number' && existing.sentinelGen > expectedGen))
        ) {
          return;
        }
        if (typeof cache.delete === 'function') {
          await cache.delete(PENDING_PURGE_CACHE_URL);
        }
        // Post-delete safety net: if a newer revocation happened while cache.delete was delayed,
        // immediately re-persist the newer revocation's sentinel so it is never lost.
        const required = latestRequiredCacheSentinel;
        if (required && required.gen > expectedGen) {
          void writePendingPurgeCacheStorage(required.payload, required.gen);
        }
      })()
    );
  } catch {
    // ignore CacheStorage cleanup errors
  }
}

function readPendingPurgeSentinelSync(): PendingPurgeSentinel | null {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      const fromLocal = parsePendingPurgeRaw(localStorage.getItem(CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY));
      if (fromLocal) return fromLocal;
    }
  } catch {
    // fall through to backup persistent channels
  }
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage) {
      const fromSession = parsePendingPurgeRaw(sessionStorage.getItem(CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY));
      if (fromSession) return fromSession;
    }
  } catch {
    // fall through to cookie channel
  }
  return readPendingPurgeCookie();
}

async function readPendingPurgeSentinelStatusAsync(): Promise<PendingPurgeSentinelCheckResult> {
  const syncSentinel = readPendingPurgeSentinelSync();
  if (syncSentinel) return { state: 'PRESENT', sentinel: syncSentinel };
  return await readPendingPurgeCacheStorage();
}

async function writePendingPurgeSentinel(
  revokedEpoch?: string
): Promise<{ persisted: boolean; channels: string[] }> {
  // ZERO PHI: stores only opaque boolean flag, timestamp, generation, and random hex epoch (never clinical/patient/user data).
  cacheStorageSentinelMutationGen += 1;
  const myGen = cacheStorageSentinelMutationGen;
  const payload: PendingPurgeSentinel = {
    pendingPurge: true,
    ...(revokedEpoch ? { revokedEpoch } : {}),
    failedAt: Date.now(),
    sentinelGen: myGen,
  };
  latestRequiredCacheSentinel = { gen: myGen, payload };
  const serialized = JSON.stringify(payload);
  const channels: string[] = [];

  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      localStorage.setItem(CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY, serialized);
      if (localStorage.getItem(CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY)) {
        channels.push('localStorage');
      }
    }
  } catch {
    // LocalStorage failed (QuotaExceededError / SecurityError / disabled); continue to backup channels!
  }

  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage) {
      sessionStorage.setItem(CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY, serialized);
      if (sessionStorage.getItem(CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY)) {
        channels.push('sessionStorage');
      }
    }
  } catch {
    // sessionStorage unavailable
  }

  if (writePendingPurgeCookie(revokedEpoch)) {
    channels.push('cookie');
  }

  if (await writePendingPurgeCacheStorage(payload, myGen)) {
    channels.push('cacheStorage');
  }

  // Only cross-restart persistent channels guarantee survival across full browser close/reopen
  const persisted =
    channels.includes('localStorage') ||
    channels.includes('cookie') ||
    channels.includes('cacheStorage');

  return { persisted, channels };
}

async function clearPendingPurgeSentinel(expectedPurgeCounter?: number): Promise<void> {
  if (expectedPurgeCounter !== undefined && purgeEpochCounter !== expectedPurgeCounter) {
    return;
  }
  cacheStorageSentinelMutationGen += 1;
  const myGen = cacheStorageSentinelMutationGen;
  const clearStartedAt = Date.now();
  latestRequiredCacheSentinel = null;

  try {
    if (typeof localStorage !== 'undefined' && localStorage) {
      localStorage.removeItem(CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY);
    }
  } catch {
    // ignore storage removal errors
  }
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage) {
      sessionStorage.removeItem(CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY);
    }
  } catch {
    // ignore storage removal errors
  }
  clearPendingPurgeCookie();
  await clearPendingPurgeCacheStorage(myGen, expectedPurgeCounter, clearStartedAt);
}

async function getVaultPendingPurgeStateAsync(): Promise<PendingPurgeSentinelState> {
  if (purgeIncompleteBlocked) return 'PRESENT';
  const status = await readPendingPurgeSentinelStatusAsync();
  return status.state;
}

function broadcastVaultEvent(msg: Omit<VaultBroadcastMessage, 'senderId' | 'ts'>): void {
  ensureVaultBroadcastChannel();
  if (!vaultBroadcastChannel) return;
  try {
    const envelope: VaultBroadcastMessage = {
      ...msg,
      senderId: vaultTabInstanceId,
      ts: Date.now(),
    };
    vaultBroadcastChannel.postMessage(envelope);
  } catch {
    // ignore BroadcastChannel post failures
  }
}

function applyCrossTabPurgeSignal(msg: VaultBroadcastMessage): void {
  if (!msg || msg.senderId === vaultTabInstanceId) return;
  if (msg.revokedEpoch) {
    revokedKeyEpochs.add(msg.revokedEpoch);
  }
  if (msg.revokedSessionId) {
    revokeClinicalDraftSessionId(msg.revokedSessionId);
  }
  if (memoryKeyRecord?.epoch) {
    revokedKeyEpochs.add(memoryKeyRecord.epoch);
  }
  purgeEpochCounter += 1;
  memoryEncryptedStore.clear();
  memoryKeyRecord = null;
  cachedEpoch = isWebCryptoUsable() ? generateRandomHex(16) : `${Date.now()}_${purgeEpochCounter}`;

  if (msg.type === 'VAULT_PURGE_START' || msg.type === 'VAULT_PURGE_FAILED') {
    cacheStorageSentinelMutationGen += 1;
  }

  if (msg.type === 'VAULT_PURGE_FAILED') {
    purgeIncompleteBlocked = true;
    recordDraftVaultError(
      'INDEXEDDB_PURGE_FAILED',
      'پاکسازی IndexedDB در تب دیگر با شکست مواجه شد؛ دسترسی به پیش‌نویس‌های باقیمانده در این تب نیز مسدود شد.'
    );
  } else if (msg.type === 'VAULT_PURGE_COMPLETE') {
    purgeIncompleteBlocked = false;
  }

  safeDispatchWindowEvent('minadental-draft-vault-purged', msg);
}

let vaultBroadcastPageHideBound = false;

function closeVaultBroadcastChannel(): void {
  if (!vaultBroadcastChannel) return;
  try {
    vaultBroadcastChannel.onmessage = null;
    vaultBroadcastChannel.close();
  } catch {
    // ignore close errors
  }
  vaultBroadcastChannel = null;
}

function ensureVaultBroadcastChannel(): void {
  if (!vaultBroadcastPageHideBound && safeAddWindowListener('pagehide', closeVaultBroadcastChannel)) {
    vaultBroadcastPageHideBound = true;
  }
  if (vaultBroadcastChannel) return;
  const ch = createSafeBroadcastChannel(CLINICAL_DRAFT_BROADCAST_CHANNEL_NAME);
  if (!ch) {
    vaultBroadcastChannel = null;
    return;
  }
  try {
    ch.onmessage = (event: MessageEvent<VaultBroadcastMessage>) => {
      if (event?.data && typeof event.data === 'object') {
        applyCrossTabPurgeSignal(event.data);
      }
    };
    vaultBroadcastChannel = ch;
  } catch {
    try {
      ch.close();
    } catch {
      // ignore
    }
    vaultBroadcastChannel = null;
  }
}

/**
 * Simulates a full browser close/reopen in unit tests by wiping ONLY volatile
 * JS module memory while preserving persistent IndexedDB, Cookies, CacheStorage, and Web Storage state.
 */
export function resetClinicalDraftVaultMemoryForBrowserReopenTest(): void {
  memoryEncryptedStore.clear();
  memoryKeyRecord = null;
  cachedEpoch = '';
  purgeEpochCounter = 0;
  purgeIncompleteBlocked = false;
  cacheStorageSentinelMutationGen += 1;
  latestRequiredCacheSentinel = null;
  revokedKeyEpochs.clear();
  clearRevokedClinicalDraftSessionsForTest();
  setClinicalDraftRuntimeSessionId(null);
  lastDraftVaultError = null;
  vaultTabInstanceId = `tab_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
  if (vaultBroadcastChannel) {
    try {
      vaultBroadcastChannel.close();
    } catch {
      // ignore close errors
    }
    vaultBroadcastChannel = null;
  }
  ensureVaultBroadcastChannel();
}

export function getLastDraftVaultError(): DraftVaultFailureInfo | null {
  return lastDraftVaultError;
}

export function clearLastDraftVaultError(): void {
  lastDraftVaultError = null;
}

export function getDraftVaultPurgeEpochCounter(): number {
  return purgeEpochCounter;
}

function recordDraftVaultError(
  code: DraftVaultErrorCode,
  message: string,
  scopeKey?: string
): void {
  const errInfo: DraftVaultFailureInfo = {
    code,
    message,
    timestamp: Date.now(),
    ...(scopeKey ? { scopeKey } : {}),
  };
  lastDraftVaultError = errInfo;
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      if (typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('minadental-draft-vault-error', { detail: errInfo }));
      } else {
        window.dispatchEvent({ type: 'minadental-draft-vault-error', detail: errInfo } as unknown as Event);
      }
    } catch {
      // ignore synthetic environment dispatch errors
    }
  }
}

function isSameSessionScope(
  a: Pick<Required<ClinicalDraftScope>, 'tenantId' | 'branchId' | 'userId'>,
  b: Pick<Required<ClinicalDraftScope>, 'tenantId' | 'branchId' | 'userId'>
): boolean {
  return a.tenantId === b.tenantId && a.branchId === b.branchId && a.userId === b.userId;
}

function isWebCryptoUsable(): boolean {
  return Boolean(
    typeof crypto !== 'undefined' &&
      crypto.subtle &&
      typeof crypto.subtle.generateKey === 'function' &&
      typeof crypto.subtle.encrypt === 'function' &&
      typeof crypto.subtle.decrypt === 'function' &&
      typeof crypto.getRandomValues === 'function' &&
      typeof TextEncoder !== 'undefined' &&
      typeof TextDecoder !== 'undefined'
  );
}

function generateRandomHex(byteLength = 16): string {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('CSPRNG unavailable for clinical draft key epoch.');
  }
  const arr = new Uint8Array(byteLength);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function isIndexedDbSupported(): boolean {
  return hasIndexedDbCapability();
}

function openDraftVaultDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbSupported()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CLINICAL_DRAFT_IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_KEYS)) {
          db.createObjectStore(STORE_KEYS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_CIPHERS)) {
          db.createObjectStore(STORE_CIPHERS, { keyPath: 'scopeKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openDraftVaultDb();
  if (!db) return null;
  try {
    return await new Promise<T | null>((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve((req.result as T) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  } finally {
    db.close();
  }
}

async function idbPut<T>(storeName: string, value: T): Promise<boolean> {
  const db = await openDraftVaultDb();
  if (!db) return false;
  try {
    return await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).put(value);
        let reqFailed = false;
        if (req && typeof req === 'object') {
          req.onerror = () => {
            reqFailed = true;
            resolve(false);
          };
        }
        tx.oncomplete = () => resolve(!reqFailed);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  } finally {
    db.close();
  }
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openDraftVaultDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } finally {
    db.close();
  }
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDraftVaultDb();
  if (!db) return [];
  try {
    return await new Promise<T[]>((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as T[]) : []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  } finally {
    db.close();
  }
}

async function idbDeleteStrict(storeName: string, key: string): Promise<boolean> {
  const db = await openDraftVaultDb();
  if (!db) return false;
  try {
    return await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).delete(key);
        let reqFailed = false;
        if (req && typeof req === 'object') {
          req.onerror = () => {
            reqFailed = true;
            resolve(false);
          };
        }
        tx.oncomplete = () => resolve(!reqFailed);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  } finally {
    db.close();
  }
}

async function idbCount(storeName: string): Promise<number> {
  const db = await openDraftVaultDb();
  if (!db) return -1;
  try {
    return await new Promise<number>((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).count();
        req.onsuccess = () => resolve(typeof req.result === 'number' ? req.result : -1);
        req.onerror = () => resolve(-1);
        tx.onerror = () => resolve(-1);
        tx.onabort = () => resolve(-1);
      } catch {
        resolve(-1);
      }
    });
  } finally {
    db.close();
  }
}

async function idbDeleteDatabaseFallback(): Promise<boolean> {
  if (!isIndexedDbSupported() || typeof indexedDB.deleteDatabase !== 'function') {
    return false;
  }
  return await new Promise<boolean>((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(CLINICAL_DRAFT_IDB_NAME);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
      req.onblocked = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

interface IdbPurgeResult {
  ok: boolean;
  error?: string;
  residualKeys: number;
  residualCiphertexts: number;
}

async function idbClearAllStores(): Promise<IdbPurgeResult> {
  if (!isIndexedDbSupported()) {
    return {
      ok: false,
      error: 'INDEXEDDB_UNAVAILABLE',
      residualKeys: -1,
      residualCiphertexts: -1,
    };
  }

  let clearTxOk = false;
  let clearError = '';

  const db = await openDraftVaultDb();
  if (!db) {
    clearError = 'INDEXEDDB_OPEN_FAILED';
  } else {
    try {
      clearTxOk = await new Promise<boolean>((resolve) => {
        try {
          const tx = db.transaction([STORE_KEYS, STORE_CIPHERS], 'readwrite');
          const keyReq = tx.objectStore(STORE_KEYS).clear();
          const cipherReq = tx.objectStore(STORE_CIPHERS).clear();
          let failed = false;
          const markFail = (reason: string) => {
            if (!failed) {
              failed = true;
              clearError = reason;
            }
            resolve(false);
          };
          if (keyReq && typeof keyReq === 'object') {
            keyReq.onerror = () => markFail('INDEXEDDB_KEYS_CLEAR_ERROR');
          }
          if (cipherReq && typeof cipherReq === 'object') {
            cipherReq.onerror = () => markFail('INDEXEDDB_CIPHERS_CLEAR_ERROR');
          }
          tx.oncomplete = () => resolve(!failed);
          tx.onerror = () => markFail('INDEXEDDB_PURGE_TX_ERROR');
          tx.onabort = () => markFail('INDEXEDDB_PURGE_TX_ABORT');
        } catch (err) {
          clearError = err instanceof Error ? err.message : 'INDEXEDDB_PURGE_TX_EXCEPTION';
          resolve(false);
        }
      });
    } finally {
      db.close();
    }
  }

  // Fallback recovery if clear() transaction failed:
  // 1) Explicitly delete key record;
  // 2) Attempt overwriting key record with a revoked tombstone (cryptographically destroys key handle);
  // 3) Attempt dropping the entire IndexedDB database.
  if (!clearTxOk) {
    const keyDeleted = await idbDeleteStrict(STORE_KEYS, KEY_RECORD_ID);
    if (!keyDeleted) {
      await idbPut<StoredDraftKeyRecord>(STORE_KEYS, {
        id: KEY_RECORD_ID,
        epoch: `REVOKED_${Date.now()}`,
        revoked: true,
        createdAt: Date.now(),
      });
    }
    const deletedDb = await idbDeleteDatabaseFallback();
    if (deletedDb) {
      clearTxOk = true;
      clearError = '';
    }
  }

  // Post-purge verification: confirm BOTH stores are genuinely empty (0 keys, 0 ciphertexts)
  const residualKeys = await idbCount(STORE_KEYS);
  const residualCiphertexts = await idbCount(STORE_CIPHERS);
  const verifiedEmpty = clearTxOk && residualKeys === 0 && residualCiphertexts === 0;

  if (!verifiedEmpty) {
    return {
      ok: false,
      error: clearError || 'INDEXEDDB_PURGE_RESIDUAL_DATA',
      residualKeys,
      residualCiphertexts,
    };
  }

  return {
    ok: true,
    residualKeys: 0,
    residualCiphertexts: 0,
  };
}

export function buildClinicalDraftScopeStorageKey(input: ClinicalDraftKeyInput): string {
  const s = normalizeClinicalDraftScope(input);
  return `${SUPABASE_PROJECT_REF}::${s.tenantId}::${s.branchId}::${s.userId}::${s.patientId}::${s.formKey}`;
}

export function buildClinicalDraftAad(params: {
  projectRef?: string;
  tenantId: string;
  branchId: string;
  userId: string;
  patientId: string;
  formKey: string;
  epoch: string;
  sessionId?: string | null;
}): string {
  const projectRef = (params.projectRef || SUPABASE_PROJECT_REF).trim();
  const baseParts = [
    `v${CLINICAL_DRAFT_VAULT_VERSION}`,
    projectRef,
    params.tenantId,
    params.branchId,
    params.userId,
    params.patientId,
    params.formKey,
    params.epoch,
  ];
  if (params.sessionId && params.sessionId.trim()) {
    baseParts.push(params.sessionId.trim());
  }
  return baseParts.join('|');
}

async function getOrCreateDraftKeyRecord(
  createIfMissing: boolean,
  expectedPurgeCounter = purgeEpochCounter
): Promise<StoredDraftKeyRecord | null> {
  if (!isWebCryptoUsable()) {
    recordDraftVaultError(
      'WEBCRYPTO_UNAVAILABLE',
      'موتور رمزنگاری WebCrypto (AES-GCM 256) در این مرورگر در دسترس نیست.'
    );
    return null;
  }
  if (!isIndexedDbSupported()) {
    recordDraftVaultError(
      'INDEXEDDB_UNAVAILABLE',
      'ذخیره‌ساز امن IndexedDB در دسترس نیست؛ پیش‌نویس فقط در حافظه موقت صفحه نگهداری می‌شود.'
    );
    return null;
  }

  if (
    memoryKeyRecord &&
    (!cachedEpoch || memoryKeyRecord.epoch === cachedEpoch) &&
    purgeEpochCounter === expectedPurgeCounter
  ) {
    return memoryKeyRecord;
  }

  const persisted = await idbGet<StoredDraftKeyRecord>(STORE_KEYS, KEY_RECORD_ID);
  if (purgeEpochCounter !== expectedPurgeCounter) {
    return null;
  }

  if (
    persisted?.revoked === true
  ) {
    purgeIncompleteBlocked = true;
    return null;
  }

  if (
    persisted?.key &&
    persisted?.epoch &&
    !revokedKeyEpochs.has(persisted.epoch) &&
    (!cachedEpoch || persisted.epoch === cachedEpoch)
  ) {
    memoryKeyRecord = persisted;
    cachedEpoch = persisted.epoch;
    return persisted;
  }

  if (!createIfMissing) return null;

  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false, // Non-extractable CryptoKey: raw key material can never be exported
    ['encrypt', 'decrypt']
  );
  if (purgeEpochCounter !== expectedPurgeCounter) {
    return null;
  }

  const nextEpoch = generateRandomHex(16);
  const record: StoredDraftKeyRecord = {
    id: KEY_RECORD_ID,
    epoch: nextEpoch,
    key,
    createdAt: Date.now(),
  };

  const keyPersisted = await idbPut(STORE_KEYS, record);
  if (purgeEpochCounter !== expectedPurgeCounter) {
    await idbDelete(STORE_KEYS, KEY_RECORD_ID);
    return null;
  }
  if (!keyPersisted) {
    memoryKeyRecord = null;
    recordDraftVaultError(
      'INDEXEDDB_KEY_PUT_FAILED',
      'ذخیره کلید رمزنگاری پیش‌نویس در IndexedDB با خطا مواجه شد.'
    );
    return null;
  }

  memoryKeyRecord = record;
  cachedEpoch = nextEpoch;
  return record;
}

export async function encryptProtectedClinicalDraftPayload<T extends Record<string, unknown>>(params: {
  key: CryptoKey;
  aad: string;
  values: T;
  clientRequestId?: string;
  ttlMs?: number;
  nowMs?: number;
}): Promise<{ ivBase64: string; cipherBase64: string; savedAt: number; expiresAt: number }> {
  const nowMs = params.nowMs ?? Date.now();
  const ttlMs = Math.max(1000, params.ttlMs ?? DEFAULT_PROTECTED_DRAFT_TTL_MS);
  const expiresAt = nowMs + ttlMs;
  const envelope: ProtectedDraftEnvelope<T> = {
    version: CLINICAL_DRAFT_VAULT_VERSION,
    values: params.values,
    ...(params.clientRequestId ? { clientRequestId: params.clientRequestId } : {}),
    savedAt: nowMs,
    expiresAt,
  };
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encoder = new TextEncoder();
  const plaintext = encoder.encode(JSON.stringify(envelope));
  const aadBytes = encoder.encode(params.aad);

  const encryptedBuf = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: aadBytes as BufferSource,
      tagLength: 128,
    },
    params.key,
    plaintext as BufferSource
  );

  return {
    ivBase64: bytesToBase64(iv),
    cipherBase64: bytesToBase64(new Uint8Array(encryptedBuf)),
    savedAt: nowMs,
    expiresAt,
  };
}

export async function decryptProtectedClinicalDraftPayload<T extends Record<string, unknown>>(params: {
  key: CryptoKey;
  aad: string;
  ivBase64: string;
  cipherBase64: string;
  nowMs?: number;
}): Promise<LoadedProtectedDraft<T> | null> {
  const nowMs = params.nowMs ?? Date.now();
  try {
    const iv = base64ToBytes(params.ivBase64);
    const cipherBytes = base64ToBytes(params.cipherBase64);
    const aadBytes = new TextEncoder().encode(params.aad);

    const plainBuf = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as BufferSource,
        additionalData: aadBytes as BufferSource,
        tagLength: 128,
      },
      params.key,
      cipherBytes as BufferSource
    );

    const parsed = JSON.parse(new TextDecoder().decode(plainBuf)) as ProtectedDraftEnvelope<T>;
    if (
      !parsed ||
      parsed.version !== CLINICAL_DRAFT_VAULT_VERSION ||
      !parsed.values ||
      typeof parsed.values !== 'object' ||
      Number(parsed.expiresAt || 0) <= nowMs
    ) {
      return null;
    }

    return {
      values: parsed.values,
      ...(parsed.clientRequestId ? { clientRequestId: parsed.clientRequestId } : {}),
      savedAt: parsed.savedAt,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    // GCM authentication failed (tampered ciphertext, wrong key, wrong user/branch/patient/epoch)
    return null;
  }
}

export async function saveProtectedClinicalDraft<T extends Record<string, unknown>>(
  draftKey: ClinicalDraftKeyInput | undefined,
  values: T,
  options?: {
    clientRequestId?: string;
    ttlMs?: number;
    nowMs?: number;
  }
): Promise<boolean> {
  if (!draftKey) return false;
  if (!isWebCryptoUsable()) {
    recordDraftVaultError(
      'WEBCRYPTO_UNAVAILABLE',
      'موتور رمزنگاری WebCrypto (AES-GCM 256) در این مرورگر در دسترس نیست.'
    );
    return false;
  }
  if (!isIndexedDbSupported()) {
    recordDraftVaultError(
      'INDEXEDDB_UNAVAILABLE',
      'ذخیره‌ساز امن IndexedDB در دسترس نیست؛ پیش‌نویس فقط در حافظه موقت صفحه نگهداری می‌شود.'
    );
    return false;
  }
  if (getClinicalDraftRuntimeAuthStatus() === 'unauthorized') {
    recordDraftVaultError('UNAUTHORIZED_SESSION', 'نشست کاربری غیرمجاز است؛ ذخیره پیش‌نویس مسدود شد.');
    await purgeAllProtectedClinicalDrafts('unauthorized_write_blocked');
    return false;
  }

  // Synchronously snapshot auth, session, scope, and purge fence BEFORE any await
  // so concurrent logout/user-switch during microtask yields is always fenced.
  let expectedPurgeCounter = purgeEpochCounter;
  const startAuthStatus = getClinicalDraftRuntimeAuthStatus();
  const startSessionId = getClinicalDraftRuntimeSessionId();
  const startSessionScope = getActiveClinicalDraftSessionScope();
  const scope = normalizeClinicalDraftScope(draftKey);

  if (!isSameSessionScope(scope, startSessionScope)) {
    recordDraftVaultError(
      'SCOPE_MISMATCH_DURING_WRITE',
      'دامنه کاربر یا شعبه پیش‌نویس با نشست فعال تطابق ندارد.'
    );
    return false;
  }

  const scopeKey = buildClinicalDraftScopeStorageKey(scope);
  // Authoritative session binding: sessionId MUST be driven by the active runtime session,
  // preventing arbitrary caller draftKey.sessionId overrides from spoofing or bypassing session state.
  const effectiveSessionId = startSessionId || undefined;

  if (!effectiveSessionId || isClinicalDraftSessionRevoked(effectiveSessionId)) {
    recordDraftVaultError(
      'REVOKED_SESSION_BLOCKED',
      'نشست کاربری لغو شده یا فاقد شناسه نشست معتبر است؛ ذخیره پیش‌نویس مسدود شد.',
      scopeKey
    );
    if (effectiveSessionId && isClinicalDraftSessionRevoked(effectiveSessionId)) {
      await purgeAllProtectedClinicalDrafts('revoked_session_write_blocked');
    }
    return false;
  }

  const isStaleOrAborted = (): boolean => {
    if (purgeEpochCounter !== expectedPurgeCounter) {
      recordDraftVaultError(
        'PURGED_DURING_WRITE',
        'ذخیره پیش‌نویس به دلیل خروج کاربر یا تغییر نشست لغو شد.',
        scopeKey
      );
      return true;
    }
    if (isClinicalDraftSessionRevoked(effectiveSessionId)) {
      recordDraftVaultError(
        'REVOKED_SESSION_BLOCKED',
        'شناسه نشست در حین ذخیره پیش‌نویس لغو شد و عملیات متوقف گردید.',
        scopeKey
      );
      return true;
    }
    const currentAuth = getClinicalDraftRuntimeAuthStatus();
    if (currentAuth === 'unauthorized' || (startAuthStatus === 'authenticated' && currentAuth !== 'authenticated')) {
      recordDraftVaultError(
        'PURGED_DURING_WRITE',
        'نشست احراز هویت در حین رمزنگاری پیش‌نویس منقضی یا بسته شد.',
        scopeKey
      );
      return true;
    }
    if (!isSameSessionScope(scope, getActiveClinicalDraftSessionScope())) {
      recordDraftVaultError(
        'SCOPE_MISMATCH_DURING_WRITE',
        'تغییر کاربر یا شعبه در حین ذخیره پیش‌نویس شناسایی شد و عملیات متوقف گردید.',
        scopeKey
      );
      return true;
    }
    return false;
  };

  const pendingPurgeState = await getVaultPendingPurgeStateAsync();
  if (pendingPurgeState === 'UNKNOWN') {
    recordDraftVaultError(
      'PURGE_SENTINEL_STATE_UNKNOWN',
      'وضعیت نشانگر پاکسازی (CacheStorage) نامشخص است؛ ذخیره پیش‌نویس به‌صورت Fail-Closed مسدود شد بدون آن‌که پیش‌نویس معتبر حذف شود.',
      scopeKey
    );
    return false;
  }
  if (pendingPurgeState === 'PRESENT') {
    if (isStaleOrAborted()) {
      return false;
    }
    const counterBeforeRetry = purgeEpochCounter;
    const recoveredPurge = await purgeAllProtectedClinicalDrafts('retry_pending_purge_before_save');
    if (!recoveredPurge) {
      recordDraftVaultError(
        'PURGE_INCOMPLETE_RECOVERY_BLOCKED',
        'پاکسازی قبلی IndexedDB کامل نشده است؛ ذخیره پیش‌نویس جدید تا تکمیل پاکسازی مسدود شد.'
      );
      return false;
    }
    if (purgeEpochCounter === counterBeforeRetry + 1) {
      expectedPurgeCounter = purgeEpochCounter;
    }
  }

  if (isStaleOrAborted()) {
    return false;
  }

  const writeTask = (async (): Promise<boolean> => {
    const keyRecord = await getOrCreateDraftKeyRecord(true, expectedPurgeCounter);
    if (!keyRecord || !keyRecord.key || isStaleOrAborted()) {
      memoryEncryptedStore.delete(scopeKey);
      return false;
    }

    // effectiveSessionId was validated non-empty and non-revoked before writeTask started.

    const aad = buildClinicalDraftAad({
      projectRef: SUPABASE_PROJECT_REF,
      tenantId: scope.tenantId,
      branchId: scope.branchId,
      userId: scope.userId,
      patientId: scope.patientId,
      formKey: scope.formKey,
      epoch: keyRecord.epoch,
      sessionId: effectiveSessionId,
    });

    const encrypted = await encryptProtectedClinicalDraftPayload({
      key: keyRecord.key,
      aad,
      values,
      clientRequestId: options?.clientRequestId,
      ttlMs: options?.ttlMs,
      nowMs: options?.nowMs,
    });

    if (isStaleOrAborted()) {
      memoryEncryptedStore.delete(scopeKey);
      return false;
    }

    const createdWhileAuthenticated = startAuthStatus === 'authenticated';
    const record: StoredEncryptedDraftRecord = {
      scopeKey,
      projectRef: SUPABASE_PROJECT_REF,
      tenantId: scope.tenantId,
      branchId: scope.branchId,
      userId: scope.userId,
      patientId: scope.patientId,
      formKey: scope.formKey,
      epoch: keyRecord.epoch,
      ...(effectiveSessionId ? { sessionId: effectiveSessionId } : {}),
      createdWhileAuthenticated,
      ivBase64: encrypted.ivBase64,
      cipherBase64: encrypted.cipherBase64,
      savedAt: encrypted.savedAt,
      expiresAt: encrypted.expiresAt,
    };

    const persistedToIdb = await idbPut(STORE_CIPHERS, record);
    if (!persistedToIdb) {
      memoryEncryptedStore.delete(scopeKey);
      recordDraftVaultError(
        'INDEXEDDB_CIPHER_PUT_FAILED',
        'ذخیره پایدار پیش‌نویس رمزنگاری‌شده در IndexedDB با شکست مواجه شد.',
        scopeKey
      );
      return false;
    }

    if (isStaleOrAborted()) {
      memoryEncryptedStore.delete(scopeKey);
      await idbDelete(STORE_CIPHERS, scopeKey);
      return false;
    }

    memoryEncryptedStore.set(scopeKey, record);
    lastDraftVaultError = null;
    return true;
  })();

  inFlightWriteTasks.add(writeTask);
  try {
    return await writeTask;
  } finally {
    inFlightWriteTasks.delete(writeTask);
  }
}

export async function loadProtectedClinicalDraft<T extends Record<string, unknown>>(
  draftKey: ClinicalDraftKeyInput | undefined,
  nowMs = Date.now()
): Promise<LoadedProtectedDraft<T> | null> {
  if (!draftKey || !isWebCryptoUsable() || !isIndexedDbSupported()) return null;
  const authStatus = getClinicalDraftRuntimeAuthStatus();
  if (authStatus === 'unauthorized') {
    await purgeAllProtectedClinicalDrafts('unauthorized_read_blocked');
    return null;
  }

  const pendingPurgeState = await getVaultPendingPurgeStateAsync();
  if (pendingPurgeState === 'UNKNOWN') {
    recordDraftVaultError(
      'PURGE_SENTINEL_STATE_UNKNOWN',
      'وضعیت نشانگر پاکسازی (CacheStorage) نامشخص است؛ بازیابی پیش‌نویس به‌صورت Fail-Closed مسدود شد بدون آن‌که پیش‌نویس معتبر حذف شود.'
    );
    return null;
  }
  if (pendingPurgeState === 'PRESENT') {
    recordDraftVaultError(
      'PURGE_INCOMPLETE_RECOVERY_BLOCKED',
      'به‌دلیل شکست پاکسازی قبلی IndexedDB، بازیابی پیش‌نویس باقیمانده مسدود و پاکسازی مجدداً اجرا شد.'
    );
    await purgeAllProtectedClinicalDrafts('retry_pending_purge_on_load');
    return null;
  }

  const startPurgeCounter = purgeEpochCounter;
  const scope = normalizeClinicalDraftScope(draftKey);
  const activeScope = getActiveClinicalDraftSessionScope();
  if (!isSameSessionScope(scope, activeScope)) {
    return null;
  }

  const scopeKey = buildClinicalDraftScopeStorageKey(scope);
  const stored =
    (await idbGet<StoredEncryptedDraftRecord>(STORE_CIPHERS, scopeKey)) ??
    memoryEncryptedStore.get(scopeKey) ??
    null;
  if (!stored || purgeEpochCounter !== startPurgeCounter) return null;

  if (stored.expiresAt <= nowMs) {
    await clearProtectedClinicalDraft(draftKey);
    return null;
  }

  // Fail closed: drafts authored during an authenticated server session MUST NEVER decrypt
  // when the session has expired or is not currently authenticated.
  if (stored.createdWhileAuthenticated && getClinicalDraftRuntimeAuthStatus() !== 'authenticated') {
    return null;
  }

  // Fail closed for legacy drafts without sessionId AND for revoked/mismatched/missing sessions.
  const storedSessionId = typeof stored.sessionId === 'string' ? stored.sessionId.trim() : '';
  // Authoritative session binding: activeSessionId MUST be driven strictly by the active runtime session,
  // preventing any caller draftKey.sessionId override from bypassing session isolation.
  const activeSessionId = getClinicalDraftRuntimeSessionId() || undefined;

  if (!storedSessionId) {
    recordDraftVaultError(
      'LEGACY_DRAFT_MISSING_SESSION_ID',
      'پیش‌نویس قدیمی فاقد شناسه نشست (sessionId) است؛ بازیابی به‌صورت Fail-Closed مسدود و پاکسازی شد.',
      scopeKey
    );
    await purgeAllProtectedClinicalDrafts('legacy_draft_missing_session_id');
    return null;
  }

  if (
    !activeSessionId ||
    storedSessionId !== activeSessionId ||
    isClinicalDraftSessionRevoked(storedSessionId) ||
    isClinicalDraftSessionRevoked(activeSessionId)
  ) {
    recordDraftVaultError(
      'REVOKED_SESSION_BLOCKED',
      'نشست پیش‌نویس لغو شده یا با نشست فعال تطابق ندارد؛ بازیابی به‌صورت Fail-Closed مسدود و پاکسازی شد.',
      scopeKey
    );
    await purgeAllProtectedClinicalDrafts('revoked_session_id_mismatch');
    return null;
  }

  const keyRecord = await getOrCreateDraftKeyRecord(false, startPurgeCounter);
  if (
    !keyRecord ||
    !keyRecord.key ||
    keyRecord.revoked === true ||
    keyRecord.epoch !== stored.epoch ||
    purgeEpochCounter !== startPurgeCounter
  ) {
    await clearProtectedClinicalDraft(draftKey);
    return null;
  }

  const aad = buildClinicalDraftAad({
    projectRef: SUPABASE_PROJECT_REF,
    tenantId: scope.tenantId,
    branchId: scope.branchId,
    userId: scope.userId,
    patientId: scope.patientId,
    formKey: scope.formKey,
    epoch: keyRecord.epoch,
    sessionId: stored.sessionId,
  });

  const decoded = await decryptProtectedClinicalDraftPayload<T>({
    key: keyRecord.key,
    aad,
    ivBase64: stored.ivBase64,
    cipherBase64: stored.cipherBase64,
    nowMs,
  });

  if (!decoded || purgeEpochCounter !== startPurgeCounter) {
    if (!decoded) {
      await clearProtectedClinicalDraft(draftKey);
    }
    return null;
  }

  return {
    ...decoded,
    createdWhileAuthenticated: stored.createdWhileAuthenticated,
  };
}

export async function clearProtectedClinicalDraft(draftKey?: ClinicalDraftKeyInput): Promise<void> {
  if (!draftKey) return;
  const scopeKey = buildClinicalDraftScopeStorageKey(draftKey);
  memoryEncryptedStore.delete(scopeKey);
  await idbDelete(STORE_CIPHERS, scopeKey);
}

/**
 * Cryptographically purges ALL protected clinical drafts:
 * - Synchronously increments `purgeEpochCounter` to fence and abort any in-flight save/key-creation
 * - Clears in-memory encrypted records & key handle
 * - Rotates `cachedEpoch` so any unawaited async decrypt/encrypt fails immediately
 * - Waits for any in-flight write tasks to observe the fence and exit, then clears both
 *   `draft_ciphertexts` and `draft_keys` object stores in IndexedDB
 */
function isSessionRevocationPurgeReason(reason: string): boolean {
  const r = String(reason || '').toLowerCase();
  return (
    r.includes('sign_out') ||
    r.includes('signed_out') ||
    r.includes('logout') ||
    r.includes('auth_unauthenticated') ||
    r.includes('auth_unauthorized') ||
    r.includes('unauthorized') ||
    r.includes('session_expired') ||
    r.includes('revoked_session') ||
    r.includes('user_switched') ||
    r.includes('user_changed')
  );
}

export async function purgeAllProtectedClinicalDrafts(reason = 'security_purge'): Promise<boolean> {
  const previousEpoch = memoryKeyRecord?.epoch || cachedEpoch || '';
  if (previousEpoch) {
    revokedKeyEpochs.add(previousEpoch);
  }
  const activeSessionBeforePurge = getClinicalDraftRuntimeSessionId();
  const revokedSessionId =
    activeSessionBeforePurge && isSessionRevocationPurgeReason(reason)
      ? activeSessionBeforePurge
      : undefined;
  if (revokedSessionId) {
    revokeClinicalDraftSessionId(revokedSessionId);
  }
  purgeEpochCounter += 1;
  const myPurgeCounter = purgeEpochCounter;
  memoryEncryptedStore.clear();
  memoryKeyRecord = null;
  cachedEpoch = isWebCryptoUsable() ? generateRandomHex(16) : `${Date.now()}_${purgeEpochCounter}`;

  try {
    // Immediately propagate purge fence to ALL sibling tabs before awaiting async IndexedDB cleanup
    broadcastVaultEvent({
      type: 'VAULT_PURGE_START',
      revokedEpoch: previousEpoch || undefined,
      revokedSessionId,
      reason,
    });

    const pendingWrites = Array.from(inFlightWriteTasks);
    if (pendingWrites.length > 0) {
      await Promise.allSettled(pendingWrites);
    }

    memoryEncryptedStore.clear();
    memoryKeyRecord = null;

    const purgeResult = await idbClearAllStores();
    if (!purgeResult.ok) {
      purgeIncompleteBlocked = true;
      const sentinelWrite = await writePendingPurgeSentinel(previousEpoch || undefined);
      broadcastVaultEvent({
        type: 'VAULT_PURGE_FAILED',
        revokedEpoch: previousEpoch || undefined,
        revokedSessionId,
        reason,
      });
      if (!sentinelWrite.persisted) {
        recordDraftVaultError(
          'PURGE_SENTINEL_STORAGE_FAILED',
          `پاکسازی IndexedDB (${purgeResult.error || 'unknown'}) و ثبت نشانگر پایدار (LocalStorage/Cookie/Cache) همزمان شکست خوردند؛ بازیابی نشست لغوشده به‌صورت Fail-Closed مسدود ماند.`
        );
      } else {
        recordDraftVaultError(
          'INDEXEDDB_PURGE_FAILED',
          `پاکسازی امن IndexedDB با خطا مواجه شد (${purgeResult.error || 'unknown'})؛ بازیابی داده‌های باقیمانده مسدود شد.`
        );
      }
      return false;
    }

    // If a newer purge started while this IndexedDB clear was in flight, never clear the newer purge's fence.
    if (purgeEpochCounter !== myPurgeCounter) {
      return false;
    }

    purgeIncompleteBlocked = false;
    await clearPendingPurgeSentinel(myPurgeCounter);
    broadcastVaultEvent({
      type: 'VAULT_PURGE_COMPLETE',
      revokedEpoch: previousEpoch || undefined,
      revokedSessionId,
      reason,
    });
    return true;
  } catch (err) {
    // Fail-closed: an unexpected purge exception MUST NEVER report success or leave recovery unblocked.
    purgeIncompleteBlocked = true;
    const errMsg = err instanceof Error ? err.message : String(err || 'unexpected_purge_exception');
    try {
      const sentinelWrite = await writePendingPurgeSentinel(previousEpoch || undefined);
      broadcastVaultEvent({
        type: 'VAULT_PURGE_FAILED',
        revokedEpoch: previousEpoch || undefined,
        revokedSessionId,
        reason,
      });
      if (!sentinelWrite.persisted) {
        recordDraftVaultError(
          'PURGE_SENTINEL_STORAGE_FAILED',
          `خطای غیرمنتظره در پاکسازی امن پیش‌نویس‌ها (${errMsg}) و شکست ثبت نشانگر پایدار؛ بازیابی مسدود ماند.`
        );
      } else {
        recordDraftVaultError(
          'INDEXEDDB_PURGE_FAILED',
          `خطای غیرمنتظره در پاکسازی امن پیش‌نویس‌ها (${errMsg})؛ بازیابی داده‌های باقیمانده مسدود شد.`
        );
      }
    } catch {
      recordDraftVaultError(
        'PURGE_SENTINEL_STORAGE_FAILED',
        `خطای بحرانی در پاکسازی امن پیش‌نویس‌ها (${errMsg})؛ بازیابی مسدود ماند.`
      );
    }
    return false;
  }
}

export async function purgeAuthenticatedDraftsIfSessionExpired(): Promise<boolean> {
  if (getClinicalDraftRuntimeAuthStatus() === 'authenticated') return false;
  let hasAuthBoundDraft = false;
  for (const rec of memoryEncryptedStore.values()) {
    if (rec.createdWhileAuthenticated) {
      hasAuthBoundDraft = true;
      break;
    }
  }
  if (!hasAuthBoundDraft) {
    const persisted = await idbGetAll<StoredEncryptedDraftRecord>(STORE_CIPHERS);
    hasAuthBoundDraft = persisted.some((rec) => rec.createdWhileAuthenticated);
  }
  if (hasAuthBoundDraft || getClinicalDraftRuntimeAuthStatus() === 'unauthorized') {
    return await purgeAllProtectedClinicalDrafts('session_expired_or_unauthorized');
  }
  return false;
}

export async function pruneExpiredProtectedClinicalDrafts(nowMs = Date.now()): Promise<number> {
  let pruned = 0;
  for (const [k, rec] of memoryEncryptedStore.entries()) {
    if (rec.expiresAt <= nowMs) {
      memoryEncryptedStore.delete(k);
      pruned += 1;
    }
  }
  const all = await idbGetAll<StoredEncryptedDraftRecord>(STORE_CIPHERS);
  for (const rec of all) {
    if (rec.expiresAt <= nowMs) {
      await idbDelete(STORE_CIPHERS, rec.scopeKey);
      pruned += 1;
    }
  }
  return pruned;
}

export async function inspectEncryptedDraftVaultForAudit(): Promise<{
  dbName: string;
  keyCount: number;
  ciphertextCount: number;
  memoryCiphertextCount: number;
  purgeEpochCounter: number;
  purgeIncompleteBlocked: boolean;
  hasPendingPurgeSentinel: boolean;
  pendingPurgeSentinelState: PendingPurgeSentinelState;
  lastError: DraftVaultFailureInfo | null;
  records: StoredEncryptedDraftRecord[];
}> {
  const keys = await idbGetAll<StoredDraftKeyRecord>(STORE_KEYS);
  const records = await idbGetAll<StoredEncryptedDraftRecord>(STORE_CIPHERS);
  const sentinelStatus = await readPendingPurgeSentinelStatusAsync();
  const effectiveState: PendingPurgeSentinelState = purgeIncompleteBlocked
    ? 'PRESENT'
    : sentinelStatus.state;
  return {
    dbName: CLINICAL_DRAFT_IDB_NAME,
    keyCount: keys.length,
    ciphertextCount: records.length,
    memoryCiphertextCount: memoryEncryptedStore.size,
    purgeEpochCounter,
    purgeIncompleteBlocked,
    hasPendingPurgeSentinel: effectiveState === 'PRESENT',
    pendingPurgeSentinelState: effectiveState,
    lastError: lastDraftVaultError,
    records,
  };
}

let vaultLifecycleBound = false;
function bindVaultLifecycleListeners(): void {
  if (vaultLifecycleBound) return;
  ensureVaultBroadcastChannel();
  const onUserChanged = () => {
    void purgeAllProtectedClinicalDrafts('user_changed_event').catch(() => false);
  };
  const onBranchChanged = () => {
    void purgeAllProtectedClinicalDrafts('branch_changed_event').catch(() => false);
  };
  const onStorage = (event: Event) => {
    const storageEvent = event as StorageEvent;
    if (storageEvent.key === CLINICAL_DRAFT_PENDING_PURGE_SENTINEL_KEY && storageEvent.newValue) {
      applyCrossTabPurgeSignal({
        type: 'VAULT_PURGE_FAILED',
        senderId: 'storage_event',
        ts: Date.now(),
      });
    }
  };
  const boundUser = safeAddWindowListener('minadental-user-changed', onUserChanged);
  const boundBranch = safeAddWindowListener('minadental-branch-changed', onBranchChanged);
  const boundStorage = safeAddWindowListener('storage', onStorage);
  if (boundUser && boundBranch && boundStorage) {
    vaultLifecycleBound = true;
  }
}

bindVaultLifecycleListeners();
