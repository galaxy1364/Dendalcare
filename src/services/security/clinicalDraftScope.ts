/**
 * Leaf module for clinical draft isolation scope and auth status snapshot.
 * Zero internal imports to prevent ESM circular dependencies across authService,
 * clinicalDraftVault, and FormEngine.
 */

export type ClinicalDraftAuthStatus = 'authenticated' | 'unauthenticated' | 'unauthorized';

export interface ClinicalDraftScope {
  tenantId?: string;
  branchId?: string;
  userId?: string;
  patientId?: string | null;
  formKey: string;
  sessionId?: string | null;
}

export type ClinicalDraftKeyInput = string | ClinicalDraftScope;

const DEFAULT_SESSION_SCOPE_RESOLVER = () => ({
  tenantId: 'default_tenant',
  branchId: 'main',
  userId: 'anonymous_session',
});

let activeSessionScopeResolver: () => { tenantId: string; branchId: string; userId: string } =
  DEFAULT_SESSION_SCOPE_RESOLVER;

let runtimeDraftAuthStatus: ClinicalDraftAuthStatus = 'unauthenticated';
let runtimeDraftSessionId: string | null = null;
const revokedDraftSessionIds = new Set<string>();
let ephemeralSessionCounter = 0;

function generateEphemeralSessionId(): string {
  ephemeralSessionCounter += 1;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `eph_${hex}_${ephemeralSessionCounter}`;
  }
  return `eph_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${ephemeralSessionCounter}`;
}

export function revokeClinicalDraftSessionId(sessionId: string | null | undefined): void {
  const clean = typeof sessionId === 'string' ? sessionId.trim() : '';
  if (!clean) return;
  revokedDraftSessionIds.add(clean);
  if (runtimeDraftSessionId === clean) {
    runtimeDraftSessionId = null;
  }
}

export function isClinicalDraftSessionRevoked(sessionId: string | null | undefined): boolean {
  const clean = typeof sessionId === 'string' ? sessionId.trim() : '';
  if (!clean) return false;
  return revokedDraftSessionIds.has(clean);
}

export function clearRevokedClinicalDraftSessionsForTest(): void {
  revokedDraftSessionIds.clear();
}

export function setClinicalDraftRuntimeAuthStatus(status: ClinicalDraftAuthStatus): void {
  const prevSessionId = runtimeDraftSessionId;
  runtimeDraftAuthStatus = status;
  if (status !== 'authenticated') {
    if (prevSessionId) {
      revokedDraftSessionIds.add(prevSessionId);
    }
    runtimeDraftSessionId = null;
  } else if (!runtimeDraftSessionId) {
    runtimeDraftSessionId = generateEphemeralSessionId();
  }
}

export function getClinicalDraftRuntimeAuthStatus(): ClinicalDraftAuthStatus {
  return runtimeDraftAuthStatus;
}

export function setClinicalDraftRuntimeSessionId(sessionId: string | null): void {
  const clean = typeof sessionId === 'string' ? sessionId.trim() : '';
  if (clean && revokedDraftSessionIds.has(clean)) {
    // Fail closed: a revoked session ID MUST NEVER be reactivated in the same runtime.
    runtimeDraftSessionId = null;
    return;
  }
  runtimeDraftSessionId = clean || null;
}

export function getClinicalDraftRuntimeSessionId(): string | null {
  return runtimeDraftSessionId;
}

export function getActiveClinicalDraftSessionScope(): {
  tenantId: string;
  branchId: string;
  userId: string;
} {
  return activeSessionScopeResolver();
}

export function configureClinicalDraftSessionScopeResolver(
  resolver: (() => { tenantId: string; branchId: string; userId: string }) | null
): void {
  activeSessionScopeResolver = resolver ?? DEFAULT_SESSION_SCOPE_RESOLVER;
}

export function normalizeClinicalDraftScope(
  input: ClinicalDraftKeyInput
): Required<Omit<ClinicalDraftScope, 'patientId' | 'sessionId'>> & {
  patientId: string;
  sessionId?: string;
} {
  const active = activeSessionScopeResolver();
  if (typeof input === 'string') {
    return {
      tenantId: active.tenantId || 'default_tenant',
      branchId: active.branchId || 'main',
      userId: active.userId || 'anonymous_session',
      patientId: 'none',
      formKey: input,
      ...(runtimeDraftSessionId ? { sessionId: runtimeDraftSessionId } : {}),
    };
  }
  const effectiveSessionId = (input.sessionId ? String(input.sessionId).trim() : '') || runtimeDraftSessionId || '';
  return {
    tenantId: (input.tenantId ?? active.tenantId) || 'default_tenant',
    branchId: (input.branchId ?? active.branchId) || 'main',
    userId: (input.userId ?? active.userId) || 'anonymous_session',
    patientId: input.patientId ? String(input.patientId) : 'none',
    formKey: input.formKey,
    ...(effectiveSessionId ? { sessionId: effectiveSessionId } : {}),
  };
}

export function buildScopedClinicalDraftKey(input: ClinicalDraftKeyInput): string {
  const s = normalizeClinicalDraftScope(input);
  return `t:${s.tenantId}|b:${s.branchId}|u:${s.userId}|p:${s.patientId}|f:${s.formKey}`;
}
