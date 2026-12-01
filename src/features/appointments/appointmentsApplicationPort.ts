/**
 * MinaDental GE-0036F / Continuity 070 — Appointments Authorized Application Port (MOD-004)
 *
 * Versioned domain/application contract consumed identically by BOTH Appointments UI V1 and
 * Appointments UI V2 Pilot. Guarantees:
 * - Identical authorized record IDs, conflict checks, status transitions, RBAC checks,
 *   metrics (`today`, `selectedDay`, `total`, `completed`, `pending`), and DataStateContract guards.
 * - Minimal patient projection (reduces PHI surface compared to passing full patient rows).
 * - Safe, reversible persisted UI version preference (`v1` default, instant rollback on unknown/corrupt state).
 * - Zero direct Supabase or React UI imports inside this pure contract module.
 */
import type { Appointment, Patient } from '@/lib/supabase';
import type { TableDataStatus } from '@/lib/useRealtimeTable';
import {
  combineTableStatuses,
  getNonAccessibleStateCopyFa,
  isDataAccessibleForMetrics,
  mapTableStatusToDataState,
  shouldRenderTrueEmptyState,
  type DataStateCategory,
  type NonAccessibleStateCopy,
} from '@/lib/dataStateContract';
import {
  findSmartConflicts,
  suggestFreeTimeSlots,
} from '@/lib/appointments';
import { dateStrToJalali, faDayNames, shiftGregorianDate } from '@/lib/jalali';
import { matchesNormalizedPhoneSearch } from '@/features/patients/patientIdentityContract';
import { safeGetLocalStorage } from '@/platform/browserCapabilities';

export type FreeTimeSlot = ReturnType<typeof suggestFreeTimeSlots>[number];

export const APPOINTMENTS_PORT_CONTRACT_VERSION = '2.0.0' as const;
export const APPOINTMENTS_PORT_SUPPORTED_VERSIONS = ['1.0.0', '2.0.0'] as const;
export const APPOINTMENTS_DEFAULT_UI_VERSION = 'v1' as const;
export const APPOINTMENTS_UI_PREFERENCE_STORAGE_KEY = 'minadental_appointments_ui_version_v1' as const;
export const APPOINTMENTS_UI_PREFERENCE_SCHEMA_VERSION = 1 as const;

export type AppointmentsUiVersion = 'v1' | 'v2';

export interface PersistedAppointmentsUiPreference {
  readonly schemaVersion: typeof APPOINTMENTS_UI_PREFERENCE_SCHEMA_VERSION;
  readonly uiVersion: AppointmentsUiVersion;
}

/**
 * Resolves any untrusted/legacy/corrupt input into a valid UI version,
 * always rolling back safely to `'v1'` unless explicitly `'v2'`.
 */
export function resolveAppointmentsUiVersion(raw: unknown): AppointmentsUiVersion {
  if (raw === 'v2') return 'v2';
  if (raw && typeof raw === 'object') {
    const candidate = (raw as { uiVersion?: unknown }).uiVersion;
    if (candidate === 'v2') return 'v2';
  }
  return APPOINTMENTS_DEFAULT_UI_VERSION;
}

/**
 * Reads persisted Appointments UI version with upgrade/rollback safety:
 * supports both legacy plain-string values (`"v1"` / `"v2"`) and versioned JSON envelopes.
 * Automatically fails safe to `'v1'` when storage is unavailable, empty, or corrupted.
 */
export function readPersistedAppointmentsUiVersion(
  storage?: Pick<Storage, 'getItem'> | null
): AppointmentsUiVersion {
  const target = storage === undefined ? safeGetLocalStorage() : storage;
  if (!target) return APPOINTMENTS_DEFAULT_UI_VERSION;
  try {
    const raw = target.getItem(APPOINTMENTS_UI_PREFERENCE_STORAGE_KEY);
    if (!raw) return APPOINTMENTS_DEFAULT_UI_VERSION;
    const trimmed = raw.trim();
    if (trimmed === 'v1' || trimmed === 'v2') return trimmed;
    const parsed: unknown = JSON.parse(trimmed);
    return resolveAppointmentsUiVersion(parsed);
  } catch {
    return APPOINTMENTS_DEFAULT_UI_VERSION;
  }
}

export function writePersistedAppointmentsUiVersion(
  version: AppointmentsUiVersion,
  storage?: Pick<Storage, 'setItem'> | null
): boolean {
  const target = storage === undefined ? safeGetLocalStorage() : storage;
  if (!target) return false;
  const safeVersion = resolveAppointmentsUiVersion(version);
  const envelope: PersistedAppointmentsUiPreference = {
    schemaVersion: APPOINTMENTS_UI_PREFERENCE_SCHEMA_VERSION,
    uiVersion: safeVersion,
  };
  try {
    target.setItem(APPOINTMENTS_UI_PREFERENCE_STORAGE_KEY, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

export function rollbackAppointmentsUiVersionToV1(
  storage?: Pick<Storage, 'setItem'> | null
): AppointmentsUiVersion {
  writePersistedAppointmentsUiVersion(APPOINTMENTS_DEFAULT_UI_VERSION, storage);
  return APPOINTMENTS_DEFAULT_UI_VERSION;
}

/**
 * Minimal PHI read projection for patient display and disambiguation inside Appointments.
 */
export interface PatientAppointmentProjection {
  readonly id: string;
  readonly first_name: string;
  readonly last_name: string;
  readonly phone: string | null;
  readonly file_no: string | null;
  readonly national_id: string | null;
}

export interface AppointmentDaySlotSummary {
  readonly date: string;
  readonly day: number;
  readonly dayName: string;
  readonly isToday: boolean;
  readonly count: number;
}

export interface AppointmentsWeekMetrics {
  readonly today: number;
  readonly selectedDay: number;
  readonly total: number;
  readonly completed: number;
  readonly pending: number;
}

export interface AppointmentsDayViewModel {
  readonly contractVersion: typeof APPOINTMENTS_PORT_CONTRACT_VERSION;
  readonly sectionStatus: TableDataStatus;
  readonly dataState: DataStateCategory;
  readonly isStale: boolean;
  readonly metricsAccessible: boolean;
  readonly trueEmpty: boolean;
  readonly nonAccessibleCopy: NonAccessibleStateCopy | null;
  readonly weekDays: readonly AppointmentDaySlotSummary[];
  readonly dayAppointments: readonly Appointment[];
  readonly dayRecordIds: readonly string[];
  readonly weekStats: AppointmentsWeekMetrics;
  readonly dayFreeSlots: FreeTimeSlot[];
  readonly conflictCountByAppointmentId: Readonly<Record<string, number>>;
  readonly patientProjectionById: Readonly<Record<string, PatientAppointmentProjection>>;
}

export function projectPatientsForAppointments(
  patients: readonly Patient[]
): Record<string, PatientAppointmentProjection> {
  const map: Record<string, PatientAppointmentProjection> = {};
  for (const p of patients) {
    map[p.id] = {
      id: p.id,
      first_name: p.first_name,
      last_name: p.last_name,
      phone: p.phone ?? null,
      file_no: (p as any).file_no ?? null,
      national_id: (p as any).national_id ?? null,
    };
  }
  return map;
}

export function buildAppointmentsDayViewModel(params: {
  appointments: readonly Appointment[];
  patients: readonly Patient[];
  appointmentsStatus: TableDataStatus;
  patientsStatus: TableDataStatus;
  appointmentsStale: boolean;
  patientsStale: boolean;
  currentDate: string;
  todayDate: string;
  searchQuery: string;
}): AppointmentsDayViewModel {
  const sectionStatus = combineTableStatuses([params.appointmentsStatus, params.patientsStatus]);
  const isStale = params.appointmentsStale || params.patientsStale;
  const dataState = mapTableStatusToDataState(params.appointmentsStatus, params.appointmentsStale);
  const metricsAccessible = isDataAccessibleForMetrics(params.appointmentsStatus, params.appointmentsStale);
  const patientProjectionById = projectPatientsForAppointments(params.patients);

  const jsDay = new Date(params.currentDate + 'T00:00:00').getDay();
  const iranDayOfWeek = (jsDay + 1) % 7;
  const start = shiftGregorianDate(params.currentDate, -iranDayOfWeek);
  const weekDays: AppointmentDaySlotSummary[] = Array.from({ length: 7 }, (_, i) => {
    const ds = shiftGregorianDate(start, i);
    const weekday = new Date(ds + 'T00:00:00').getDay();
    return {
      date: ds,
      day: dateStrToJalali(ds).jd,
      dayName: faDayNames[weekday],
      isToday: ds === params.todayDate,
      count: params.appointments.filter((a) => a.appointment_date === ds && a.status !== 'cancelled').length,
    };
  });

  let dayAppointments = params.appointments
    .filter((a) => a.appointment_date === params.currentDate)
    .sort((a, b) => a.appointment_time.localeCompare(b.appointment_time));

  const q = params.searchQuery.trim().toLowerCase();
  if (q) {
    dayAppointments = dayAppointments.filter((a) => {
      const p = a.patient_id ? patientProjectionById[a.patient_id] : undefined;
      const pName = p ? `${p.first_name} ${p.last_name}`.toLowerCase() : '';
      return (
        pName.includes(q) ||
        matchesNormalizedPhoneSearch(p?.phone, params.searchQuery) ||
        (a.room && a.room.toLowerCase().includes(q)) ||
        a.type.toLowerCase().includes(q)
      );
    });
  }

  const weekDates = new Set(weekDays.map((w) => w.date));
  const weekAppts = params.appointments.filter((a) => weekDates.has(a.appointment_date));
  const todayApptsCount = params.appointments.filter((a) => a.appointment_date === params.todayDate).length;

  const weekStats: AppointmentsWeekMetrics = {
    today: todayApptsCount,
    selectedDay: dayAppointments.length,
    total: weekAppts.length,
    completed: weekAppts.filter((a) => a.status === 'completed').length,
    pending: weekAppts.filter((a) => a.status === 'scheduled' || a.status === 'confirmed').length,
  };

  const conflictCountByAppointmentId: Record<string, number> = {};
  for (const apt of dayAppointments) {
    const startTime = apt.appointment_time.slice(0, 5);
    const conflicts = findSmartConflicts(
      dayAppointments as Appointment[],
      apt.appointment_date,
      startTime,
      apt.duration_min,
      apt.id,
      { room: apt.room }
    );
    conflictCountByAppointmentId[apt.id] = conflicts.length;
  }

  const trueEmpty = shouldRenderTrueEmptyState(
    params.appointmentsStatus,
    dayAppointments.length,
    params.appointmentsStale
  );

  const nonAccessibleCopy =
    !metricsAccessible || params.appointmentsStatus === 'loading'
      ? getNonAccessibleStateCopyFa(params.appointmentsStatus, 'نوبت‌های کلینیک', params.appointmentsStale)
      : null;

  return {
    contractVersion: APPOINTMENTS_PORT_CONTRACT_VERSION,
    sectionStatus,
    dataState,
    isStale,
    metricsAccessible,
    trueEmpty,
    nonAccessibleCopy,
    weekDays,
    dayAppointments,
    dayRecordIds: dayAppointments.map((a) => a.id),
    weekStats,
    dayFreeSlots: suggestFreeTimeSlots(params.appointments as Appointment[], params.currentDate, 30),
    conflictCountByAppointmentId,
    patientProjectionById,
  };
}
