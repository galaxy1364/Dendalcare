import { rawSupabase, getBackendNamespaceKey } from '@/lib/supabaseCore';
import { purgeClinicalLocalStorageCaches } from '@/services/supabase/scopedCache';
import { clearAllSessionVaultKeys, clearVaultMirrorsForScope } from '@/lib/dataVault';
import { disconnectAllRealtimeChannels } from '@/services/realtime/realtimeHub';
import { clearAllVolatileClinicalDrafts } from '@/design-system/primitives/FormEngine';
import { overlayStack } from '@/platform/overlayStack';
import {
  setClinicalDraftRuntimeAuthStatus,
  setClinicalDraftRuntimeSessionId,
} from '@/services/security/clinicalDraftScope';
import { purgeAllProtectedClinicalDrafts } from '@/services/security/clinicalDraftVault';
import { safeDispatchWindowEvent, safeGetLocalStorage } from '@/platform/browserCapabilities';

export type ClinicBranch = {
  id: string;
  name: string;
  city: string;
};

export const CLINIC_BRANCHES: ClinicBranch[] = [
  { id: 'main', name: 'شعبه مرکزی مینادنتال', city: 'تهران' },
  { id: 'north', name: 'شعبه تخصصی ایمپلنت', city: 'تهران' },
];

export const ACTIVE_BRANCH_KEY = getBackendNamespaceKey('minadental_active_branch_v1');
export const ACTIVE_TENANT_ID = 'minadental_clinic';
let verifiedSessionTenantId: string | null = null;
let verifiedSessionAuthStatus: AuthStatus = 'unauthenticated';
let verifiedSessionServerRole: string | null = null;
let lastKnownActiveBranchId: string | null = null;

export interface SecurityPurgeAuditStatus {
  status: 'idle' | 'pending' | 'completed' | 'failed';
  ok: boolean;
  reason: string | null;
  error: string | null;
  timestamp: string | null;
}

let lastSecurityPurgeStatus: SecurityPurgeAuditStatus = {
  status: 'idle',
  ok: true,
  reason: null,
  error: null,
  timestamp: null,
};
let pendingSecurityPurgePromise: Promise<boolean> | null = null;
let customDraftPurgeExecutor: ((reason: string) => Promise<boolean>) | null = null;

export function getLastSecurityPurgeStatus(): SecurityPurgeAuditStatus {
  return { ...lastSecurityPurgeStatus };
}

export function getPendingSecurityPurgePromise(): Promise<boolean> | null {
  return pendingSecurityPurgePromise;
}

/** Test-only hook for deterministic fault injection of rejected async purge operations */
export function setSecurityPurgeExecutorForTest(fn: ((reason: string) => Promise<boolean>) | null): void {
  customDraftPurgeExecutor = fn;
}

export function resetSecurityPurgeAuditForTest(): void {
  lastSecurityPurgeStatus = { status: 'idle', ok: true, reason: null, error: null, timestamp: null };
  pendingSecurityPurgePromise = null;
  customDraftPurgeExecutor = null;
  lastKnownActiveBranchId = null;
}

function trackSecurityCriticalPurge(reason: string): Promise<boolean> {
  const startedAt = new Date().toISOString();
  lastSecurityPurgeStatus = {
    status: 'pending',
    ok: false,
    reason,
    error: null,
    timestamp: startedAt,
  };

  let rawPromise: Promise<boolean>;
  try {
    rawPromise = customDraftPurgeExecutor
      ? customDraftPurgeExecutor(reason)
      : purgeAllProtectedClinicalDrafts(reason);
  } catch (syncErr) {
    rawPromise = Promise.reject(syncErr);
  }

  const tracked = Promise.resolve(rawPromise).then(
    (ok) => {
      if (ok === true) {
        lastSecurityPurgeStatus = {
          status: 'completed',
          ok: true,
          reason,
          error: null,
          timestamp: new Date().toISOString(),
        };
        return true;
      }
      const errMsg = `Security purge '${reason}' did not complete cleanly (returned false).`;
      lastSecurityPurgeStatus = {
        status: 'failed',
        ok: false,
        reason,
        error: errMsg,
        timestamp: new Date().toISOString(),
      };
      safeDispatchWindowEvent('minadental-security-purge-failed', { ...lastSecurityPurgeStatus });
      return false;
    },
    (err) => {
      const errMsg = err instanceof Error ? err.message : String(err || 'unknown_purge_rejection');
      lastSecurityPurgeStatus = {
        status: 'failed',
        ok: false,
        reason,
        error: errMsg,
        timestamp: new Date().toISOString(),
      };
      if (typeof console !== 'undefined' && typeof console.error === 'function') {
        console.error(`[MinaDental Security Purge Failed] reason=${reason} error=${errMsg}`);
      }
      safeDispatchWindowEvent('minadental-security-purge-failed', { ...lastSecurityPurgeStatus });
      return false;
    }
  );

  pendingSecurityPurgePromise = tracked;
  return tracked;
}

export function getActiveTenantId(): string {
  return verifiedSessionTenantId || ACTIVE_TENANT_ID;
}

export function getRuntimeAuthStatus(): AuthStatus {
  return verifiedSessionAuthStatus;
}

export function getRuntimeServerVerifiedRole(): string | null {
  return verifiedSessionServerRole;
}

export function setRuntimeAuthSnapshot(params: {
  status: AuthStatus;
  serverVerifiedRole?: string | null;
  tenantId?: string | null;
  sessionId?: string | null;
}): void {
  const prevStatus = verifiedSessionAuthStatus;
  const nextStatus = params.status;
  const nextRole = params.serverVerifiedRole ?? null;
  const nextTenant = params.tenantId !== undefined ? params.tenantId : verifiedSessionTenantId;
  const changed =
    verifiedSessionAuthStatus !== nextStatus ||
    verifiedSessionServerRole !== nextRole ||
    verifiedSessionTenantId !== nextTenant;

  verifiedSessionAuthStatus = nextStatus;
  verifiedSessionServerRole = nextRole;
  verifiedSessionTenantId = nextTenant;
  setClinicalDraftRuntimeAuthStatus(nextStatus);
  if (nextStatus === 'authenticated') {
    if (params.sessionId !== undefined) {
      setClinicalDraftRuntimeSessionId(params.sessionId);
    }
  } else {
    setClinicalDraftRuntimeSessionId(null);
  }

  if (nextStatus === 'unauthorized' || (prevStatus === 'authenticated' && nextStatus !== 'authenticated')) {
    clearAllVolatileClinicalDrafts();
    void trackSecurityCriticalPurge(`auth_${nextStatus}`);
  }

  if (changed) {
    safeDispatchWindowEvent('minadental-auth-changed', {
      status: nextStatus,
      serverVerifiedRole: nextRole,
      tenantId: nextTenant,
    });
  }
}

export type AuthStatus = 'authenticated' | 'unauthenticated' | 'unauthorized';

export interface VerifiedSessionState {
  status: AuthStatus;
  supabaseUserId: string | null;
  supabaseEmail: string | null;
  serverVerifiedRole: string | null;
  tenantId: string;
  branchId: string;
  accessibleBranches?: string[];
  allBranches?: boolean;
}

export function isBranchAuthorizedForSession(
  session: Pick<VerifiedSessionState, 'status' | 'serverVerifiedRole' | 'branchId' | 'accessibleBranches' | 'allBranches'>,
  targetBranchId: string
): boolean {
  if (session.status !== 'authenticated') return true;
  if (session.serverVerifiedRole === 'manager' && session.allBranches === true) return true;
  if (Array.isArray(session.accessibleBranches) && session.accessibleBranches.length > 0) {
    return session.accessibleBranches.includes(targetBranchId);
  }
  return session.branchId === targetBranchId;
}

export function getActiveBranchId(): string {
  const ls = safeGetLocalStorage();
  if (ls) {
    try {
      const saved = ls.getItem(ACTIVE_BRANCH_KEY);
      if (saved && CLINIC_BRANCHES.some((b) => b.id === saved)) {
        lastKnownActiveBranchId = saved;
        return saved;
      }
    } catch {
      // fall back to in-memory branch id
    }
  }
  if (lastKnownActiveBranchId && CLINIC_BRANCHES.some((b) => b.id === lastKnownActiveBranchId)) {
    return lastKnownActiveBranchId;
  }
  return 'main';
}

export function setActiveBranchId(branchId: string): string {
  const valid = CLINIC_BRANCHES.some((b) => b.id === branchId) ? branchId : 'main';
  const ls = safeGetLocalStorage();
  let prev: string | null = lastKnownActiveBranchId;
  if (ls) {
    try {
      const stored = ls.getItem(ACTIVE_BRANCH_KEY);
      if (stored) prev = stored;
      ls.setItem(ACTIVE_BRANCH_KEY, valid);
    } catch {
      // Storage persistence unavailable; still enforce in-memory branch & security purge below
    }
  }
  lastKnownActiveBranchId = valid;

  if (prev && prev !== valid) {
    disconnectAllRealtimeChannels();
    purgeClinicalLocalStorageCaches({ branchId: prev });
    clearAllSessionVaultKeys();
    clearAllVolatileClinicalDrafts();
    overlayStack.forceDismissAllForSessionReset();
    void Promise.resolve(clearVaultMirrorsForScope({ branchId: prev })).catch((err) => {
      if (typeof console !== 'undefined' && typeof console.error === 'function') {
        console.error('[MinaDental Branch Mirror Purge Failed]', err instanceof Error ? err.message : String(err));
      }
    });
    void trackSecurityCriticalPurge('branch_switched');
  }
  safeDispatchWindowEvent('minadental-branch-changed', valid);
  return valid;
}

function deterministicFallbackHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `fb_${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export function generateSaltHex(bytes = 12): string {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('CSPRNG (crypto.getRandomValues) is unavailable for salt generation.');
  }
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Computes a salted SHA-256 hash so plaintext PINs/passwords are never stored in storage or synced to cloud settings.
 */
export async function hashSecretWithSalt(secret: string, salt: string): Promise<string> {
  const material = `minadental:${salt}:${secret}`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    try {
      const encoded = new TextEncoder().encode(material);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // fallback below
    }
  }
  return deterministicFallbackHash(material);
}

export function hashSecretSync(secret: string, salt: string): string {
  return deterministicFallbackHash(`minadental:${salt}:${secret}`);
}

export async function verifySaltedSecret(
  candidateSecret: string,
  storedHash?: string,
  storedSalt?: string
): Promise<boolean> {
  if (!storedHash || !storedSalt || !candidateSecret) return false;
  if (storedHash.startsWith('fb_')) {
    return hashSecretSync(candidateSecret, storedSalt) === storedHash;
  }
  const hashed = await hashSecretWithSalt(candidateSecret, storedSalt);
  return hashed === storedHash;
}

const AUTH_SESSION_TIMEOUT_MS = 6_000;

export type AuthoritativeClinicRole = 'manager' | 'dentist' | 'secretary' | 'assistant';

export interface ClinicMembershipRow {
  tenant_id?: string | null;
  branch_id?: string | null;
  role?: string | null;
  active?: boolean | null;
  all_branches?: boolean | null;
}

const VALID_CLINIC_ROLES = new Set<AuthoritativeClinicRole>([
  'manager',
  'dentist',
  'secretary',
  'assistant',
]);

const ROLE_PRECEDENCE: Record<AuthoritativeClinicRole, number> = {
  manager: 1,
  dentist: 2,
  secretary: 3,
  assistant: 4,
};

export function resolveMembershipSession(params: {
  userId: string;
  email: string | null;
  requestedBranchId: string;
  memberships: ClinicMembershipRow[] | null | undefined;
  membershipError?: unknown;
}): VerifiedSessionState {
  const unauthorizedFallback: VerifiedSessionState = {
    status: 'unauthorized',
    supabaseUserId: params.userId,
    supabaseEmail: params.email,
    serverVerifiedRole: null,
    tenantId: '',
    branchId: params.requestedBranchId,
  };

  if (params.membershipError || !Array.isArray(params.memberships) || params.memberships.length === 0) {
    return unauthorizedFallback;
  }

  const validActive = params.memberships.filter((m) => {
    if (!m || m.active !== true) return false;
    const role = typeof m.role === 'string' ? m.role.trim() : '';
    const tenantId = typeof m.tenant_id === 'string' ? m.tenant_id.trim() : '';
    const branchId = typeof m.branch_id === 'string' ? m.branch_id.trim() : '';
    if (!VALID_CLINIC_ROLES.has(role as AuthoritativeClinicRole)) return false;
    if (!tenantId || !branchId) return false;
    if (m.all_branches === true && role !== 'manager') return false;
    return true;
  });

  const scopedMatches = validActive.filter(
    (m) =>
      m.branch_id === params.requestedBranchId ||
      (m.role === 'manager' && m.all_branches === true)
  );

  if (scopedMatches.length === 0) {
    return unauthorizedFallback;
  }

  scopedMatches.sort((a, b) => {
    const rankA = ROLE_PRECEDENCE[String(a.role).trim() as AuthoritativeClinicRole] ?? 99;
    const rankB = ROLE_PRECEDENCE[String(b.role).trim() as AuthoritativeClinicRole] ?? 99;
    return rankA - rankB;
  });

  const matched = scopedMatches[0];
  const hasAllBranchesManager = validActive.some(
    (m) =>
      String(m.tenant_id).trim() === String(matched.tenant_id).trim() &&
      String(m.role).trim() === 'manager' &&
      m.all_branches === true
  );
  return {
    status: 'authenticated',
    supabaseUserId: params.userId,
    supabaseEmail: params.email,
    serverVerifiedRole: String(matched.role).trim(),
    tenantId: String(matched.tenant_id).trim(),
    branchId: params.requestedBranchId,
    allBranches: hasAllBranchesManager,
  };
}

export async function getVerifiedSupabaseSession(
  explicitBranchId?: string,
  client: typeof rawSupabase = rawSupabase
): Promise<VerifiedSessionState> {
  const branchId = explicitBranchId || getActiveBranchId();
  const unauthenticatedFallback: VerifiedSessionState = {
    status: 'unauthenticated',
    supabaseUserId: null,
    supabaseEmail: null,
    serverVerifiedRole: null,
    tenantId: ACTIVE_TENANT_ID,
    branchId,
  };
  let timer: ReturnType<typeof setTimeout> | null = null;
  let currentUnauthorizedFallback: VerifiedSessionState | null = null;
  try {
    const sessionPromise = client.auth.getSession();
    const timeoutPromise = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), AUTH_SESSION_TIMEOUT_MS);
    });
    const result = await Promise.race([sessionPromise, timeoutPromise]);
    if (!result || result.error || !result.data?.session?.user) {
      setRuntimeAuthSnapshot({ status: 'unauthenticated', serverVerifiedRole: null, tenantId: null });
      return unauthenticatedFallback;
    }
    const activeSession = result.data.session;
    const user = activeSession.user;
    const deriveOpaqueSessionId = (): string => {
      try {
        const token = typeof activeSession.access_token === 'string' ? activeSession.access_token : '';
        const parts = token.split('.');
        if (parts.length === 3 && parts[1]) {
          const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
          const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
          const payload = JSON.parse(atob(padded)) as { session_id?: string; sid?: string; iat?: number };
          const sid = payload?.session_id || payload?.sid;
          if (typeof sid === 'string' && sid.trim()) {
            return `sid_${deterministicFallbackHash(`${user.id}|${sid.trim()}`)}`;
          }
        }
      } catch {
        // Fallback to non-reversible hash of session token material
      }
      const rawMaterial =
        (typeof activeSession.refresh_token === 'string' && activeSession.refresh_token) ||
        (typeof activeSession.access_token === 'string' && activeSession.access_token) ||
        user.id;
      return `sess_${deterministicFallbackHash(`${user.id}|${rawMaterial}`)}`;
    };
    const opaqueSessionId = deriveOpaqueSessionId();
    const unauthorizedFallback: VerifiedSessionState = {
      status: 'unauthorized',
      supabaseUserId: user.id,
      supabaseEmail: user.email ?? null,
      serverVerifiedRole: null,
      tenantId: '',
      branchId,
    };
    currentUnauthorizedFallback = unauthorizedFallback;

    // Security (V12/V14/GE-0004): Membership-only server role resolution.
    // Never fall back to client/token app_metadata when clinic_memberships is missing, revoked, or unreachable.
    const rpcFn = (
      client as unknown as {
        rpc?: (fn: string, args?: Record<string, unknown>) => Promise<{ data?: unknown; error?: unknown }>;
      }
    ).rpc;

    let memberships: ClinicMembershipRow[] | null | undefined;
    let memErr: unknown = null;

    const directQuery = await client
      .from('clinic_memberships')
      .select('tenant_id,branch_id,role,active,all_branches')
      .eq('user_id', user.id)
      .eq('active', true);

    memberships = directQuery.data as ClinicMembershipRow[] | null | undefined;
    memErr = directQuery.error;

    // If direct table read errored or returned empty due to strict RLS policy ordering,
    // query the SECURITY DEFINER `app_get_my_verified_memberships()` RPC (still strictly auth.uid()-bound).
    if ((memErr || !Array.isArray(memberships) || memberships.length === 0) && typeof rpcFn === 'function') {
      try {
        const rpcMem = await rpcFn.call(client, 'app_get_my_verified_memberships');
        if (!rpcMem?.error && Array.isArray(rpcMem?.data) && rpcMem.data.length > 0) {
          memberships = rpcMem.data as ClinicMembershipRow[];
          memErr = null;
        }
      } catch {
        // Keep fail-closed direct query outcome
      }
    }

    let resolved = resolveMembershipSession({
      userId: user.id,
      email: user.email ?? null,
      requestedBranchId: branchId,
      memberships,
      membershipError: memErr,
    });

    const validActiveMemberships = Array.isArray(memberships)
      ? memberships.filter((m) => {
          if (!m || m.active !== true) return false;
          const role = typeof m.role === 'string' ? m.role.trim() : '';
          const tId = typeof m.tenant_id === 'string' ? m.tenant_id.trim() : '';
          const bId = typeof m.branch_id === 'string' ? m.branch_id.trim() : '';
          if (!VALID_CLINIC_ROLES.has(role as AuthoritativeClinicRole)) return false;
          if (!tId || !bId) return false;
          if (m.all_branches === true && role !== 'manager') return false;
          return true;
        })
      : [];

    const branchSet = new Set<string>();
    for (const m of validActiveMemberships) {
      if (String(m.role).trim() === 'manager' && m.all_branches === true) {
        for (const br of CLINIC_BRANCHES) branchSet.add(br.id);
      } else if (m.branch_id) {
        branchSet.add(String(m.branch_id).trim());
      }
    }
    const accessibleBranches = Array.from(branchSet);

    // If boot/sign-in did not pin an explicit branch and localStorage held a stale branch,
    // recover to the user's highest-precedence active clinic membership branch instead of locking them out.
    let recoveredBranchId: string | null = null;
    if (!explicitBranchId && (resolved.status !== 'authenticated' || !resolved.tenantId) && validActiveMemberships.length > 0) {
      const ranked = [...validActiveMemberships].sort((a, b) => {
        const rankA = ROLE_PRECEDENCE[String(a.role).trim() as AuthoritativeClinicRole] ?? 99;
        const rankB = ROLE_PRECEDENCE[String(b.role).trim() as AuthoritativeClinicRole] ?? 99;
        return rankA - rankB;
      });
      const candidateBranch = String(ranked[0].branch_id).trim();
      const fallbackResolved = resolveMembershipSession({
        userId: user.id,
        email: user.email ?? null,
        requestedBranchId: candidateBranch,
        memberships: memberships as ClinicMembershipRow[] | null | undefined,
        membershipError: memErr,
      });
      if (fallbackResolved.status === 'authenticated' && fallbackResolved.tenantId) {
        resolved = fallbackResolved;
        recoveredBranchId = candidateBranch;
      }
    }

    if (resolved.status !== 'authenticated' || !resolved.tenantId) {
      setRuntimeAuthSnapshot({ status: 'unauthorized', serverVerifiedRole: null, tenantId: null });
      return {
        ...unauthorizedFallback,
        accessibleBranches,
      };
    }

    // Cross-verify against authoritative Postgres membership-only role resolver when rpc is available
    if (typeof rpcFn === 'function') {
      const rpcRes = await rpcFn.call(client, 'app_resolve_verified_role', {
        target_tenant: resolved.tenantId,
        target_branch: resolved.branchId,
      });
      const rpcRole = typeof rpcRes?.data === 'string' ? rpcRes.data.trim() : '';
      if (rpcRes?.error || !VALID_CLINIC_ROLES.has(rpcRole as AuthoritativeClinicRole)) {
        setRuntimeAuthSnapshot({ status: 'unauthorized', serverVerifiedRole: null, tenantId: null });
        return unauthorizedFallback;
      }
      if (recoveredBranchId) {
        setActiveBranchId(recoveredBranchId);
      }
      setRuntimeAuthSnapshot({
        status: 'authenticated',
        serverVerifiedRole: rpcRole,
        tenantId: resolved.tenantId,
        sessionId: opaqueSessionId,
      });
      return {
        ...resolved,
        serverVerifiedRole: rpcRole,
        accessibleBranches,
      };
    }

    if (recoveredBranchId) {
      setActiveBranchId(recoveredBranchId);
    }
    setRuntimeAuthSnapshot({
      status: 'authenticated',
      serverVerifiedRole: resolved.serverVerifiedRole,
      tenantId: resolved.tenantId,
      sessionId: opaqueSessionId,
    });
    return {
      ...resolved,
      accessibleBranches,
    };
  } catch {
    if (currentUnauthorizedFallback) {
      setRuntimeAuthSnapshot({ status: 'unauthorized', serverVerifiedRole: null, tenantId: null });
      return currentUnauthorizedFallback;
    }
    setRuntimeAuthSnapshot({ status: 'unauthenticated', serverVerifiedRole: null, tenantId: null });
    return unauthenticatedFallback;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function signInWithSupabaseEmail(
  email: string,
  password: string,
  client: typeof rawSupabase = rawSupabase
): Promise<{ ok: boolean; message: string; session?: VerifiedSessionState }> {
  try {
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error || !data?.user) {
      return {
        ok: false,
        message: error?.message || 'احراز هویت سرور ناموفق بود. ایمیل یا رمز عبور را بررسی کنید.',
      };
    }
    const session = await getVerifiedSupabaseSession(undefined, client);
    if (session.status !== 'authenticated') {
      return {
        ok: false,
        message: 'حساب احراز هویت شد، اما عضویت فعال کلینیک برای این شعبه وجود ندارد یا دسترسی لغو شده است.',
        session,
      };
    }
    return {
      ok: true,
      message: `ورود تاییدشده سرور برای ${data.user.email || email} انجام شد.`,
      session,
    };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'خطای ارتباط با سرویس احراز هویت';
    return { ok: false, message: msg };
  }
}

export async function signOutSupabaseSession(): Promise<void> {
  setRuntimeAuthSnapshot({ status: 'unauthenticated', serverVerifiedRole: null, tenantId: null });
  try {
    await rawSupabase.auth.signOut();
  } catch {
    // ignore signout network error
  }
  disconnectAllRealtimeChannels();
  purgeClinicalLocalStorageCaches();
  clearAllSessionVaultKeys();
  clearAllVolatileClinicalDrafts();
  overlayStack.forceDismissAllForSessionReset();
  await trackSecurityCriticalPurge('sign_out');
  await Promise.resolve(clearVaultMirrorsForScope()).catch((err) => {
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error('[MinaDental Sign-Out Mirror Purge Failed]', err instanceof Error ? err.message : String(err));
    }
  });
  safeDispatchWindowEvent('minadental-user-changed', { signedOut: true });
}
