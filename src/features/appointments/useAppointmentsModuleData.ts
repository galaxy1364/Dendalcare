/**
 * MinaDental Continuity 070 (GE-0036F) — Appointments Data-Access Adapter
 *
 * Encapsulates realtime table subscriptions (`appointments` + minimal read feed of `patients`)
 * so presentation & orchestration views (`Appointments.tsx`, `AppointmentsV2PilotView.tsx`)
 * never directly couple to Supabase or table transport hooks.
 */
import { useCallback } from 'react';
import { useRealtimeTable, type TableDataStatus } from '@/lib/useRealtimeTable';
import type { Appointment, Patient } from '@/lib/supabase';

export const APPOINTMENTS_DATA_ADAPTER_VERSION = '1.0.0' as const;

export interface AppointmentsModuleDataSnapshot {
  readonly adapterVersion: typeof APPOINTMENTS_DATA_ADAPTER_VERSION;
  readonly appointments: Appointment[];
  readonly appointmentsStatus: TableDataStatus;
  readonly appointmentsStale: boolean;
  readonly appointmentsError: string | null;
  readonly patients: Patient[];
  readonly patientsStatus: TableDataStatus;
  readonly patientsStale: boolean;
  readonly patientsError: string | null;
  readonly refreshAppointments: () => Promise<void> | void;
  readonly refreshPatients: () => Promise<void> | void;
  readonly refreshAll: () => void;
}

export function useAppointmentsModuleData(): AppointmentsModuleDataSnapshot {
  const {
    data: appointments,
    status: appointmentsStatus,
    isStale: appointmentsStale,
    error: appointmentsError,
    refresh: refreshAppointments,
  } = useRealtimeTable<Appointment>('appointments');

  const {
    data: patients,
    status: patientsStatus,
    isStale: patientsStale,
    error: patientsError,
    refresh: refreshPatients,
  } = useRealtimeTable<Patient>('patients');

  const refreshAll = useCallback(() => {
    void refreshAppointments();
    void refreshPatients();
  }, [refreshAppointments, refreshPatients]);

  return {
    adapterVersion: APPOINTMENTS_DATA_ADAPTER_VERSION,
    appointments,
    appointmentsStatus,
    appointmentsStale,
    appointmentsError,
    patients,
    patientsStatus,
    patientsStale,
    patientsError,
    refreshAppointments,
    refreshPatients,
    refreshAll,
  };
}
