import type { SectionId } from '@/lib/sections';
import type { AppRouteId } from '@/lib/navigationStack';
import { getActiveClinicalDraftSessionScope } from '@/design-system/primitives/FormEngine';
import { safeAddWindowListener, safeDispatchWindowEvent } from '@/platform/browserCapabilities';

export interface DeepLinkPayload {
  section: AppRouteId;
  recordId?: string;
  subTab?: string;
  query?: string;
  date?: string;
  filters?: Record<string, string>;
}

export const GLOBAL_FOCUS_EVENT = 'minadental-global-focus';

const VALID_SECTIONS = new Set<AppRouteId>([
  'dashboard',
  'services',
  'customize_services',
  'reports',
  'patients',
  'patient_form',
  'appointments',
  'appointment_form',
  'calendar',
  'treatments',
  'treatment_form',
  'lab',
  'implants',
  'finance',
  'inventory',
  'reminders',
  'staff',
  'messages',
  'settings',
]);

interface ScopedPendingDeepLink {
  scopeKey: string;
  payload: DeepLinkPayload;
}

let pendingDeepLink: ScopedPendingDeepLink | null = null;
const deepLinkListeners = new Set<(payload: DeepLinkPayload) => void>();
let deepLinkCleanupBound = false;

function currentSessionScopeKey(): string {
  const scope = getActiveClinicalDraftSessionScope();
  return `t:${scope.tenantId}|b:${scope.branchId}|u:${scope.userId}`;
}

function bindDeepLinkSessionCleanup(): void {
  if (deepLinkCleanupBound) return;
  const clear = () => {
    pendingDeepLink = null;
  };
  const attached =
    safeAddWindowListener('minadental-user-changed', clear) &&
    safeAddWindowListener('minadental-branch-changed', clear) &&
    safeAddWindowListener('minadental-tenant-changed', clear) &&
    safeAddWindowListener('minadental-auth-changed', (ev: Event) => {
      const detail = (ev as CustomEvent<{ status?: string }>).detail;
      if (detail?.status && detail.status !== 'authenticated') {
        clear();
      }
    }) &&
    safeAddWindowListener('pagehide', clear);
  if (attached) {
    deepLinkCleanupBound = true;
  }
}

bindDeepLinkSessionCleanup();

export function validateDeepLink(raw: Partial<DeepLinkPayload> | null | undefined): DeepLinkPayload | null {
  if (!raw || !raw.section || !VALID_SECTIONS.has(raw.section)) return null;
  return {
    section: raw.section,
    recordId: raw.recordId ? String(raw.recordId).trim() : undefined,
    subTab: raw.subTab ? String(raw.subTab).trim() : undefined,
    query: raw.query ? String(raw.query).trim() : undefined,
    date: raw.date ? String(raw.date).trim() : undefined,
    filters: raw.filters && typeof raw.filters === 'object' ? { ...raw.filters } : undefined,
  };
}

/**
 * Deterministic, session-scoped deep-link dispatcher:
 * Stores the validated payload strictly bound to the active (tenant, branch, user) scope
 * in volatile RAM so cross-tenant/user switches NEVER consume stale sensitive payloads.
 */
export function dispatchDeepLink(raw: DeepLinkPayload): DeepLinkPayload | null {
  const validated = validateDeepLink(raw);
  if (!validated) return null;

  pendingDeepLink = {
    scopeKey: currentSessionScopeKey(),
    payload: validated,
  };
  deepLinkListeners.forEach((cb) => cb(validated));

  safeDispatchWindowEvent(GLOBAL_FOCUS_EVENT, validated);
  return validated;
}

export function peekPendingDeepLink(section: AppRouteId): DeepLinkPayload | null {
  if (!pendingDeepLink) return null;
  if (pendingDeepLink.scopeKey !== currentSessionScopeKey()) {
    pendingDeepLink = null;
    return null;
  }
  if (pendingDeepLink.payload.section === section) {
    return pendingDeepLink.payload;
  }
  return null;
}

export function consumePendingDeepLink(section: AppRouteId): DeepLinkPayload | null {
  if (!pendingDeepLink) return null;
  if (pendingDeepLink.scopeKey !== currentSessionScopeKey()) {
    pendingDeepLink = null;
    return null;
  }
  if (pendingDeepLink.payload.section === section) {
    const val = pendingDeepLink.payload;
    pendingDeepLink = null;
    return val;
  }
  return null;
}

export function clearPendingDeepLink(): void {
  pendingDeepLink = null;
}

export function subscribeDeepLink(
  targetSection: SectionId,
  handler: (payload: DeepLinkPayload) => void
): () => void {
  const pending = consumePendingDeepLink(targetSection);
  if (pending) {
    handler(pending);
  }

  const listener = (payload: DeepLinkPayload) => {
    if (payload.section !== targetSection) return;
    if (pendingDeepLink?.payload.section === targetSection) {
      pendingDeepLink = null;
    }
    handler(payload);
  };

  deepLinkListeners.add(listener);
  return () => {
    deepLinkListeners.delete(listener);
  };
}
