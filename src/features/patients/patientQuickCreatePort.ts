/**
 * MinaDental Continuity 070 (GE-0036F) — Patients Quick-Create Public Command Port
 *
 * Versioned public write contract owned by the Patients bounded area so external modules
 * (such as Appointments Caller-ID fast intake) NEVER execute raw `supabase.from('patients').insert(...)`
 * directly inside their UI components.
 */
import { supabase } from '@/lib/supabase';
import { getMutationOutcome } from '@/lib/supabaseGuardian';
import { getRuntimeAuthStatus } from '@/services/authentication/authService';
import { canPerformAction, type EffectiveClinicRole } from '@/services/permissions/accessControl';
import { normalizeIranianPhone } from '@/features/patients/patientIdentityContract';

export const PATIENT_QUICK_CREATE_CONTRACT_VERSION = '1.0.0' as const;

export type PatientQuickCreateResolution = 'confirmed' | 'queued' | 'rejected' | 'unknown';

export interface QuickCreatedPatientSummary {
  readonly id: string;
  readonly first_name: string;
  readonly last_name: string;
  readonly phone: string | null;
  readonly notes: string | null;
}

export interface QuickCreatePatientInput {
  actorRole: EffectiveClinicRole | string | undefined;
  firstName: string;
  lastName?: string;
  phone?: string;
  manualFileNo?: string;
}

export interface QuickCreatePatientOutcome {
  readonly contractVersion: typeof PATIENT_QUICK_CREATE_CONTRACT_VERSION;
  readonly ok: boolean;
  readonly resolution: PatientQuickCreateResolution;
  readonly preserveDraft: boolean;
  readonly errorCode?: string;
  readonly errorMessage?: string;
  readonly patient?: QuickCreatedPatientSummary;
}

export async function quickCreatePatientCommand(
  input: QuickCreatePatientInput,
  client?: any
): Promise<QuickCreatePatientOutcome> {
  if (
    getRuntimeAuthStatus() === 'unauthorized' ||
    !canPerformAction(input.actorRole, 'create_patient')
  ) {
    return {
      contractVersion: PATIENT_QUICK_CREATE_CONTRACT_VERSION,
      ok: false,
      resolution: 'rejected',
      preserveDraft: true,
      errorCode: 'RBAC_CREATE_PATIENT_FORBIDDEN',
      errorMessage: 'نقش فعلی یا وضعیت عضویت شما مجوز تشکیل پرونده بیمار را ندارد.',
    };
  }

  const trimmedFirst = String(input.firstName ?? '').trim();
  if (!trimmedFirst) {
    return {
      contractVersion: PATIENT_QUICK_CREATE_CONTRACT_VERSION,
      ok: false,
      resolution: 'rejected',
      preserveDraft: true,
      errorCode: 'PATIENT_FIRST_NAME_REQUIRED',
      errorMessage: 'وارد کردن نام بیمار الزامی است.',
    };
  }

  const trimmedLast = String(input.lastName ?? '').trim() || '—';
  const rawPhone = String(input.phone ?? '').trim();
  const normalizedPhone = normalizeIranianPhone(rawPhone);
  const manualFileNo = String(input.manualFileNo ?? '').trim();
  const notesWithFileNo = manualFileNo ? `[شماره پرونده: ${manualFileNo}]` : null;

  const dbClient = client ?? supabase;

  try {
    const query = dbClient.from('patients').insert({
      first_name: trimmedFirst,
      last_name: trimmedLast,
      phone: normalizedPhone || rawPhone || null,
      gender: 'unknown',
      status: 'active',
      notes: notesWithFileNo,
    });

    const res =
      typeof query?.select === 'function'
        ? await query
            .select('id,first_name,last_name,phone,insurance_number,status,notes')
            .single()
        : await query;

    const outcome = getMutationOutcome(res);
    const created = Array.isArray(res?.data) ? res.data[0] : res?.data;

    if (outcome === 'queued_offline') {
      const queuedPatient: QuickCreatedPatientSummary | undefined = created?.id
        ? {
            id: String(created.id),
            first_name: String(created.first_name ?? trimmedFirst),
            last_name: String(created.last_name ?? trimmedLast),
            phone: (created.phone ?? normalizedPhone ?? rawPhone) || null,
            notes: created.notes ?? notesWithFileNo,
          }
        : undefined;
      return {
        contractVersion: PATIENT_QUICK_CREATE_CONTRACT_VERSION,
        ok: true,
        resolution: 'queued',
        preserveDraft: false,
        patient: queuedPatient,
      };
    }

    if (outcome === 'error' || !created?.id) {
      return {
        contractVersion: PATIENT_QUICK_CREATE_CONTRACT_VERSION,
        ok: false,
        resolution: 'rejected',
        preserveDraft: true,
        errorCode: String(res?.error?.code || 'PATIENT_QUICK_CREATE_FAILED'),
        errorMessage:
          res?.error?.message || 'ثبت پرونده سریع بیمار توسط سرور تایید نشد. اطلاعات فرم حفظ شد.',
      };
    }

    return {
      contractVersion: PATIENT_QUICK_CREATE_CONTRACT_VERSION,
      ok: true,
      resolution: 'confirmed',
      preserveDraft: false,
      patient: {
        id: String(created.id),
        first_name: String(created.first_name ?? trimmedFirst),
        last_name: String(created.last_name ?? trimmedLast),
        phone: created.phone ?? null,
        notes: created.notes ?? null,
      },
    };
  } catch (err: unknown) {
    return {
      contractVersion: PATIENT_QUICK_CREATE_CONTRACT_VERSION,
      ok: false,
      resolution: 'unknown',
      preserveDraft: true,
      errorCode: 'PATIENT_QUICK_CREATE_AMBIGUOUS',
      errorMessage:
        err instanceof Error
          ? err.message
          : 'وضعیت ثبت پرونده سریع نامشخص است؛ پیش از ثبت مجدد لیست بیماران را بررسی کنید.',
    };
  }
}
