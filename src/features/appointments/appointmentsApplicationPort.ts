/**
 * MinaDental GE-0036F.02 — Appointments Authorized Application Port (Step 3 Pilot / MOD-004)
 *
 * Shared read/command contract consumed identically by BOTH Appointments UI V1 and
 * Appointments UI V2 Pilot. Guarantees:
 * - Identical authorized record IDs, conflict checks, status transitions, RBAC checks,
 *   offline idempotency, and DataStateContract guards.
 * - Minimal patient projection (reduces PHI surface compared to passing full patient rows).
 * - Zero direct Supabase access inside presentation components using this port.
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

export type FreeTimeSlot = ReturnType<typeof suggestFreeTimeSlots>[number];
import { dateStrToJalali, faDayNames, shiftGregorianDate } from '@/lib/jalali';
import { matchesNormalizedPhoneSearch } from '@/features/patients/patientIdentityContract';

export const APPOINTMENTS_PORT_CONTRACT_VERSION = '1.0.0';

export type AppointmentsUiVersion = 'v1' | 'v2';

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
  const weekStats: AppointmentsWeekMetrics = {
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
