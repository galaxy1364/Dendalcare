/**
 * MinaDental GE-0036F.02 — Checked Canonical Route Registry (MOD-007)
 *
 * Unifies route identity, bounded-area ownership, and display metadata across all 19 routes
 * while deliberately keeping authorization policy independent inside `accessControl.ts`.
 * UI components MUST NOT treat this registry as a permission authority; `canAccessRoute`
 * and server-side RLS remain authoritative.
 */
import type { AppRouteId } from '@/lib/navigationStack';
import { ALL_APP_ROUTES } from '@/navigation/urlRouter';
import { canAccessRoute } from '@/services/permissions/accessControl';

export const ROUTE_REGISTRY_VERSION = '1.0.0';

export type BoundedAreaId =
  | 'dashboard'
  | 'patients'
  | 'appointments'
  | 'calendar'
  | 'treatments'
  | 'lab'
  | 'implants'
  | 'finance'
  | 'inventory'
  | 'staff'
  | 'reminders'
  | 'messages'
  | 'reports'
  | 'settings'
  | 'service_directory';

export interface RegisteredRouteDefinition {
  readonly routeId: AppRouteId;
  readonly moduleId: BoundedAreaId;
  readonly labelFa: string;
  readonly kind: 'primary_workspace' | 'operational_form' | 'directory_utility';
  readonly anchorComponent: string;
}

export const CANONICAL_ROUTE_REGISTRY: readonly RegisteredRouteDefinition[] = [
  { routeId: 'dashboard', moduleId: 'dashboard', labelFa: 'داشبورد', kind: 'primary_workspace', anchorComponent: 'DashboardPage' },
  { routeId: 'services', moduleId: 'service_directory', labelFa: 'همه خدمات', kind: 'directory_utility', anchorComponent: 'AllServicesScreen' },
  { routeId: 'customize_services', moduleId: 'service_directory', labelFa: 'شخصی‌سازی خدمات', kind: 'directory_utility', anchorComponent: 'CustomizeServicesPage' },
  { routeId: 'reports', moduleId: 'reports', labelFa: 'گزارش‌ها', kind: 'primary_workspace', anchorComponent: 'ReportsPage' },
  { routeId: 'patients', moduleId: 'patients', labelFa: 'بیماران', kind: 'primary_workspace', anchorComponent: 'Patients' },
  { routeId: 'patient_form', moduleId: 'patients', labelFa: 'ثبت بیمار جدید', kind: 'operational_form', anchorComponent: 'PatientFormPage' },
  { routeId: 'appointments', moduleId: 'appointments', labelFa: 'نوبت‌دهی', kind: 'primary_workspace', anchorComponent: 'Appointments' },
  { routeId: 'appointment_form', moduleId: 'appointments', labelFa: 'ثبت نوبت جدید', kind: 'operational_form', anchorComponent: 'AppointmentFormPage' },
  { routeId: 'calendar', moduleId: 'calendar', labelFa: 'تقویم شمسی', kind: 'primary_workspace', anchorComponent: 'CalendarSection' },
  { routeId: 'treatments', moduleId: 'treatments', labelFa: 'درمان‌ها', kind: 'primary_workspace', anchorComponent: 'Treatments' },
  { routeId: 'treatment_form', moduleId: 'treatments', labelFa: 'ثبت طرح درمان', kind: 'operational_form', anchorComponent: 'TreatmentFormPage' },
  { routeId: 'lab', moduleId: 'lab', labelFa: 'لابراتوار', kind: 'primary_workspace', anchorComponent: 'Lab' },
  { routeId: 'implants', moduleId: 'implants', labelFa: 'ایمپلنت', kind: 'primary_workspace', anchorComponent: 'Implants' },
  { routeId: 'finance', moduleId: 'finance', labelFa: 'مالی', kind: 'primary_workspace', anchorComponent: 'Finance' },
  { routeId: 'inventory', moduleId: 'inventory', labelFa: 'انبار', kind: 'primary_workspace', anchorComponent: 'Inventory' },
  { routeId: 'reminders', moduleId: 'reminders', labelFa: 'یادآوری‌ها', kind: 'primary_workspace', anchorComponent: 'Reminders' },
  { routeId: 'staff', moduleId: 'staff', labelFa: 'پرسنل و حقوق', kind: 'primary_workspace', anchorComponent: 'StaffSection' },
  { routeId: 'messages', moduleId: 'messages', labelFa: 'پیام‌ها', kind: 'primary_workspace', anchorComponent: 'Messages' },
  { routeId: 'settings', moduleId: 'settings', labelFa: 'تنظیمات', kind: 'primary_workspace', anchorComponent: 'SettingsSection' },
] as const;

const REGISTRY_BY_ROUTE = new Map<AppRouteId, RegisteredRouteDefinition>(
  CANONICAL_ROUTE_REGISTRY.map((entry) => [entry.routeId, entry])
);

export function getRegisteredRoute(routeId: AppRouteId): RegisteredRouteDefinition | undefined {
  return REGISTRY_BY_ROUTE.get(routeId);
}

/**
 * Verifies exact 1:1 parity between CANONICAL_ROUTE_REGISTRY, urlRouter.ALL_APP_ROUTES,
 * and independent policy coverage in accessControl.ts (manager role must have explicit policy
 * resolution for every registered route, and unauthorized role must be denied for all routes).
 */
export function validateRouteRegistryConsistency(): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const seen = new Set<string>();

  for (const entry of CANONICAL_ROUTE_REGISTRY) {
    if (seen.has(entry.routeId)) {
      errors.push(`Duplicate routeId in CANONICAL_ROUTE_REGISTRY: ${entry.routeId}`);
    }
    seen.add(entry.routeId);
    if (!ALL_APP_ROUTES.includes(entry.routeId)) {
      errors.push(`Route ${entry.routeId} missing from urlRouter.ALL_APP_ROUTES`);
    }
    if (!canAccessRoute('manager', entry.routeId)) {
      errors.push(`Independent policy missing manager access for route ${entry.routeId}`);
    }
    if (canAccessRoute('unauthorized', entry.routeId)) {
      errors.push(`Independent policy failed open for unauthorized role on route ${entry.routeId}`);
    }
  }

  for (const r of ALL_APP_ROUTES) {
    if (!seen.has(r)) {
      errors.push(`urlRouter route ${r} missing from CANONICAL_ROUTE_REGISTRY`);
    }
  }

  return { ok: errors.length === 0, errors };
}
