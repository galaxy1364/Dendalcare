import type { AppRouteId } from '@/lib/navigationStack';
import type { ClinicUserRole } from '@/lib/cloudSyncEngine';
import { canAccessRoute, type EffectiveClinicRole } from '@/services/permissions/accessControl';
import {
  buildRouteHashUrl,
  buildSafeNavigationTraceEntry,
  hasUnsanitizedHistoryState,
  isValidAppRoute,
  parseRouteFromUrl,
  sanitizeHistoryParamsForRoute,
  sanitizeHistoryRouteState,
  type SafeNavigationTraceEntry,
  type SanitizedHistoryParams,
} from '@/navigation/urlRouter';

/**
 * REG-PREPUSH-001 — Pure, Deterministic, Timer-Free Navigation Transition Engine
 *
 * Eliminates all popstate/hashchange race conditions without arbitrary timers:
 * 1. Unauthorized initial routes immediately redirect to `dashboard` AND preserve `deniedRouteNotice`.
 * 2. Both `popstate -> hashchange` and `hashchange -> popstate` (and arbitrary duplicate events)
 *    preserve `deniedRouteNotice` whenever the arriving event resolves to the already-committed
 *    `(activeRoute, committedHash)` rather than a genuinely distinct authorized route/hash.
 * 3. `deniedRouteNotice` clears ONLY on explicit dismissal (`clearDeniedNotice`) or a genuinely
 *    distinct authorized navigation.
 * 4. Every URL and window.history.state ingress is strictly sanitized via per-route allowlists
 *    so zero PHI (`query`, phone numbers, national IDs, names) enters browser history or traces.
 */

export interface NavigationMachineSnapshot {
  activeRoute: AppRouteId;
  activeParams: SanitizedHistoryParams;
  committedHash: string;
  deniedRouteNotice: AppRouteId | null;
  depth: number;
}

export interface InitialRouteResolution {
  snapshot: NavigationMachineSnapshot;
  shouldDispatchDeepLink: boolean;
  shouldReplaceHistory: boolean;
  trace: Readonly<SafeNavigationTraceEntry>;
}

export interface HistoryEventResolution {
  snapshot: NavigationMachineSnapshot;
  shouldDispatchDeepLink: boolean;
  shouldReplaceHistory: boolean;
  wasUnauthorized: boolean;
  wasDuplicateEcho: boolean;
  trace: Readonly<SafeNavigationTraceEntry>;
}

export interface RoleRevocationResolution {
  revoked: boolean;
  snapshot: NavigationMachineSnapshot;
  trace: Readonly<SafeNavigationTraceEntry> | null;
}

export function resolveInitialNavigationState(args: {
  userRole: ClinicUserRole | EffectiveClinicRole;
  rawBrowserUrlHash: string | null | undefined;
  rawBrowserHistoryState?: unknown;
  restoredRoute?: string | null;
}): InitialRouteResolution {
  const fromUrl = parseRouteFromUrl(args.rawBrowserUrlHash);
  const rawHashText = String(args.rawBrowserUrlHash ?? '');
  const dirtyHistory = hasUnsanitizedHistoryState(args.rawBrowserHistoryState);

  if (fromUrl) {
    if (!canAccessRoute(args.userRole, fromUrl.route)) {
      const committedHash = buildRouteHashUrl('dashboard');
      return {
        snapshot: {
          activeRoute: 'dashboard',
          activeParams: {},
          committedHash,
          deniedRouteNotice: fromUrl.route,
          depth: 0,
        },
        shouldDispatchDeepLink: false,
        shouldReplaceHistory: true,
        trace: buildSafeNavigationTraceEntry({
          eventType: 'init',
          requestedRoute: fromUrl.route,
          resolvedRoute: 'dashboard',
          authorized: false,
          noticeBefore: null,
          noticeAfter: fromUrl.route,
          transitionKind: 'denied_redirect',
        }),
      };
    }

    const safeParams = sanitizeHistoryParamsForRoute(fromUrl.route, fromUrl.params);
    const committedHash = buildRouteHashUrl(fromUrl.route, safeParams);
    return {
      snapshot: {
        activeRoute: fromUrl.route,
        activeParams: safeParams,
        committedHash,
        deniedRouteNotice: null,
        depth: 0,
      },
      shouldDispatchDeepLink: Object.values(safeParams).some((v) => v !== undefined),
      shouldReplaceHistory: rawHashText !== committedHash || dirtyHistory || true,
      trace: buildSafeNavigationTraceEntry({
        eventType: 'init',
        requestedRoute: fromUrl.route,
        resolvedRoute: fromUrl.route,
        authorized: true,
        noticeBefore: null,
        noticeAfter: null,
        transitionKind: 'distinct_authorized',
      }),
    };
  }

  const restored = args.restoredRoute;
  if (restored && isValidAppRoute(restored) && canAccessRoute(args.userRole, restored)) {
    const committedHash = buildRouteHashUrl(restored);
    return {
      snapshot: {
        activeRoute: restored,
        activeParams: {},
        committedHash,
        deniedRouteNotice: null,
        depth: 0,
      },
      shouldDispatchDeepLink: false,
      shouldReplaceHistory: true,
      trace: buildSafeNavigationTraceEntry({
        eventType: 'init',
        requestedRoute: restored,
        resolvedRoute: restored,
        authorized: true,
        noticeBefore: null,
        noticeAfter: null,
        transitionKind: 'distinct_authorized',
      }),
    };
  }

  const fallbackHash = buildRouteHashUrl('dashboard');
  return {
    snapshot: {
      activeRoute: 'dashboard',
      activeParams: {},
      committedHash: fallbackHash,
      deniedRouteNotice: null,
      depth: 0,
    },
    shouldDispatchDeepLink: false,
    shouldReplaceHistory: true,
    trace: buildSafeNavigationTraceEntry({
      eventType: 'init',
      requestedRoute: 'dashboard',
      resolvedRoute: 'dashboard',
      authorized: true,
      noticeBefore: null,
      noticeAfter: null,
      transitionKind: 'distinct_authorized',
    }),
  };
}

export function resolveHistoryNavigationEvent(args: {
  eventType: 'popstate' | 'hashchange';
  userRole: ClinicUserRole | EffectiveClinicRole;
  current: NavigationMachineSnapshot;
  rawHistoryState?: unknown;
  rawUrlHash: string | null | undefined;
}): HistoryEventResolution {
  const rawHashText = String(args.rawUrlHash ?? '');
  const parsedState = args.eventType === 'popstate' ? sanitizeHistoryRouteState(args.rawHistoryState) : null;
  const parsedUrl = parseRouteFromUrl(rawHashText);
  const dirtyHistory = args.eventType === 'popstate' && hasUnsanitizedHistoryState(args.rawHistoryState);

  let requestedRoute: AppRouteId = 'dashboard';
  let candidateParams: SanitizedHistoryParams = {};
  let nextDepth = args.current.depth;

  // If the URL hash explicitly names a route that differs from stale popstate state
  // (e.g. direct `window.location.hash = '#/finance'` firing popstate with null/previous state),
  // ALWAYS evaluate the URL hash route so unauthorized navigation is caught fail-closed.
  if (parsedState && (!parsedUrl || parsedUrl.route === parsedState.route)) {
    requestedRoute = parsedState.route;
    candidateParams =
      parsedUrl && Object.keys(parsedUrl.params).length > 0
        ? sanitizeHistoryParamsForRoute(parsedState.route, { ...parsedState.params, ...parsedUrl.params })
        : parsedState.params;
    nextDepth = parsedState.depth;
  } else if (parsedUrl) {
    requestedRoute = parsedUrl.route;
    candidateParams = parsedUrl.params;
    nextDepth = Math.max(0, args.current.depth - 1);
  } else {
    nextDepth = 0;
  }

  const safeParams = sanitizeHistoryParamsForRoute(requestedRoute, candidateParams);
  const sanitizedHash = buildRouteHashUrl(requestedRoute, safeParams);
  const authorized = canAccessRoute(args.userRole, requestedRoute);
  const matchesCommittedState =
    requestedRoute === args.current.activeRoute && sanitizedHash === args.current.committedHash;

  // DETERMINISTIC INVARIANT (ZERO TIMERS):
  // If this event resolves to the EXACT already-committed safe `(activeRoute, committedHash)`
  // — either an authorized route or already fail-closed `dashboard` — it is a paired browser echo
  // (`popstate` after `hashchange`, `hashchange` after `popstate`, or duplicate history event).
  // Preserve `deniedRouteNotice` intact (never clear it and never overwrite e.g. `finance` with `dashboard`).
  if (matchesCommittedState && (authorized || requestedRoute === 'dashboard')) {
    return {
      snapshot: {
        activeRoute: args.current.activeRoute,
        activeParams: safeParams,
        committedHash: sanitizedHash,
        deniedRouteNotice: args.current.deniedRouteNotice,
        depth: args.current.depth,
      },
      shouldDispatchDeepLink: false,
      shouldReplaceHistory:
        rawHashText !== sanitizedHash ||
        dirtyHistory ||
        (parsedState !== null && parsedState.route !== args.current.activeRoute),
      wasUnauthorized: false,
      wasDuplicateEcho: true,
      trace: buildSafeNavigationTraceEntry({
        eventType: args.eventType,
        requestedRoute,
        resolvedRoute: args.current.activeRoute,
        authorized,
        noticeBefore: args.current.deniedRouteNotice,
        noticeAfter: args.current.deniedRouteNotice,
        transitionKind: 'duplicate_echo_preserved',
      }),
    };
  }

  if (!authorized) {
    const fallbackHash = buildRouteHashUrl('dashboard');
    return {
      snapshot: {
        activeRoute: 'dashboard',
        activeParams: {},
        committedHash: fallbackHash,
        deniedRouteNotice: requestedRoute,
        depth: 0,
      },
      shouldDispatchDeepLink: false,
      shouldReplaceHistory: rawHashText !== fallbackHash || dirtyHistory || parsedState?.route !== 'dashboard',
      wasUnauthorized: true,
      wasDuplicateEcho: false,
      trace: buildSafeNavigationTraceEntry({
        eventType: args.eventType,
        requestedRoute,
        resolvedRoute: 'dashboard',
        authorized: false,
        noticeBefore: args.current.deniedRouteNotice,
        noticeAfter: requestedRoute,
        transitionKind: 'denied_redirect',
      }),
    };
  }

  const shouldReplaceHistory = rawHashText !== sanitizedHash || dirtyHistory;

  return {
    snapshot: {
      activeRoute: requestedRoute,
      activeParams: safeParams,
      committedHash: sanitizedHash,
      deniedRouteNotice: null,
      depth: nextDepth,
    },
    shouldDispatchDeepLink: Object.values(safeParams).some((v) => v !== undefined),
    shouldReplaceHistory,
    wasUnauthorized: false,
    wasDuplicateEcho: false,
    trace: buildSafeNavigationTraceEntry({
      eventType: args.eventType,
      requestedRoute,
      resolvedRoute: requestedRoute,
      authorized: true,
      noticeBefore: args.current.deniedRouteNotice,
      noticeAfter: null,
      transitionKind: 'distinct_authorized',
    }),
  };
}

export function resolveRoleRevocation(args: {
  userRole: ClinicUserRole | EffectiveClinicRole;
  current: NavigationMachineSnapshot;
}): RoleRevocationResolution {
  if (args.current.activeRoute === 'dashboard' || canAccessRoute(args.userRole, args.current.activeRoute)) {
    return { revoked: false, snapshot: args.current, trace: null };
  }
  const denied = args.current.activeRoute;
  const committedHash = buildRouteHashUrl('dashboard');
  return {
    revoked: true,
    snapshot: {
      activeRoute: 'dashboard',
      activeParams: {},
      committedHash,
      deniedRouteNotice: denied,
      depth: 0,
    },
    trace: buildSafeNavigationTraceEntry({
      eventType: 'role_revoke',
      requestedRoute: denied,
      resolvedRoute: 'dashboard',
      authorized: false,
      noticeBefore: args.current.deniedRouteNotice,
      noticeAfter: denied,
      transitionKind: 'role_revoked',
    }),
  };
}
