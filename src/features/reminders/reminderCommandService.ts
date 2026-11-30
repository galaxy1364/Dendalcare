/**
 * MinaDental GE-0036F.02 — Authoritative Reminder Command Service (MOD-003)
 *
 * Replaces silent direct `supabase.from('reminders').insert(...)` calls that ignored
 * mutation outcomes and cleared user drafts on failure. Explicitly distinguishes
 * `confirmed`, `queued`, `rejected`, and `unknown` outcomes.
 */
import { supabase } from '@/lib/supabase';
import { getMutationOutcome, hasZeroAffectedRows } from '@/lib/supabaseGuardian';
import { canAccessRoute, type EffectiveClinicRole } from '@/services/permissions/accessControl';

export const REMINDER_COMMAND_CONTRACT_VERSION = '1.0.0';

export type ReminderCommandResolution = 'confirmed' | 'queued' | 'rejected' | 'unknown';

export interface CreateReminderCommandInput {
  actorRole: EffectiveClinicRole;
  title: string;
  description?: string | null;
  reminderDate: string;
  reminderTime: string;
  category: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  patientId?: string | null;
}

export interface ReminderCommandResult {
  resolution: ReminderCommandResolution;
  ok: boolean;
  errorCode?: string;
  messageFa: string;
  preserveDraft: boolean;
}

const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function createReminderCommand(
  input: CreateReminderCommandInput,
  client: typeof supabase = supabase
): Promise<ReminderCommandResult> {
  if (!canAccessRoute(input.actorRole, 'reminders')) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'RBAC_REMINDER_FORBIDDEN',
      messageFa: 'نقش کاربری شما مجوز ثبت یادآوری ندارد؛ پیش‌نویس حفظ شد.',
      preserveDraft: true,
    };
  }

  const trimmedTitle = input.title.trim();
  if (!trimmedTitle) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'REMINDER_TITLE_REQUIRED',
      messageFa: 'عنوان یادآوری الزامی است.',
      preserveDraft: true,
    };
  }

  if (!VALID_DATE_RE.test(String(input.reminderDate || '').trim())) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'REMINDER_DATE_INVALID',
      messageFa: 'تاریخ یادآوری معتبر نیست.',
      preserveDraft: true,
    };
  }

  try {
    const res = await client.from('reminders').insert({
      title: trimmedTitle,
      description: input.description?.trim() || null,
      reminder_date: input.reminderDate,
      reminder_time: input.reminderTime || '09:30',
      category: input.category || 'follow_up',
      priority: input.priority || 'high',
      patient_id: input.patientId || null,
      status: 'pending',
    });

    const outcome = getMutationOutcome(res);
    if (outcome === 'confirmed') {
      if (hasZeroAffectedRows(res)) {
        return {
          resolution: 'unknown',
          ok: false,
          errorCode: 'REMINDER_ZERO_AFFECTED',
          messageFa: 'پاسخ تایید سرور برای ثبت یادآوری قطعی نبود؛ پیش‌نویس برای جلوگیری از حذف اطلاعات حفظ شد.',
          preserveDraft: true,
        };
      }
      return {
        resolution: 'confirmed',
        ok: true,
        messageFa: 'یادآوری با موفقیت در سرور ثبت شد.',
        preserveDraft: false,
      };
    }

    if (outcome === 'queued_offline') {
      return {
        resolution: 'queued',
        ok: false,
        errorCode: 'OFFLINE_QUEUED_UNCONFIRMED',
        messageFa: 'اتصال اینترنت برقرار نیست؛ یادآوری در صف آفلاین ذخیره شد و پس از اتصال تایید می‌شود.',
        preserveDraft: false,
      };
    }

    const errMsg = String((res as any)?.error?.message || '').trim();
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: String((res as any)?.error?.code || 'REMINDER_REJECTED'),
      messageFa: errMsg ? `ثبت یادآوری رد شد: ${errMsg}` : 'ثبت یادآوری توسط سرور رد شد؛ پیش‌نویس شما حفظ شده است.',
      preserveDraft: true,
    };
  } catch {
    return {
      resolution: 'unknown',
      ok: false,
      errorCode: 'REMINDER_AMBIGUOUS',
      messageFa: 'وضعیت ثبت یادآوری در سرور نامشخص است؛ پیش‌نویس شما حفظ شد.',
      preserveDraft: true,
    };
  }
}
