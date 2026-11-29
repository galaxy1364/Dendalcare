import type { SectionId } from './sections';

export type AppRouteId =
  | SectionId
  | 'services'
  | 'customize_services'
  | 'reports'
  | 'patient_form'
  | 'appointment_form'
  | 'treatment_form';

export interface RouteNavParams {
  recordId?: string;
  subTab?: string;
  query?: string;
}

export interface NavigationStackEntry {
  route: AppRouteId;
  params?: RouteNavParams;
  scrollY: number;
  timestamp: number;
}

export const FULL_SCREEN_SERVICE_ROUTES: readonly AppRouteId[] = [
  'services',
  'customize_services',
  'reports',
  'patient_form',
  'appointment_form',
  'treatment_form',
];

export const SELECTABLE_HOME_SERVICES: readonly SectionId[] = [
  'patients',
  'appointments',
  'treatments',
  'finance',
  'calendar',
  'lab',
  'implants',
  'inventory',
  'reminders',
  'staff',
  'messages',
  'settings',
];

/** GE-0035 UX-001/UX-002: Up to 8 personalized favorite modules on Home (2 pages x 4 on mobile) */
export const MAX_SELECTED_HOME_SERVICES = 8;
export const MOBILE_FAVORITES_PAGE_SIZE = 4;

export const DEFAULT_SELECTED_HOME_SERVICES: SectionId[] = [
  'patients',
  'appointments',
  'treatments',
  'finance',
  'calendar',
  'lab',
  'implants',
  'reminders',
];

export const SELECTED_SERVICES_STORAGE_KEY_V3 = 'minadental_home_selected_services_v3';
export const SELECTED_SERVICES_STORAGE_KEY_LEGACY_V2 = 'minadental_home_selected_services_v2';
const HOME_SERVICES_EVENT = 'minadental-home-services-changed';
const ROUTE_SCROLL_LEDGER = new Map<AppRouteId, number>();

export function isSelectableHomeService(id: string): id is SectionId {
  return (SELECTABLE_HOME_SERVICES as readonly string[]).includes(id);
}

export function normalizeSelectedHomeServices(raw: unknown): SectionId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_SELECTED_HOME_SERVICES];
  const unique: SectionId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && isSelectableHomeService(item) && !unique.includes(item)) {
      unique.push(item);
      if (unique.length >= MAX_SELECTED_HOME_SERVICES) break;
    }
  }
  return unique.length > 0 ? unique : [...DEFAULT_SELECTED_HOME_SERVICES];
}

const LEGACY_DEFAULT_FOUR: readonly SectionId[] = [
  'patients',
  'appointments',
  'treatments',
  'finance',
];

function isUntouchedLegacyDefaultFour(list: readonly SectionId[]): boolean {
  return (
    list.length === LEGACY_DEFAULT_FOUR.length &&
    list.every((id, idx) => id === LEGACY_DEFAULT_FOUR[idx])
  );
}

/**
 * Non-destructive preference loader (UX-001):
 * - Reads v3 (up to 8 services) if present.
 * - Migrates legacy v2 (up to 4 services): untouched legacy default 4 upgrades cleanly to 8 defaults,
 *   while any custom user selection preserves the user's exact customized order intact.
 * - Falls back to 8 default clinic modules for fresh profiles.
 */
export function loadSelectedHomeServices(): SectionId[] {
  if (typeof localStorage === 'undefined') return [...DEFAULT_SELECTED_HOME_SERVICES];
  try {
    const rawV3 = localStorage.getItem(SELECTED_SERVICES_STORAGE_KEY_V3);
    if (rawV3) {
      return normalizeSelectedHomeServices(JSON.parse(rawV3));
    }
    const rawLegacyV2 = localStorage.getItem(SELECTED_SERVICES_STORAGE_KEY_LEGACY_V2);
    if (rawLegacyV2) {
      const parsed = normalizeSelectedHomeServices(JSON.parse(rawLegacyV2));
      const migrated = isUntouchedLegacyDefaultFour(parsed)
        ? [...DEFAULT_SELECTED_HOME_SERVICES]
        : parsed;
      localStorage.setItem(SELECTED_SERVICES_STORAGE_KEY_V3, JSON.stringify(migrated));
      return migrated;
    }
    return [...DEFAULT_SELECTED_HOME_SERVICES];
  } catch {
    return [...DEFAULT_SELECTED_HOME_SERVICES];
  }
}

export function saveSelectedHomeServices(services: SectionId[]): SectionId[] {
  const normalized = normalizeSelectedHomeServices(services);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SELECTED_SERVICES_STORAGE_KEY_V3, JSON.stringify(normalized));
    } catch {
      // ignore quota/private mode error
    }
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(HOME_SERVICES_EVENT, { detail: normalized }));
    } catch {
      // ignore event dispatch error
    }
  }
  return normalized;
}

export function subscribeHomeServicesChange(
  listener: (services: SectionId[]) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const onChanged = (e: Event) => {
    const detail = (e as CustomEvent<SectionId[]>)?.detail;
    listener(Array.isArray(detail) ? normalizeSelectedHomeServices(detail) : loadSelectedHomeServices());
  };
  const onStorage = (e: StorageEvent) => {
    if (
      !e.key ||
      e.key === SELECTED_SERVICES_STORAGE_KEY_V3 ||
      e.key === SELECTED_SERVICES_STORAGE_KEY_LEGACY_V2
    ) {
      listener(loadSelectedHomeServices());
    }
  };
  window.addEventListener(HOME_SERVICES_EVENT, onChanged);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(HOME_SERVICES_EVENT, onChanged);
    window.removeEventListener('storage', onStorage);
  };
}

export function reorderSelectedHomeServices(
  list: readonly SectionId[],
  fromIdx: number,
  toIdx: number
): SectionId[] {
  if (
    fromIdx === toIdx ||
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= list.length ||
    toIdx >= list.length
  ) {
    return [...list].slice(0, MAX_SELECTED_HOME_SERVICES);
  }
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next.slice(0, MAX_SELECTED_HOME_SERVICES);
}

/** Accessible non-drag step reorder helper (UX-009): moves item earlier (-1) or later (+1) */
export function moveSelectedHomeServiceByStep(
  list: readonly SectionId[],
  idx: number,
  delta: -1 | 1
): SectionId[] {
  const targetIdx = idx + delta;
  if (idx < 0 || idx >= list.length || targetIdx < 0 || targetIdx >= list.length) {
    return [...list].slice(0, MAX_SELECTED_HOME_SERVICES);
  }
  return reorderSelectedHomeServices(list, idx, targetIdx);
}

export function saveRouteScroll(route: AppRouteId, scrollY: number): void {
  const clamped = Number.isFinite(scrollY) && scrollY > 0 ? Math.round(scrollY) : 0;
  ROUTE_SCROLL_LEDGER.set(route, clamped);
}

export function getRouteScroll(route: AppRouteId): number {
  return ROUTE_SCROLL_LEDGER.get(route) ?? 0;
}

export function pushNavRoute(
  history: readonly AppRouteId[],
  current: AppRouteId,
  next: AppRouteId
): AppRouteId[] {
  if (current === next) return [...history];
  const trimmed = history.length >= 24 ? history.slice(history.length - 23) : [...history];
  if (trimmed[trimmed.length - 1] === current) return trimmed;
  return [...trimmed, current];
}

export function popNavRoute(
  history: readonly AppRouteId[]
): { target: AppRouteId; nextHistory: AppRouteId[] } {
  if (history.length === 0) {
    return { target: 'dashboard', nextHistory: [] };
  }
  const target = history[history.length - 1];
  return { target, nextHistory: history.slice(0, -1) };
}
