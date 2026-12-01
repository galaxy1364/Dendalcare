import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  type AppRouteId,
  getRouteScroll,
  popNavRoute,
  pushNavRoute,
  saveRouteScroll,
} from '@/lib/navigationStack';
import type { SectionId } from '@/lib/sections';
import { OmniRoute } from '@/lib/memPalace';
import { HapticEngine } from '@/platform/haptics';
import {
  clearPendingDeepLink,
  dispatchDeepLink,
  type DeepLinkPayload,
} from '@/navigation/DeepLinkHandler';
import {
  buildRouteHashUrl,
  sanitizeHistoryParamsForRoute,
  type SanitizedHistoryRouteState,
} from '@/navigation/urlRouter';
import {
  resolveHistoryNavigationEvent,
  resolveInitialNavigationState,
  resolveRoleRevocation,
  type NavigationMachineSnapshot,
} from '@/navigation/navigationTransitionEngine';
import {
  clearAllRouteDrafts,
  clearAllVolatileNavigationState,
  clearRouteDraft,
  consumeTransientNavPayload,
  getRouteDraft,
  getRouteDraftCount,
  getRouteFilters,
  peekTransientNavPayload,
  saveRouteDraft,
  saveRouteFilters,
  saveTransientNavPayload,
} from '@/navigation/volatileNavigationStore';
import { canAccessRoute, type EffectiveClinicRole } from '@/services/permissions/accessControl';
import type { ClinicUserRole } from '@/lib/cloudSyncEngine';
import {
  dismissTopOverlayOnSystemBack,
  requestOverlayDismissForNavigation,
} from '@/platform/overlayStack';
import {
  hasWindowAddEventListener,
  hasWindowRemoveEventListener,
} from '@/platform/browserCapabilities';

export {
  clearAllRouteDrafts,
  clearAllVolatileNavigationState,
  clearRouteDraft,
  consumeTransientNavPayload,
  getRouteDraft,
  getRouteDraftCount,
  getRouteFilters,
  peekTransientNavPayload,
  saveRouteDraft,
  saveRouteFilters,
  saveTransientNavPayload,
};

export const SUB_FLOW_ROUTES: ReadonlySet<AppRouteId> = new Set<AppRouteId>([
  'patient_form',
  'appointment_form',
  'treatment_form',
  'customize_services',
  'reports',
]);

export interface NavigateOptions {
  rootTab?: boolean;
}

export interface NavigationContextValue {
  activeRoute: AppRouteId;
  activeParams: Omit<DeepLinkPayload, 'section'>;
  history: AppRouteId[];
  canGoBack: boolean;
  deniedRouteNotice: AppRouteId | null;
  clearDeniedNotice: () => void;
  navigate: (
    route: AppRouteId,
    deepLink?: Omit<DeepLinkPayload, 'section'>,
    options?: NavigateOptions
  ) => boolean;
  goBack: () => void;
  resetToHome: () => void;
  saveCurrentScroll: (scrollTop: number) => void;
  getSavedScroll: (route: AppRouteId) => number;
}

const NavigationContext = createContext<NavigationContextValue | null>(null);

function safeReplaceHistory(state: SanitizedHistoryRouteState, hashUrl: string): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  try {
    window.history.replaceState(state, '', hashUrl);
  } catch {
    // ignore sandboxed history
  }
}

function safePushHistory(state: SanitizedHistoryRouteState, hashUrl: string): void {
  if (typeof window === 'undefined' || !window.history?.pushState) return;
  try {
    window.history.pushState(state, '', hashUrl);
  } catch {
    // ignore sandboxed history
  }
}

function readRawBrowserHashOrPath(): string | null {
  if (typeof window === 'undefined') return null;
  if (window.location.hash && window.location.hash.length > 1) {
    return window.location.hash;
  }
  const pathCandidate = `${window.location.pathname}${window.location.search}`;
  return pathCandidate && pathCandidate !== '/' ? pathCandidate : null;
}

export function NavigationProvider({
  children,
  userRole,
  onBeforeOverlayBack,
}: {
  children: ReactNode;
  userRole: ClinicUserRole | EffectiveClinicRole;
  /** Returns true if an overlay/drawer intercepted Back before changing routes */
  onBeforeOverlayBack?: () => boolean;
}) {
  const initialResolution = useMemo(
    () =>
      resolveInitialNavigationState({
        userRole,
        rawBrowserUrlHash: readRawBrowserHashOrPath(),
        rawBrowserHistoryState: typeof window !== 'undefined' ? window.history?.state : null,
        restoredRoute: OmniRoute.getCurrentRoute(),
      }),
    []
  );

  const [activeRoute, setActiveRoute] = useState<AppRouteId>(initialResolution.snapshot.activeRoute);
  const [activeParams, setActiveParams] = useState<Omit<DeepLinkPayload, 'section'>>(
    initialResolution.snapshot.activeParams
  );
  const [history, setHistory] = useState<AppRouteId[]>([]);
  const [deniedRouteNotice, setDeniedRouteNotice] = useState<AppRouteId | null>(
    initialResolution.snapshot.deniedRouteNotice
  );

  // Synchronous refs eliminate stale closures and prevent popstate/hashchange listener teardown races.
  const userRoleRef = useRef<ClinicUserRole | EffectiveClinicRole>(userRole);
  const snapshotRef = useRef<NavigationMachineSnapshot>(initialResolution.snapshot);
  const overlayBackRef = useRef(onBeforeOverlayBack);
  userRoleRef.current = userRole;
  overlayBackRef.current = onBeforeOverlayBack;

  // Hydrate initial sanitized URL, history.state, OmniRoute, and optional deep-link on mount (StrictMode-safe)
  useEffect(() => {
    const snap = snapshotRef.current;
    if (initialResolution.shouldDispatchDeepLink && Object.values(snap.activeParams).some((v) => v !== undefined)) {
      dispatchDeepLink({ section: snap.activeRoute, ...snap.activeParams });
    }
    if (initialResolution.shouldReplaceHistory) {
      OmniRoute.navigate(snap.activeRoute as SectionId);
      safeReplaceHistory(
        {
          minadental: true,
          route: snap.activeRoute,
          params: sanitizeHistoryParamsForRoute(snap.activeRoute, snap.activeParams),
          depth: snap.depth,
        },
        snap.committedHash
      );
    }
  }, [initialResolution]);

  // Re-evaluate active route deterministically on role revocation
  useEffect(() => {
    const revocation = resolveRoleRevocation({
      userRole,
      current: {
        ...snapshotRef.current,
        activeRoute,
      },
    });
    if (!revocation.revoked) return;

    clearAllVolatileNavigationState();
    snapshotRef.current = revocation.snapshot;
    setDeniedRouteNotice(revocation.snapshot.deniedRouteNotice);
    setActiveRoute(revocation.snapshot.activeRoute);
    setActiveParams({});
    setHistory([]);
    OmniRoute.navigate('dashboard');
    safeReplaceHistory(
      { minadental: true, route: 'dashboard', params: {}, depth: 0 },
      revocation.snapshot.committedHash
    );
  }, [userRole, activeRoute]);

  const clearDeniedNotice = useCallback(() => {
    snapshotRef.current = {
      ...snapshotRef.current,
      deniedRouteNotice: null,
    };
    setDeniedRouteNotice(null);
  }, []);

  const navigate = useCallback(
    (
      route: AppRouteId,
      deepLink?: Omit<DeepLinkPayload, 'section'>,
      options?: NavigateOptions
    ): boolean => {
      if (!canAccessRoute(userRoleRef.current, route)) {
        HapticEngine.warning();
        snapshotRef.current = {
          ...snapshotRef.current,
          deniedRouteNotice: route,
        };
        setDeniedRouteNotice(route);
        return false;
      }

      // GE-0027 Central Overlay Engine Navigation Gate: blocks route loss on unsaved drafts / clinical-critical dialogs
      if (!requestOverlayDismissForNavigation()) {
        HapticEngine.warning();
        return false;
      }

      HapticEngine.selection();

      // Strictly separate sanitized history/URL params from sensitive transient RAM payload (e.g. `query`).
      const sanitizedParams = sanitizeHistoryParamsForRoute(route, deepLink);
      if (deepLink?.query) {
        saveTransientNavPayload(route, { query: deepLink.query });
      }
      if (deepLink) {
        dispatchDeepLink({ section: route, ...deepLink });
      }

      const nextHashUrl = buildRouteHashUrl(route, sanitizedParams);
      const prevSnap = snapshotRef.current;
      const isRouteOrParamChanged =
        route !== prevSnap.activeRoute ||
        (typeof window !== 'undefined' && window.location.hash !== nextHashUrl);

      const isRootSwitch =
        options?.rootTab === true || (route === 'services' && options?.rootTab !== false);

      let nextDepth = prevSnap.depth;
      if (isRootSwitch) {
        setHistory([]);
        nextDepth = 0;
        safeReplaceHistory(
          { minadental: true, route, params: sanitizedParams, depth: 0 },
          nextHashUrl
        );
      } else if (isRouteOrParamChanged) {
        if (route !== prevSnap.activeRoute) {
          setHistory((prev) => pushNavRoute(prev, prevSnap.activeRoute, route));
        }
        nextDepth = prevSnap.depth + 1;
        safePushHistory(
          { minadental: true, route, params: sanitizedParams, depth: nextDepth },
          nextHashUrl
        );
      }

      snapshotRef.current = {
        activeRoute: route,
        activeParams: sanitizedParams,
        committedHash: nextHashUrl,
        deniedRouteNotice: null,
        depth: nextDepth,
      };
      setDeniedRouteNotice(null);
      setActiveRoute(route);
      setActiveParams(sanitizedParams);
      OmniRoute.navigate(route as SectionId);
      return true;
    },
    []
  );

  const goBack = useCallback(() => {
    // GE-0027 Central Overlay Engine Back Gate: topmost overlay intercepts back before route changes
    if (dismissTopOverlayOnSystemBack()) {
      HapticEngine.selection();
      return;
    }

    HapticEngine.selection();

    if (typeof window !== 'undefined' && snapshotRef.current.depth > 0) {
      window.history.back();
      return;
    }

    setHistory((prev) => {
      const { target, nextHistory } = popNavRoute(prev);
      const permitted = canAccessRoute(userRoleRef.current, target);
      const safeTarget: AppRouteId = permitted ? target : 'dashboard';
      const nextNotice: AppRouteId | null = permitted ? null : target;
      const nextHash = buildRouteHashUrl(safeTarget);

      snapshotRef.current = {
        activeRoute: safeTarget,
        activeParams: {},
        committedHash: nextHash,
        deniedRouteNotice: nextNotice,
        depth: 0,
      };
      setDeniedRouteNotice(nextNotice);
      setActiveRoute(safeTarget);
      setActiveParams({});
      OmniRoute.navigate(safeTarget as SectionId);
      safeReplaceHistory({ minadental: true, route: safeTarget, params: {}, depth: 0 }, nextHash);
      return nextHistory;
    });
  }, []);

  const resetToHome = useCallback(() => {
    if (!requestOverlayDismissForNavigation()) {
      HapticEngine.warning();
      return;
    }
    HapticEngine.selection();
    clearPendingDeepLink();
    const homeHash = buildRouteHashUrl('dashboard');
    snapshotRef.current = {
      activeRoute: 'dashboard',
      activeParams: {},
      committedHash: homeHash,
      deniedRouteNotice: null,
      depth: 0,
    };
    setDeniedRouteNotice(null);
    setHistory([]);
    setActiveRoute('dashboard');
    setActiveParams({});
    OmniRoute.navigate('dashboard');
    safeReplaceHistory({ minadental: true, route: 'dashboard', params: {}, depth: 0 }, homeHash);
  }, []);

  const saveCurrentScroll = useCallback((scrollTop: number) => {
    saveRouteScroll(snapshotRef.current.activeRoute, scrollTop);
  }, []);

  const getSavedScroll = useCallback((route: AppRouteId) => {
    return route === 'dashboard' ? 0 : getRouteScroll(route);
  }, []);

  // Unified Browser Back/Forward + Android Back + Hash Navigation listener.
  // Bound ONCE per mount (`[]`) — ZERO listener teardown race and ZERO arbitrary timers.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBrowserNavigation = (eventType: 'popstate' | 'hashchange', ev?: PopStateEvent) => {
      if (eventType === 'popstate' && (dismissTopOverlayOnSystemBack() || overlayBackRef.current?.())) {
        const cur = snapshotRef.current;
        const safeParams = sanitizeHistoryParamsForRoute(cur.activeRoute, cur.activeParams);
        safePushHistory(
          { minadental: true, route: cur.activeRoute, params: safeParams, depth: cur.depth },
          buildRouteHashUrl(cur.activeRoute, safeParams)
        );
        return;
      }

      const resolution = resolveHistoryNavigationEvent({
        eventType,
        userRole: userRoleRef.current,
        current: snapshotRef.current,
        rawHistoryState: eventType === 'popstate' ? ev?.state : undefined,
        rawUrlHash: window.location.hash,
      });

      snapshotRef.current = resolution.snapshot;

      if (resolution.shouldReplaceHistory) {
        safeReplaceHistory(
          {
            minadental: true,
            route: resolution.snapshot.activeRoute,
            params: resolution.snapshot.activeParams,
            depth: resolution.snapshot.depth,
          },
          resolution.snapshot.committedHash
        );
      }

      if (resolution.wasUnauthorized) {
        clearPendingDeepLink();
      } else if (resolution.shouldDispatchDeepLink) {
        dispatchDeepLink({
          section: resolution.snapshot.activeRoute,
          ...resolution.snapshot.activeParams,
        });
      }

      setDeniedRouteNotice(resolution.snapshot.deniedRouteNotice);
      if (!resolution.wasDuplicateEcho || resolution.wasUnauthorized) {
        setHistory((prev) => {
          if (resolution.snapshot.activeRoute === 'dashboard') return [];
          const idx = prev.lastIndexOf(resolution.snapshot.activeRoute);
          return idx >= 0 ? prev.slice(0, idx) : prev.slice(0, -1);
        });
        setActiveRoute(resolution.snapshot.activeRoute);
        setActiveParams(resolution.snapshot.activeParams);
        OmniRoute.navigate(resolution.snapshot.activeRoute as SectionId);
      }
    };

    const onPopState = (ev: PopStateEvent) => handleBrowserNavigation('popstate', ev);
    const onHashChange = () => handleBrowserNavigation('hashchange');

    if (hasWindowAddEventListener()) {
      window.addEventListener('popstate', onPopState);
      window.addEventListener('hashchange', onHashChange);
    }
    return () => {
      if (hasWindowRemoveEventListener()) {
        window.removeEventListener('popstate', onPopState);
        window.removeEventListener('hashchange', onHashChange);
      }
    };
  }, []);

  const value = useMemo<NavigationContextValue>(
    () => ({
      activeRoute,
      activeParams,
      history,
      canGoBack: history.length > 0 || SUB_FLOW_ROUTES.has(activeRoute),
      deniedRouteNotice,
      clearDeniedNotice,
      navigate,
      goBack,
      resetToHome,
      saveCurrentScroll,
      getSavedScroll,
    }),
    [
      activeRoute,
      activeParams,
      history,
      deniedRouteNotice,
      clearDeniedNotice,
      navigate,
      goBack,
      resetToHome,
      saveCurrentScroll,
      getSavedScroll,
    ]
  );

  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
}

export function useNavigation(): NavigationContextValue {
  const ctx = useContext(NavigationContext);
  if (!ctx) {
    throw new Error('useNavigation must be used inside NavigationProvider');
  }
  return ctx;
}
