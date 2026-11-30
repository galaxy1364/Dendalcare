import type { AppRouteId } from '@/lib/navigationStack';
import type { DeepLinkPayload } from '@/navigation/DeepLinkHandler';

export const ALL_APP_ROUTES: readonly AppRouteId[] = [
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
];

const APP_ROUTE_SET = new Set<string>(ALL_APP_ROUTES);

export interface ParsedRouteLocation {
  route: AppRouteId;
  params: Omit<DeepLinkPayload, 'section'>;
}

export function isValidAppRoute(candidate: string | null | undefined): candidate is AppRouteId {
  return Boolean(candidate && APP_ROUTE_SET.has(candidate));
}

export const URL_SAFE_FILTER_KEYS: ReadonlySet<string> = new Set([
  'status',
  'tab',
  'range',
  'view',
  'category',
  'priority',
  'type',
  'unit',
  'uiVersion',
]);

const SAFE_OPAQUE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SAFE_SUBTAB_RE = /^[A-Za-z0-9_-]{1,40}$/;
const SAFE_ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_ENUM_VALUE_RE = /^[A-Za-z0-9_-]{1,40}$/;
const SENSITIVE_PHONE_OR_NID_RE = /(?:\+98|0098|0)?9\d{9}|\b\d{10}\b/;

function sanitizeSafeOpaqueId(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!SAFE_OPAQUE_ID_RE.test(trimmed)) return undefined;
  if (SENSITIVE_PHONE_OR_NID_RE.test(trimmed)) return undefined;
  return trimmed;
}

function sanitizeSafeSubTab(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  return SAFE_SUBTAB_RE.test(trimmed) ? trimmed : undefined;
}

function sanitizeSafeIsoDate(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  return SAFE_ISO_DATE_RE.test(trimmed) ? trimmed : undefined;
}

function sanitizeSafeFilterValue(key: string, raw: string | null | undefined): string | undefined {
  if (!raw || !URL_SAFE_FILTER_KEYS.has(key)) return undefined;
  const trimmed = raw.trim();
  if (!SAFE_ENUM_VALUE_RE.test(trimmed)) return undefined;
  if (SENSITIVE_PHONE_OR_NID_RE.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * FIX 08 + GE-0036F.02 (MOD-008):
 * Encodes route + strictly allowlisted, non-sensitive deep-link parameters into a
 * History-API-compatible hash URL (`#/patients?recordId=p1&subTab=finance`).
 * Free-text `query` and any PHI-like parameters (patient names, phones, national IDs)
 * are NEVER serialized into URL hashes, browser history, or shared links.
 */
export function buildRouteHashUrl(
  route: AppRouteId,
  params?: Omit<DeepLinkPayload, 'section'>
): string {
  const path = route === 'dashboard' ? '/' : `/${route}`;
  const sp = new URLSearchParams();
  const safeRecordId = sanitizeSafeOpaqueId(params?.recordId);
  const safeSubTab = sanitizeSafeSubTab(params?.subTab);
  const safeDate = sanitizeSafeIsoDate(params?.date);

  if (safeRecordId) sp.set('recordId', safeRecordId);
  if (safeSubTab) sp.set('subTab', safeSubTab);
  if (safeDate) sp.set('date', safeDate);
  if (params?.filters) {
    for (const [k, v] of Object.entries(params.filters)) {
      const safeVal = sanitizeSafeFilterValue(k, v);
      if (safeVal) sp.set(`f_${k}`, safeVal);
    }
  }
  const qs = sp.toString();
  return qs ? `#${path}?${qs}` : `#${path}`;
}

/**
 * Parses either a hash string (`#/finance?subTab=checks&recordId=chk_1`) or a full URL/path
 * back into a validated `{ route, params }` object, applying the same non-sensitive allowlist.
 */
export function parseRouteFromUrl(rawHashOrPath: string | null | undefined): ParsedRouteLocation | null {
  if (!rawHashOrPath) return null;
  let cleaned = String(rawHashOrPath).trim();
  const hashIdx = cleaned.indexOf('#');
  if (hashIdx >= 0) {
    cleaned = cleaned.slice(hashIdx + 1);
  }
  if (!cleaned || cleaned === '/') {
    return { route: 'dashboard', params: {} };
  }

  const [rawPath, rawQuery = ''] = cleaned.split('?');
  const segment = rawPath.replace(/^\/+/, '').split('/')[0]?.trim() || '';
  const route: AppRouteId = segment === '' ? 'dashboard' : isValidAppRoute(segment) ? segment : 'dashboard';

  if (segment !== '' && !isValidAppRoute(segment)) {
    return null;
  }

  const sp = new URLSearchParams(rawQuery);
  const filters: Record<string, string> = {};
  sp.forEach((value, key) => {
    if (key.startsWith('f_')) {
      const filterKey = key.slice(2);
      const safeVal = sanitizeSafeFilterValue(filterKey, value);
      if (safeVal) {
        filters[filterKey] = safeVal;
      }
    }
  });

  const params: Omit<DeepLinkPayload, 'section'> = {
    recordId: sanitizeSafeOpaqueId(sp.get('recordId')),
    subTab: sanitizeSafeSubTab(sp.get('subTab')),
    date: sanitizeSafeIsoDate(sp.get('date')),
    filters: Object.keys(filters).length > 0 ? filters : undefined,
  };

  return { route, params };
}

export function readCurrentBrowserRoute(): ParsedRouteLocation | null {
  if (typeof window === 'undefined') return null;
  if (window.location.hash && window.location.hash.length > 1) {
    return parseRouteFromUrl(window.location.hash);
  }
  const pathCandidate = `${window.location.pathname}${window.location.search}`;
  const parsed = parseRouteFromUrl(pathCandidate);
  return parsed && parsed.route !== 'dashboard' ? parsed : null;
}
