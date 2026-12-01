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

export interface SanitizedHistoryParams {
  recordId?: string;
  subTab?: string;
  date?: string;
  filters?: Record<string, string>;
}

export interface SanitizedHistoryRouteState {
  minadental: true;
  route: AppRouteId;
  params: SanitizedHistoryParams;
  depth: number;
}

export interface ParsedRouteLocation {
  route: AppRouteId;
  params: SanitizedHistoryParams;
}

export interface SafeNavigationTraceEntry {
  eventType:
    | 'init'
    | 'popstate'
    | 'hashchange'
    | 'navigate'
    | 'back'
    | 'home'
    | 'role_revoke'
    | 'dismiss_notice';
  requestedRoute: AppRouteId;
  resolvedRoute: AppRouteId;
  authorized: boolean;
  noticeBefore: AppRouteId | null;
  noticeAfter: AppRouteId | null;
  transitionKind:
    | 'denied_redirect'
    | 'denied_in_place'
    | 'distinct_authorized'
    | 'duplicate_echo_preserved'
    | 'explicit_dismiss'
    | 'role_revoked';
}

export interface RouteUrlParamPolicy {
  allowRecordId: boolean;
  allowDate: boolean;
  allowedSubTabs: ReadonlySet<string>;
  allowedFilterKeys: ReadonlySet<string>;
}

export const URL_SAFE_FILTER_VALUES: Readonly<Record<string, ReadonlySet<string>>> = {
  status: new Set([
    'all',
    'active',
    'pending',
    'confirmed',
    'completed',
    'cancelled',
    'overdue',
    'paid',
    'unpaid',
    'scheduled',
    'archived',
    'blocked',
  ]),
  tab: new Set([
    'all',
    'today',
    'upcoming',
    'past',
    'debtors',
    'checks',
    'installments',
    'safteh',
    'payments',
    'transactions',
    'daily',
    'units',
    'free_slots',
    'live_radar',
  ]),
  range: new Set(['today', 'week', 'month', 'quarter', 'year', 'all']),
  view: new Set(['active', 'all', 'list', 'grid', 'timeline', 'compact', 'expanded', 'day', 'week', 'month']),
  category: new Set(['all', 'follow_up', 'finance', 'clinical', 'inventory', 'lab', 'implant', 'general']),
  priority: new Set(['all', 'low', 'medium', 'normal', 'high', 'urgent', 'critical']),
  type: new Set(['all', 'income', 'expense', 'checkup', 'treatment', 'surgery', 'implant', 'emergency']),
  unit: new Set(['all', 'unit_1', 'unit_2', 'unit_3', 'unit_4']),
  uiVersion: new Set(['v1', 'v2']),
};

export const URL_SAFE_FILTER_KEYS: ReadonlySet<string> = new Set(Object.keys(URL_SAFE_FILTER_VALUES));

const EMPTY_SET: ReadonlySet<string> = new Set();

export const ROUTE_URL_PARAM_POLICY: Readonly<Record<AppRouteId, RouteUrlParamPolicy>> = {
  dashboard: { allowRecordId: false, allowDate: false, allowedSubTabs: EMPTY_SET, allowedFilterKeys: new Set(['range', 'view']) },
  services: { allowRecordId: false, allowDate: false, allowedSubTabs: new Set(['search']), allowedFilterKeys: new Set(['category', 'view']) },
  customize_services: { allowRecordId: false, allowDate: false, allowedSubTabs: EMPTY_SET, allowedFilterKeys: EMPTY_SET },
  reports: { allowRecordId: false, allowDate: true, allowedSubTabs: new Set(['overview', 'financial', 'clinical', 'operations']), allowedFilterKeys: new Set(['range', 'tab', 'view']) },
  patients: { allowRecordId: true, allowDate: false, allowedSubTabs: new Set(['overview', 'treatments', 'finance', 'appointments', 'radiographs', 'notes']), allowedFilterKeys: new Set(['status', 'view']) },
  patient_form: { allowRecordId: true, allowDate: false, allowedSubTabs: EMPTY_SET, allowedFilterKeys: EMPTY_SET },
  appointments: { allowRecordId: true, allowDate: true, allowedSubTabs: new Set(['daily', 'units', 'caller_id', 'free_slots']), allowedFilterKeys: new Set(['status', 'view', 'unit', 'uiVersion', 'tab']) },
  appointment_form: { allowRecordId: true, allowDate: true, allowedSubTabs: EMPTY_SET, allowedFilterKeys: new Set(['type', 'unit']) },
  calendar: { allowRecordId: true, allowDate: true, allowedSubTabs: new Set(['month', 'week', 'day']), allowedFilterKeys: new Set(['view', 'type']) },
  treatments: { allowRecordId: true, allowDate: true, allowedSubTabs: EMPTY_SET, allowedFilterKeys: new Set(['status', 'category', 'view']) },
  treatment_form: { allowRecordId: true, allowDate: true, allowedSubTabs: EMPTY_SET, allowedFilterKeys: EMPTY_SET },
  lab: { allowRecordId: true, allowDate: true, allowedSubTabs: EMPTY_SET, allowedFilterKeys: new Set(['status', 'priority']) },
  implants: { allowRecordId: true, allowDate: true, allowedSubTabs: EMPTY_SET, allowedFilterKeys: new Set(['status', 'type']) },
  finance: {
    allowRecordId: true,
    allowDate: true,
    allowedSubTabs: new Set(['debtors', 'doctor', 'personal', 'installments', 'checks', 'safteh', 'transactions', 'payments']),
    allowedFilterKeys: new Set(['status', 'tab', 'range', 'type', 'view']),
  },
  inventory: { allowRecordId: true, allowDate: false, allowedSubTabs: EMPTY_SET, allowedFilterKeys: new Set(['status', 'category']) },
  reminders: {
    allowRecordId: true,
    allowDate: true,
    allowedSubTabs: new Set(['live_radar', 'finance', 'implant_lab', 'appointments', 'inventory', 'stored']),
    allowedFilterKeys: new Set(['status', 'category', 'priority', 'tab']),
  },
  staff: { allowRecordId: true, allowDate: false, allowedSubTabs: EMPTY_SET, allowedFilterKeys: new Set(['status', 'type']) },
  messages: { allowRecordId: true, allowDate: false, allowedSubTabs: EMPTY_SET, allowedFilterKeys: new Set(['status', 'category']) },
  settings: { allowRecordId: false, allowDate: false, allowedSubTabs: new Set(['general', 'appearance', 'security', 'team', 'branches', 'updates', 'about']), allowedFilterKeys: new Set(['tab']) },
};

export function isValidAppRoute(candidate: string | null | undefined): candidate is AppRouteId {
  return Boolean(candidate && APP_ROUTE_SET.has(candidate));
}

const SAFE_OPAQUE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SAFE_ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SENSITIVE_PHONE_OR_NID_RE = /(?:\+98|0098|0)?9\d{9}|\b\d{10}\b/;
const PERSIAN_OR_ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/;

function normalizeAsciiDigits(input: string): string {
  return input
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660));
}

export function looksLikePhiToken(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = String(raw).trim();
  if (!trimmed) return false;
  const normalized = normalizeAsciiDigits(trimmed);
  if (PERSIAN_OR_ARABIC_CHAR_RE.test(trimmed)) return true;
  if (EMAIL_RE.test(normalized)) return true;
  if (SENSITIVE_PHONE_OR_NID_RE.test(normalized)) return true;
  if (/\s/.test(trimmed)) return true;
  return false;
}

function sanitizeSafeOpaqueId(route: AppRouteId, raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const policy = ROUTE_URL_PARAM_POLICY[route];
  if (!policy.allowRecordId) return undefined;
  const trimmed = raw.trim();
  if (!SAFE_OPAQUE_ID_RE.test(trimmed)) return undefined;
  if (looksLikePhiToken(trimmed)) return undefined;
  return trimmed;
}

function sanitizeSafeSubTab(route: AppRouteId, raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return ROUTE_URL_PARAM_POLICY[route].allowedSubTabs.has(trimmed) ? trimmed : undefined;
}

function sanitizeSafeIsoDate(route: AppRouteId, raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  if (!ROUTE_URL_PARAM_POLICY[route].allowDate) return undefined;
  const trimmed = raw.trim();
  const match = SAFE_ISO_DATE_RE.exec(trimmed);
  if (!match) return undefined;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  return trimmed;
}

function sanitizeSafeFilterValue(route: AppRouteId, key: string, raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  if (!ROUTE_URL_PARAM_POLICY[route].allowedFilterKeys.has(key)) return undefined;
  const allowedValues = URL_SAFE_FILTER_VALUES[key];
  if (!allowedValues) return undefined;
  const trimmed = raw.trim();
  if (!allowedValues.has(trimmed)) return undefined;
  if (looksLikePhiToken(trimmed)) return undefined;
  return trimmed;
}

/**
 * REG-PREPUSH-001 (MOD-008 + History Privacy):
 * Strictly validates and sanitizes route params for BOTH URL hashes AND window.history.state.
 * - Enforces per-route allowlists for subTab, date, recordId, and filter keys/enum values.
 * - NEVER allows free-text `query`, patient names, phone numbers, national IDs, emails,
 *   or unallowlisted filter keys/values into URLs or browser history.state.
 */
export function sanitizeHistoryParamsForRoute(
  route: AppRouteId,
  raw: Partial<Omit<DeepLinkPayload, 'section'>> | Record<string, unknown> | null | undefined
): SanitizedHistoryParams {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const recordId = sanitizeSafeOpaqueId(route, src.recordId);
  const subTab = sanitizeSafeSubTab(route, src.subTab);
  const date = sanitizeSafeIsoDate(route, src.date);

  const filters: Record<string, string> = {};
  if (src.filters && typeof src.filters === 'object' && !Array.isArray(src.filters)) {
    for (const [k, v] of Object.entries(src.filters as Record<string, unknown>)) {
      const safeVal = sanitizeSafeFilterValue(route, k, v);
      if (safeVal) {
        filters[k] = safeVal;
      }
    }
  }

  const sanitized: SanitizedHistoryParams = {};
  if (recordId) sanitized.recordId = recordId;
  if (subTab) sanitized.subTab = subTab;
  if (date) sanitized.date = date;
  if (Object.keys(filters).length > 0) sanitized.filters = filters;
  return sanitized;
}

/**
 * Validates and sanitizes an untrusted window.history.state payload on popstate/boot ingress.
 */
export function sanitizeHistoryRouteState(raw: unknown): SanitizedHistoryRouteState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.minadental !== true) return null;
  if (typeof obj.route !== 'string' || !isValidAppRoute(obj.route)) return null;
  const rawDepth = Number(obj.depth ?? 0);
  const depth = Number.isFinite(rawDepth) && rawDepth >= 0 ? Math.floor(rawDepth) : 0;
  return {
    minadental: true,
    route: obj.route,
    params: sanitizeHistoryParamsForRoute(obj.route, obj.params as Record<string, unknown> | undefined),
    depth,
  };
}

/**
 * Detects whether a raw history.state object contains unsanitized keys (such as `query` or raw PHI)
 * so the navigation stack can immediately scrub it via history.replaceState.
 */
export function hasUnsanitizedHistoryState(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  if (obj.minadental !== true || typeof obj.route !== 'string' || !isValidAppRoute(obj.route)) {
    return Object.keys(obj).length > 0;
  }
  const rawParams = obj.params;
  if (!rawParams || typeof rawParams !== 'object') return false;
  const sanitized = sanitizeHistoryParamsForRoute(obj.route, rawParams as Record<string, unknown>);
  return JSON.stringify(rawParams) !== JSON.stringify(sanitized);
}

/**
 * Encodes route + strictly allowlisted, non-sensitive deep-link parameters into a
 * History-API-compatible hash URL (`#/patients?recordId=p1&subTab=finance`).
 */
export function buildRouteHashUrl(
  route: AppRouteId,
  params?: Partial<Omit<DeepLinkPayload, 'section'>>
): string {
  const path = route === 'dashboard' ? '/' : `/${route}`;
  const clean = sanitizeHistoryParamsForRoute(route, params);
  const sp = new URLSearchParams();
  if (clean.recordId) sp.set('recordId', clean.recordId);
  if (clean.subTab) sp.set('subTab', clean.subTab);
  if (clean.date) sp.set('date', clean.date);
  if (clean.filters) {
    for (const [k, v] of Object.entries(clean.filters)) {
      sp.set(`f_${k}`, v);
    }
  }
  const qs = sp.toString();
  return qs ? `#${path}?${qs}` : `#${path}`;
}

/**
 * Parses either a hash string (`#/finance?subTab=checks&recordId=chk_1`) or a full URL/path
 * back into a validated `{ route, params }` object, applying the exact per-route allowlist.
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
  if (segment !== '' && !isValidAppRoute(segment)) {
    return null;
  }
  const route: AppRouteId = segment === '' ? 'dashboard' : segment;

  const sp = new URLSearchParams(rawQuery);
  const rawFilters: Record<string, string> = {};
  sp.forEach((value, key) => {
    if (key.startsWith('f_')) {
      rawFilters[key.slice(2)] = value;
    }
  });

  const params = sanitizeHistoryParamsForRoute(route, {
    recordId: sp.get('recordId') ?? undefined,
    subTab: sp.get('subTab') ?? undefined,
    date: sp.get('date') ?? undefined,
    filters: Object.keys(rawFilters).length > 0 ? rawFilters : undefined,
  });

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

export function buildSafeNavigationTraceEntry(
  entry: SafeNavigationTraceEntry
): Readonly<SafeNavigationTraceEntry> {
  return Object.freeze({ ...entry });
}
