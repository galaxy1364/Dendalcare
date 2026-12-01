import type { AppRouteId } from '@/lib/navigationStack';
import { getActiveClinicalDraftSessionScope } from '@/design-system/primitives/FormEngine';
import { clearPendingDeepLink } from '@/navigation/DeepLinkHandler';
import { safeAddWindowListener } from '@/platform/browserCapabilities';

/**
 * REG-PREPUSH-001 / GE-0028:
 * Strictly volatile in-memory navigation store scoped by (tenantId, branchId, userId, route).
 * Holds transient sensitive navigation payloads (such as in-app search `query` strings),
 * route filters, and route form drafts in RAM ONLY — NEVER serialized to URL hashes,
 * window.history.state, localStorage, sessionStorage, or logs.
 * Automatically purged on user switch, branch switch, tenant switch, logout, and pagehide.
 */

export interface VolatileSensitiveNavigationPayload {
  query?: string;
  extraFilters?: Record<string, string>;
}

const routeFilterCache = new Map<string, Record<string, string>>();
const routeDraftCache = new Map<string, Record<string, unknown>>();
const transientNavPayloadCache = new Map<string, VolatileSensitiveNavigationPayload>();
let routeCacheCleanupBound = false;

export function buildScopedRouteCacheKey(route: AppRouteId): string {
  const scope = getActiveClinicalDraftSessionScope();
  return `t:${scope.tenantId}|b:${scope.branchId}|u:${scope.userId}|r:${route}`;
}

export function clearAllVolatileNavigationState(): void {
  routeDraftCache.clear();
  routeFilterCache.clear();
  transientNavPayloadCache.clear();
  clearPendingDeepLink();
}

export function bindVolatileNavigationLifecycleCleanup(): void {
  if (routeCacheCleanupBound) return;
  const purge = () => clearAllVolatileNavigationState();
  const attached =
    safeAddWindowListener('minadental-user-changed', purge) &&
    safeAddWindowListener('minadental-branch-changed', purge) &&
    safeAddWindowListener('minadental-tenant-changed', purge) &&
    safeAddWindowListener('minadental-auth-changed', (ev: Event) => {
      const detail = (ev as CustomEvent<{ status?: string }>).detail;
      if (detail?.status && detail.status !== 'authenticated') {
        purge();
      }
    }) &&
    safeAddWindowListener('pagehide', purge);
  if (attached) {
    routeCacheCleanupBound = true;
  }
}

bindVolatileNavigationLifecycleCleanup();

export function saveTransientNavPayload(
  route: AppRouteId,
  payload: VolatileSensitiveNavigationPayload | null | undefined
): void {
  const key = buildScopedRouteCacheKey(route);
  if (!payload || (!payload.query && (!payload.extraFilters || Object.keys(payload.extraFilters).length === 0))) {
    transientNavPayloadCache.delete(key);
    return;
  }
  transientNavPayloadCache.set(key, {
    query: payload.query ? String(payload.query).trim() : undefined,
    extraFilters: payload.extraFilters ? { ...payload.extraFilters } : undefined,
  });
}

export function consumeTransientNavPayload(route: AppRouteId): VolatileSensitiveNavigationPayload | null {
  const key = buildScopedRouteCacheKey(route);
  const entry = transientNavPayloadCache.get(key);
  if (!entry) return null;
  transientNavPayloadCache.delete(key);
  return {
    query: entry.query,
    extraFilters: entry.extraFilters ? { ...entry.extraFilters } : undefined,
  };
}

export function peekTransientNavPayload(route: AppRouteId): VolatileSensitiveNavigationPayload | null {
  const entry = transientNavPayloadCache.get(buildScopedRouteCacheKey(route));
  if (!entry) return null;
  return {
    query: entry.query,
    extraFilters: entry.extraFilters ? { ...entry.extraFilters } : undefined,
  };
}

export function getTransientNavPayloadCount(): number {
  return transientNavPayloadCache.size;
}

export function saveRouteFilters(route: AppRouteId, filters: Record<string, string>): void {
  routeFilterCache.set(buildScopedRouteCacheKey(route), { ...filters });
}

export function getRouteFilters(route: AppRouteId): Record<string, string> | null {
  const entry = routeFilterCache.get(buildScopedRouteCacheKey(route));
  return entry ? { ...entry } : null;
}

export function saveRouteDraft<T extends Record<string, unknown>>(route: AppRouteId, draft: T): void {
  routeDraftCache.set(buildScopedRouteCacheKey(route), { ...draft });
}

export function getRouteDraft<T extends Record<string, unknown>>(route: AppRouteId): T | null {
  const entry = routeDraftCache.get(buildScopedRouteCacheKey(route)) as T | undefined;
  return entry ? { ...entry } : null;
}

export function clearRouteDraft(route: AppRouteId): void {
  routeDraftCache.delete(buildScopedRouteCacheKey(route));
}

export function clearAllRouteDrafts(): void {
  clearAllVolatileNavigationState();
}

export function getRouteDraftCount(): number {
  return routeDraftCache.size;
}
