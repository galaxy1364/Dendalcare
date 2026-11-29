/**
 * GE-0036B — MINADENTAL NEXT INTELLIGENCE FOUNDATION INTERFACES
 *
 * Clean, deterministic contracts for Mina Intelligence, Smart Search, Command Center,
 * Priority Engine, Task Inbox, Notification Delivery State, Patient Context,
 * Financial Readiness, and Operational Event Processing.
 *
 * Strict Policy:
 * - No autonomous clinical AI during shell development.
 * - No fake metrics or simulated successful transactions.
 * - Zero patient PHI leakage into unencrypted telemetry or lock-screen previews.
 */

import type { AppRouteId } from '@/lib/navigationStack';
import type { SectionId } from '@/lib/sections';
import type { EffectiveClinicRole } from '@/services/permissions/accessControl';
import type { MascotMood } from '@/components/ui/MascotTooth';

export type FinancialReadinessState =
  | 'ready_settled'
  | 'ready_no_invoice'
  | 'ready_debtor'
  | 'ready_creditor'
  | 'incomplete_loading'
  | 'incomplete_error'
  | 'unauthorized';

export interface PatientFinancialReadinessContract {
  patientId: string;
  tablesSynchronized: boolean;
  state: FinancialReadinessState;
  netBalanceToman: number | null;
  statusLabelFa: string;
}

export type NotificationDeliveryOutcome =
  | 'os_dispatched_verified'
  | 'queued_in_app_permission_denied'
  | 'queued_in_app_unsupported'
  | 'redacted_for_lockscreen';

export interface NotificationDeliveryRecord {
  alertId: string;
  outcome: NotificationDeliveryOutcome;
  phiRedacted: boolean;
  timestampIso: string;
}

export interface PriorityEngineCandidate {
  id: string;
  urgency: 'critical' | 'today' | 'upcoming' | 'normal';
  domain: 'finance' | 'clinical' | 'appointment' | 'implant' | 'lab' | 'inventory';
  titleFa: string;
  subtitleFa: string;
  targetRoute: AppRouteId;
  recordId?: string;
  subTab?: string;
}

export interface TaskInboxItem {
  id: string;
  titleFa: string;
  categoryFa: string;
  status: 'unacknowledged' | 'snoozed' | 'acknowledged';
  dueDateIso: string;
  targetSection: SectionId;
}

export interface SmartSearchQueryContract {
  rawQuery: string;
  normalizedQuery: string;
  activeSectionFilter: SectionId | 'all';
  actorRole: EffectiveClinicRole;
}

export interface CommandCenterActionContract {
  id: string;
  labelFa: string;
  shortcutHint?: string;
  targetRoute: AppRouteId;
  requiredRole?: EffectiveClinicRole[];
}

export interface OperationalEventEnvelope {
  eventId: string;
  kind:
    | 'route_navigation'
    | 'offline_queue_flushed'
    | 'notification_dispatched'
    | 'theme_changed'
    | 'mascot_state_transition';
  timestampIso: string;
  mascotMood: MascotMood;
  verifiedServerOutcome: boolean;
}

export interface MinaIntelligenceFoundationContract {
  autonomousClinicalAiEnabled: false;
  syntheticPreviewSafe: true;
  canonicalMascotMoods: readonly MascotMood[];
  evaluateFinancialReadiness: (params: {
    patientId: string;
    patientsReady: boolean;
    treatmentsReady: boolean;
    paymentsReady: boolean;
    hasFinancialActivity: boolean;
    netDebtToman: number;
  }) => PatientFinancialReadinessContract;
}

export const CANONICAL_MASCOT_MOODS: readonly MascotMood[] = [
  'happy',
  'concerned',
  'sad',
  'celebrating',
  'thinking',
  'offline',
  'neutral',
] as const;

export const MINA_INTELLIGENCE_FOUNDATION: MinaIntelligenceFoundationContract = {
  autonomousClinicalAiEnabled: false,
  syntheticPreviewSafe: true,
  canonicalMascotMoods: CANONICAL_MASCOT_MOODS,
  evaluateFinancialReadiness({
    patientId,
    patientsReady,
    treatmentsReady,
    paymentsReady,
    hasFinancialActivity,
    netDebtToman,
  }) {
    const tablesSynchronized = Boolean(patientsReady && treatmentsReady && paymentsReady);
    if (!tablesSynchronized) {
      return {
        patientId,
        tablesSynchronized: false,
        state: 'incomplete_loading',
        netBalanceToman: null,
        statusLabelFa: 'وضعیت مالی نامشخص',
      };
    }
    if (!hasFinancialActivity) {
      return {
        patientId,
        tablesSynchronized: true,
        state: 'ready_no_invoice',
        netBalanceToman: 0,
        statusLabelFa: 'فاقد صورتحساب',
      };
    }
    if (netDebtToman > 0) {
      return {
        patientId,
        tablesSynchronized: true,
        state: 'ready_debtor',
        netBalanceToman: netDebtToman,
        statusLabelFa: `مانده: ${netDebtToman.toLocaleString('fa-IR')} ت`,
      };
    }
    if (netDebtToman < 0) {
      return {
        patientId,
        tablesSynchronized: true,
        state: 'ready_creditor',
        netBalanceToman: netDebtToman,
        statusLabelFa: `بستانکار: ${Math.abs(netDebtToman).toLocaleString('fa-IR')} ت`,
      };
    }
    return {
      patientId,
      tablesSynchronized: true,
      state: 'ready_settled',
      netBalanceToman: 0,
      statusLabelFa: 'تسویه کامل',
    };
  },
};
