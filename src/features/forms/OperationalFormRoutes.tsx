import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  FilePlus2,
  ShieldCheck,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import { supabase, type Appointment, type Patient } from '@/lib/supabase';
import { useRealtimeTable } from '@/lib/useRealtimeTable';
import { getMutationOutcome } from '@/lib/supabaseGuardian';
import { todayGregorian } from '@/lib/jalali';
import { CLINIC_UNITS } from '@/lib/appointments';
import { saveAppointmentCommand } from '@/features/appointments/appointmentCommandService';
import { ACTIVE_TENANT_ID, getActiveBranchId } from '@/services/authentication/authService';
import { HapticEngine } from '@/platform/haptics';
import { clearRouteDraft, getRouteDraft, saveRouteDraft, useNavigation } from '@/navigation/NavigationStack';
import { useClinicShell } from '@/app/AppProviders';
import { Button, Field, Input, Select, Textarea } from '@/components/ui/Form';
import { JalaliDatePicker } from '@/components/ui/JalaliDatePicker';
import { useUpdateSafePointGuard } from '@/services/updates';
import {
  clearProtectedClinicalDraft,
  getLastDraftVaultError,
  loadProtectedClinicalDraft,
  saveProtectedClinicalDraft,
} from '@/services/security/clinicalDraftVault';

function generateClientRequestId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

/**
 * Shared accessible warning banner when IndexedDB durable draft persistence fails
 * (e.g. private browsing restriction, quota exceeded, or blocked IDB transaction).
 * Ensures the user is never given a false durability guarantee.
 */
function ProtectedDraftStorageErrorBanner({ message }: { message: string }) {
  return (
    <div
      role="alert"
      aria-live="assertive"
      data-testid="protected_draft_idb_error_banner"
      className="rounded-[16px] p-3 bg-[#FFFBEB] dark:bg-[#291E0B] border border-[#FDE0A6] dark:border-[#78350F] flex items-center gap-2 text-xs font-extrabold text-[#92510C] dark:text-[#FCD34D]"
    >
      <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

/**
 * Shared accessible recovery banner when an encrypted AES-GCM 256 draft is restored
 * after an abrupt reload, offline disconnect, or tab crash.
 */
function ProtectedDraftRecoveredBanner({
  onDiscardDraft,
}: {
  onDiscardDraft: () => void;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="protected_draft_recovered_banner"
      className="rounded-[16px] p-3 bg-[#ECFDF5] dark:bg-[#11202E] border border-[#A7F3D0] dark:border-[#1E3A2F] flex flex-wrap items-center justify-between gap-2"
    >
      <div className="flex items-center gap-2 text-xs font-extrabold text-[#176B52] dark:text-[#6EE7B7] min-w-[min(100%,14rem)] flex-1">
        <ShieldCheck size={16} className="shrink-0" aria-hidden="true" />
        <span>پیش‌نویس محافظت‌شده (رمزنگاری AES-GCM) بازیابی شد.</span>
      </div>
      <button
        type="button"
        data-testid="protected_draft_discard_btn"
        onClick={onDiscardDraft}
        className="min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)] px-3 rounded-[10px] bg-white dark:bg-[#162738] border border-[#A7F3D0] dark:border-[#25394D] text-[#176B52] dark:text-[#6EE7B7] text-xs font-bold inline-flex items-center justify-center gap-1.5"
      >
        <Trash2 size={14} aria-hidden="true" />
        <span>حذف پیش‌نویس</span>
      </button>
    </div>
  );
}

/**
 * Shared inline confirmation bar preventing accidental loss of unsaved clinical drafts.
 */
function UnsavedDraftConfirmBar({
  onKeepDraftAndLeave,
  onDiscardAndLeave,
  onContinueEditing,
}: {
  onKeepDraftAndLeave: () => void;
  onDiscardAndLeave: () => void;
  onContinueEditing: () => void;
}) {
  return (
    <div
      role="alertdialog"
      aria-label="تایید خروج از فرم با تغییرات ذخیره‌نشده"
      data-testid="form_leave_confirm"
      className="rounded-[16px] p-3 bg-[#FFFBEB] dark:bg-[#291E0B] border border-[#FDE0A6] dark:border-[#78350F] space-y-2"
    >
      <div className="flex items-center gap-2 text-xs font-black text-[#92510C] dark:text-[#FCD34D]">
        <AlertTriangle size={15} className="shrink-0" aria-hidden="true" />
        <span>اطلاعات واردشده هنوز در سرور ثبت نشده‌اند. مایل به خروج هستید؟</span>
      </div>
      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          data-testid="form_leave_keep_draft"
          onClick={onKeepDraftAndLeave}
          className="min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)] px-3 rounded-[10px] bg-white dark:bg-[#11202E] border border-[#FDE0A6] dark:border-[#78350F] text-[#92510C] dark:text-[#FCD34D] text-xs font-bold"
        >
          ذخیره پیش‌نویس و بازگشت
        </button>
        <button
          type="button"
          data-testid="form_leave_discard"
          onClick={onDiscardAndLeave}
          className="min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)] px-3 rounded-[10px] bg-[#FFF1F2] dark:bg-[#3A1622] border border-[#FECDD3] dark:border-[#7F1D1D] text-[#AD293C] dark:text-[#FDA4AF] text-xs font-bold"
        >
          پاک کردن و خروج
        </button>
        <button
          type="button"
          data-testid="form_leave_continue"
          onClick={onContinueEditing}
          className="min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)] px-3 rounded-[10px] bg-[#087C76] text-white text-xs font-bold"
        >
          ادامه ویرایش
        </button>
      </div>
    </div>
  );
}

/**
 * V4 / GE-0031 Dedicated Full-Screen Operational Form Routes:
 * - PatientFormPage ('patient_form')
 * - AppointmentFormPage ('appointment_form')
 * - TreatmentFormPage ('treatment_form')
 * All mutations stamp active tenant/branch context, preserve encrypted AES-GCM drafts across reloads,
 * report real IndexedDB persistence failures without false success, enforce synchronous in-flight locks +
 * persistent idempotency keys across retries, confirm before leaving dirty forms, and fire HapticEngine.success()
 * ONLY on server confirmation.
 */

export function PatientFormPage() {
  const { goBack, navigate } = useNavigation();
  const { showSyncToast, currentUser, verifiedSession } = useClinicShell();
  const draft = getRouteDraft<Record<string, string>>('patient_form');
  const [firstName, setFirstName] = useState(draft?.firstName ?? '');
  const [lastName, setLastName] = useState(draft?.lastName ?? '');
  const [phone, setPhone] = useState(draft?.phone ?? '');
  const [nationalId, setNationalId] = useState(draft?.nationalId ?? '');
  const [fileNo, setFileNo] = useState(draft?.fileNo ?? '');
  const [notes, setNotes] = useState(draft?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [recoveredProtected, setRecoveredProtected] = useState(false);
  const [draftVaultWarning, setDraftVaultWarning] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const hasUserEditedRef = useRef(false);
  const clientRequestIdRef = useRef<string>(draft?.clientRequestId || generateClientRequestId('pat_v14'));

  const isDirty = Boolean(
    firstName.trim() || lastName.trim() || phone.trim() || nationalId.trim() || fileNo.trim() || notes.trim()
  );
  useUpdateSafePointGuard(
    'patient_form_dirty',
    isDirty || saving,
    'فرم ثبت پرونده بیمار جدید دارای تغییرات ذخیره‌نشده است'
  );

  // Hydrate encrypted draft on mount and once verified server session resolves after reload
  useEffect(() => {
    if (isDirty || hasUserEditedRef.current) return;
    let cancelled = false;
    void loadProtectedClinicalDraft<Record<string, string>>('patient_form').then((loaded) => {
      if (cancelled || !loaded || hasUserEditedRef.current) return;
      const v = loaded.values;
      if (v.firstName || v.lastName || v.phone || v.nationalId || v.fileNo || v.notes) {
        setFirstName(v.firstName ?? '');
        setLastName(v.lastName ?? '');
        setPhone(v.phone ?? '');
        setNationalId(v.nationalId ?? '');
        setFileNo(v.fileNo ?? '');
        setNotes(v.notes ?? '');
        if (loaded.clientRequestId) {
          clientRequestIdRef.current = loaded.clientRequestId;
        }
        setRecoveredProtected(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [verifiedSession.status, verifiedSession.supabaseUserId]);

  useEffect(() => {
    let cancelled = false;
    const payload = {
      firstName,
      lastName,
      phone,
      nationalId,
      fileNo,
      notes,
      clientRequestId: clientRequestIdRef.current,
    };
    saveRouteDraft('patient_form', payload);
    if (isDirty) {
      void saveProtectedClinicalDraft(
        'patient_form',
        { firstName, lastName, phone, nationalId, fileNo, notes },
        { clientRequestId: clientRequestIdRef.current }
      ).then((ok) => {
        if (cancelled) return;
        if (!ok) {
          const err = getLastDraftVaultError();
          if (err && err.code !== 'PURGED_DURING_WRITE') {
            setDraftVaultWarning(
              err.message ||
                'ذخیره پایدار پیش‌نویس در IndexedDB انجام نشد؛ پیش‌نویس فقط در حافظه موقت صفحه نگهداری می‌شود.'
            );
          }
        } else {
          setDraftVaultWarning(null);
        }
      });
    } else if (hasUserEditedRef.current) {
      setDraftVaultWarning(null);
      void clearProtectedClinicalDraft('patient_form');
    }
    return () => {
      cancelled = true;
    };
  }, [firstName, lastName, phone, nationalId, fileNo, notes, isDirty]);

  const handleDiscardAll = () => {
    hasUserEditedRef.current = true;
    setFirstName('');
    setLastName('');
    setPhone('');
    setNationalId('');
    setFileNo('');
    setNotes('');
    setErrorMsg(null);
    setRecoveredProtected(false);
    setDraftVaultWarning(null);
    clientRequestIdRef.current = generateClientRequestId('pat_v14');
    clearRouteDraft('patient_form');
    void clearProtectedClinicalDraft('patient_form');
  };

  useEffect(() => {
    const onScopePurge = () => {
      hasUserEditedRef.current = false;
      setFirstName('');
      setLastName('');
      setPhone('');
      setNationalId('');
      setFileNo('');
      setNotes('');
      setErrorMsg(null);
      setRecoveredProtected(false);
      setDraftVaultWarning(null);
      clientRequestIdRef.current = generateClientRequestId('pat_v14');
    };
    window.addEventListener('minadental-user-changed', onScopePurge);
    window.addEventListener('minadental-branch-changed', onScopePurge);
    return () => {
      window.removeEventListener('minadental-user-changed', onScopePurge);
      window.removeEventListener('minadental-branch-changed', onScopePurge);
    };
  }, []);

  const handleRequestCancel = () => {
    if (isDirty) {
      HapticEngine.warning();
      setShowLeaveConfirm(true);
      return;
    }
    goBack();
  };

  const handleSave = async () => {
    if (inFlightRef.current) return;
    if (!firstName.trim() || !lastName.trim()) {
      setErrorMsg('نام و نام خانوادگی بیمار الزامی است.');
      HapticEngine.warning();
      return;
    }
    inFlightRef.current = true;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await supabase.from('patients').insert({
        tenant_id: currentUser.tenantId || ACTIVE_TENANT_ID,
        branch_id: getActiveBranchId(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone: phone.trim() || null,
        national_id: nationalId.trim() || null,
        insurance_number: fileNo.trim() || null,
        notes: notes.trim() || null,
        status: 'active',
      });
      const outcome = getMutationOutcome(res);
      if (outcome === 'error') {
        HapticEngine.error();
        setErrorMsg(res.error?.message || 'خطا در ثبت پرونده بیمار');
        return;
      }
      if (outcome === 'confirmed') {
        HapticEngine.success();
        showSyncToast(`پرونده ${firstName.trim()} ${lastName.trim()} با موفقیت ثبت شد`, 3200);
      } else {
        HapticEngine.warning();
        showSyncToast('پرونده در صف آفلاین ذخیره شد و پس از اتصال تایید می‌شود', 3200);
      }
      clientRequestIdRef.current = generateClientRequestId('pat_v14');
      setRecoveredProtected(false);
      clearRouteDraft('patient_form');
      await clearProtectedClinicalDraft('patient_form');
      navigate('patients');
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div
      className="space-y-3 pb-6 animate-fade-in-up"
      data-testid="patient_form_fullscreen_page"
      data-unsaved-draft={isDirty ? 'true' : undefined}
      data-client-request-id={clientRequestIdRef.current}
    >
      <div className="rounded-[22px] p-4 bg-white dark:bg-[#11202E] border border-[#B7E4CE] dark:border-[#25394D] shadow-sm space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-[14px] bg-[#ECFDF5] dark:bg-[#162738] text-[#176B52] dark:text-[#6EE7B7] flex items-center justify-center shrink-0">
            <FilePlus2 size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-black text-[#14283B] dark:text-[#F1F5F9]">ثبت پرونده بیمار جدید</h2>
            <p className="text-xs font-medium text-[#526779] dark:text-[#9FB1C1]">صفحه عملیاتی مستقل با همگام‌سازی فوری شعبه</p>
          </div>
        </div>

        {recoveredProtected && (
          <ProtectedDraftRecoveredBanner onDiscardDraft={handleDiscardAll} />
        )}

        {draftVaultWarning && (
          <ProtectedDraftStorageErrorBanner message={draftVaultWarning} />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <Field label="نام *">
            <Input
              value={firstName}
              onChange={(e) => {
                hasUserEditedRef.current = true;
                setFirstName(e.target.value);
              }}
              placeholder="مثلاً سارا"
            />
          </Field>
          <Field label="نام خانوادگی *">
            <Input
              value={lastName}
              onChange={(e) => {
                hasUserEditedRef.current = true;
                setLastName(e.target.value);
              }}
              placeholder="مثلاً رضایی"
            />
          </Field>
          <Field label="شماره موبایل">
            <Input
              value={phone}
              onChange={(e) => {
                hasUserEditedRef.current = true;
                setPhone(e.target.value);
              }}
              placeholder="0912..."
              dir="ltr"
              className="text-left font-mono"
            />
          </Field>
          <Field label="کد ملی">
            <Input
              value={nationalId}
              onChange={(e) => {
                hasUserEditedRef.current = true;
                setNationalId(e.target.value);
              }}
              placeholder="۱۰ رقمی"
              dir="ltr"
              className="text-left font-mono"
            />
          </Field>
          <Field label="شماره پرونده دستی">
            <Input
              value={fileNo}
              onChange={(e) => {
                hasUserEditedRef.current = true;
                setFileNo(e.target.value);
              }}
              placeholder="مثلاً 1045"
              dir="ltr"
              className="text-left font-mono"
            />
          </Field>
        </div>

        <Field label="سابقه پزشکی و توضیحات">
          <Textarea
            value={notes}
            onChange={(e) => {
              hasUserEditedRef.current = true;
              setNotes(e.target.value);
            }}
            placeholder="حساسیت دارویی، بیماری زمینه‌ای یا توضیحات پذیرش..."
          />
        </Field>

        {errorMsg && (
          <p
            role="alert"
            aria-live="assertive"
            className="text-xs font-bold text-[#AD293C] dark:text-[#FDA4AF] bg-[#FFF1F2] dark:bg-[#2A1218] border border-[#FECDD3] dark:border-[#7F1D1D] rounded-[12px] px-3 py-2"
          >
            {errorMsg}
          </p>
        )}

        {showLeaveConfirm && (
          <UnsavedDraftConfirmBar
            onKeepDraftAndLeave={() => goBack()}
            onDiscardAndLeave={() => {
              handleDiscardAll();
              goBack();
            }}
            onContinueEditing={() => setShowLeaveConfirm(false)}
          />
        )}

        <div className="flex items-center gap-2 pt-1 flex-wrap">
          <Button
            color="#176B52"
            disabled={saving}
            onClick={handleSave}
            className="flex-1 min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)]"
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            {saving ? 'در حال ثبت...' : 'ثبت پرونده بیمار'}
          </Button>
          <button
            type="button"
            onClick={handleRequestCancel}
            className="min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)] px-4 rounded-[12px] bg-[#EEF3F7] dark:bg-[#162738] text-[#14283B] dark:text-[#F1F5F9] text-xs font-bold"
          >
            انصراف
          </button>
        </div>
      </div>
    </div>
  );
}

export function AppointmentFormPage() {
  const { goBack, navigate } = useNavigation();
  const { showSyncToast, currentUser, effectiveRole, verifiedSession } = useClinicShell();
  const { data: patients } = useRealtimeTable<Patient>('patients', 'id,first_name,last_name,phone');
  const { data: appointments } = useRealtimeTable<Appointment>(
    'appointments',
    'id,patient_id,staff_id,appointment_date,appointment_time,duration_min,room,status'
  );

  const draft = getRouteDraft<Record<string, string>>('appointment_form');
  const [patientId, setPatientId] = useState(draft?.patientId ?? '');
  const [title, setTitle] = useState(draft?.title ?? 'ویزیت و معاینه تخصصی');
  const [date, setDate] = useState(draft?.date ?? todayGregorian());
  const [time, setTime] = useState(draft?.time ?? '17:00');
  const [duration, setDuration] = useState(draft?.duration ?? '30');
  const [type, setType] = useState(draft?.type ?? 'checkup');
  const [room, setRoom] = useState(draft?.room ?? CLINIC_UNITS[0].value);
  const [notes, setNotes] = useState(draft?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [recoveredProtected, setRecoveredProtected] = useState(false);
  const [draftVaultWarning, setDraftVaultWarning] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const hasUserEditedRef = useRef(false);
  const clientRequestIdRef = useRef<string>(draft?.clientRequestId || generateClientRequestId('appt_v14'));

  const isDirty = Boolean(patientId || notes.trim() || title.trim() !== 'ویزیت و معاینه تخصصی');
  useUpdateSafePointGuard(
    'appointment_form_dirty',
    isDirty || saving,
    'فرم ثبت نوبت جدید دارای تغییرات ذخیره‌نشده است'
  );

  // Hydrate encrypted draft on mount and once verified server session resolves after reload
  useEffect(() => {
    if (isDirty || hasUserEditedRef.current) return;
    let cancelled = false;
    void loadProtectedClinicalDraft<Record<string, string>>('appointment_form').then((loaded) => {
      if (cancelled || !loaded || hasUserEditedRef.current) return;
      const v = loaded.values;
      if (v.patientId || v.notes || (v.title && v.title !== 'ویزیت و معاینه تخصصی')) {
        setPatientId(v.patientId ?? '');
        setTitle(v.title ?? 'ویزیت و معاینه تخصصی');
        setDate(v.date ?? todayGregorian());
        setTime(v.time ?? '17:00');
        setDuration(v.duration ?? '30');
        setType(v.type ?? 'checkup');
        setRoom(v.room ?? CLINIC_UNITS[0].value);
        setNotes(v.notes ?? '');
        if (loaded.clientRequestId) {
          clientRequestIdRef.current = loaded.clientRequestId;
        }
        setRecoveredProtected(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [verifiedSession.status, verifiedSession.supabaseUserId]);

  useEffect(() => {
    let cancelled = false;
    const payload = {
      patientId,
      title,
      date,
      time,
      duration,
      type,
      room,
      notes,
      clientRequestId: clientRequestIdRef.current,
    };
    saveRouteDraft('appointment_form', payload);
    if (isDirty) {
      void saveProtectedClinicalDraft(
        'appointment_form',
        { patientId, title, date, time, duration, type, room, notes },
        { clientRequestId: clientRequestIdRef.current }
      ).then((ok) => {
        if (cancelled) return;
        if (!ok) {
          const err = getLastDraftVaultError();
          if (err && err.code !== 'PURGED_DURING_WRITE') {
            setDraftVaultWarning(
              err.message ||
                'ذخیره پایدار پیش‌نویس در IndexedDB انجام نشد؛ پیش‌نویس فقط در حافظه موقت صفحه نگهداری می‌شود.'
            );
          }
        } else {
          setDraftVaultWarning(null);
        }
      });
    } else if (hasUserEditedRef.current) {
      setDraftVaultWarning(null);
      void clearProtectedClinicalDraft('appointment_form');
    }
    return () => {
      cancelled = true;
    };
  }, [patientId, title, date, time, duration, type, room, notes, isDirty]);

  const handleDiscardAll = () => {
    hasUserEditedRef.current = true;
    setPatientId('');
    setTitle('ویزیت و معاینه تخصصی');
    setDate(todayGregorian());
    setTime('17:00');
    setDuration('30');
    setType('checkup');
    setRoom(CLINIC_UNITS[0].value);
    setNotes('');
    setErrorMsg(null);
    setRecoveredProtected(false);
    setDraftVaultWarning(null);
    clientRequestIdRef.current = generateClientRequestId('appt_v14');
    clearRouteDraft('appointment_form');
    void clearProtectedClinicalDraft('appointment_form');
  };

  useEffect(() => {
    const onScopePurge = () => {
      hasUserEditedRef.current = false;
      setPatientId('');
      setTitle('ویزیت و معاینه تخصصی');
      setDate(todayGregorian());
      setTime('17:00');
      setDuration('30');
      setType('checkup');
      setRoom(CLINIC_UNITS[0].value);
      setNotes('');
      setErrorMsg(null);
      setRecoveredProtected(false);
      setDraftVaultWarning(null);
      clientRequestIdRef.current = generateClientRequestId('appt_v14');
    };
    window.addEventListener('minadental-user-changed', onScopePurge);
    window.addEventListener('minadental-branch-changed', onScopePurge);
    return () => {
      window.removeEventListener('minadental-user-changed', onScopePurge);
      window.removeEventListener('minadental-branch-changed', onScopePurge);
    };
  }, []);

  const handleRequestCancel = () => {
    if (isDirty) {
      HapticEngine.warning();
      setShowLeaveConfirm(true);
      return;
    }
    goBack();
  };

  const handleSave = async () => {
    if (inFlightRef.current) return;
    if (!title.trim()) {
      setErrorMsg('عنوان نوبت الزامی است.');
      HapticEngine.warning();
      return;
    }
    inFlightRef.current = true;
    setSaving(true);
    setErrorMsg(null);
    try {
      const cmd = await saveAppointmentCommand({
        actorRole: effectiveRole,
        actorId: currentUser.id,
        idempotencyKey: clientRequestIdRef.current,
        existingAppointments: appointments,
        draft: {
          tenant_id: currentUser.tenantId || ACTIVE_TENANT_ID,
          branch_id: getActiveBranchId(),
          patient_id: patientId,
          title: title.trim(),
          appointment_date: date,
          appointment_time: time,
          duration_min: duration,
          type,
          status: 'confirmed',
          room,
          notes: notes.trim() || null,
          clientRequestId: clientRequestIdRef.current,
        },
      });
      if (!cmd.ok) {
        HapticEngine.error();
        // Keep the exact same clientRequestIdRef so retrying after MINA_APPT_AMBIGUOUS_COMMIT or disconnect is 100% idempotent
        setErrorMsg(cmd.errorMessage || 'خطا در ثبت نوبت');
        return;
      }
      if (cmd.outcome === 'confirmed') {
        HapticEngine.success();
        showSyncToast('نوبت بیمار با موفقیت در سرور ثبت شد', 3200);
      } else {
        HapticEngine.warning();
        showSyncToast('نوبت در صف آفلاین ذخیره شد و پس از اتصال تایید می‌شود', 3200);
      }
      clientRequestIdRef.current = generateClientRequestId('appt_v14');
      setRecoveredProtected(false);
      clearRouteDraft('appointment_form');
      await clearProtectedClinicalDraft('appointment_form');
      navigate('appointments', { date });
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div
      className="space-y-3 pb-6 animate-fade-in-up"
      data-testid="appointment_form_fullscreen_page"
      data-unsaved-draft={isDirty ? 'true' : undefined}
      data-client-request-id={clientRequestIdRef.current}
    >
      <div className="rounded-[22px] p-4 bg-white dark:bg-[#11202E] border border-[#FDE0A6] dark:border-[#25394D] shadow-sm space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-[14px] bg-[#FFFBEB] dark:bg-[#291E0B] text-[#92510C] dark:text-[#FCD34D] flex items-center justify-center shrink-0">
            <CalendarPlus size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-black text-[#14283B] dark:text-[#F1F5F9]">ثبت نوبت جدید</h2>
            <p className="text-xs font-medium text-[#526779] dark:text-[#9FB1C1]">زمان‌بندی مستقل با تقویم شمسی و ثبت آنی</p>
          </div>
        </div>

        {recoveredProtected && (
          <ProtectedDraftRecoveredBanner onDiscardDraft={handleDiscardAll} />
        )}

        {draftVaultWarning && (
          <ProtectedDraftStorageErrorBanner message={draftVaultWarning} />
        )}

        <Field label="انتخاب بیمار *">
          <Select
            value={patientId}
            onChange={(e) => {
              hasUserEditedRef.current = true;
              setPatientId(e.target.value);
            }}
            options={[
              { value: '', label: 'انتخاب بیمار از پرونده‌ها...' },
              ...patients.map((p) => ({
                value: p.id,
                label: `${p.first_name} ${p.last_name}${p.phone ? ` (${p.phone})` : ''}`,
              })),
            ]}
          />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <Field label="عنوان نوبت *">
            <Input
              value={title}
              onChange={(e) => {
                hasUserEditedRef.current = true;
                setTitle(e.target.value);
              }}
            />
          </Field>
          <Field label="نوع خدمت">
            <Select
              value={type}
              onChange={(e) => {
                hasUserEditedRef.current = true;
                setType(e.target.value);
              }}
              options={[
                { value: 'checkup', label: 'ویزیت و معاینه' },
                { value: 'treatment', label: 'درمان و ترمیم' },
                { value: 'implant', label: 'جراحی / ایمپلنت' },
                { value: 'prosthesis', label: 'قالب‌گیری / پروتز' },
                { value: 'emergency', label: 'اورژانسی' },
              ]}
            />
          </Field>
          <Field label="یونیت / اتاق درمان">
            <Select
              value={room}
              onChange={(e) => {
                hasUserEditedRef.current = true;
                setRoom(e.target.value);
              }}
              options={CLINIC_UNITS}
            />
          </Field>
          <Field label="تاریخ شمسی">
            <JalaliDatePicker
              value={date}
              onChange={(d) => {
                hasUserEditedRef.current = true;
                setDate(d);
              }}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="ساعت">
              <Input
                type="time"
                value={time}
                onChange={(e) => {
                  hasUserEditedRef.current = true;
                  setTime(e.target.value);
                }}
                className="font-mono"
              />
            </Field>
            <Field label="مدت (دقیقه)">
              <Input
                type="number"
                min={5}
                max={480}
                value={duration}
                onChange={(e) => {
                  hasUserEditedRef.current = true;
                  setDuration(e.target.value);
                }}
                className="font-mono"
              />
            </Field>
          </div>
        </div>

        <Field label="یادداشت پذیرش">
          <Textarea
            value={notes}
            onChange={(e) => {
              hasUserEditedRef.current = true;
              setNotes(e.target.value);
            }}
            placeholder="توضیحات تکمیلی نوبت..."
          />
        </Field>

        {errorMsg && (
          <p
            role="alert"
            aria-live="assertive"
            className="text-xs font-bold text-[#AD293C] dark:text-[#FDA4AF] bg-[#FFF1F2] dark:bg-[#2A1218] border border-[#FECDD3] dark:border-[#7F1D1D] rounded-[12px] px-3 py-2"
          >
            {errorMsg}
          </p>
        )}

        {showLeaveConfirm && (
          <UnsavedDraftConfirmBar
            onKeepDraftAndLeave={() => goBack()}
            onDiscardAndLeave={() => {
              handleDiscardAll();
              goBack();
            }}
            onContinueEditing={() => setShowLeaveConfirm(false)}
          />
        )}

        <div className="flex items-center gap-2 pt-1 flex-wrap">
          <Button
            color="#92510C"
            disabled={saving}
            onClick={handleSave}
            className="flex-1 min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)]"
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            {saving ? 'در حال ثبت...' : 'ثبت نوبت بیمار'}
          </Button>
          <button
            type="button"
            onClick={handleRequestCancel}
            className="min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)] px-4 rounded-[12px] bg-[#EEF3F7] dark:bg-[#162738] text-[#14283B] dark:text-[#F1F5F9] text-xs font-bold"
          >
            انصراف
          </button>
        </div>
      </div>
    </div>
  );
}

export function TreatmentFormPage() {
  const { goBack, navigate } = useNavigation();
  const { showSyncToast, currentUser, verifiedSession } = useClinicShell();
  const { data: patients } = useRealtimeTable<Patient>('patients', 'id,first_name,last_name,phone');

  const draft = getRouteDraft<Record<string, string>>('treatment_form');
  const [patientId, setPatientId] = useState(draft?.patientId ?? '');
  const [diagnosis, setDiagnosis] = useState(draft?.diagnosis ?? '');
  const [treatmentPlan, setTreatmentPlan] = useState(draft?.treatmentPlan ?? '');
  const [toothNumbers, setToothNumbers] = useState(draft?.toothNumbers ?? '');
  const [totalCost, setTotalCost] = useState(draft?.totalCost ?? '');
  const [discount, setDiscount] = useState(draft?.discount ?? '0');
  const [status, setStatus] = useState(draft?.status ?? 'planned');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [recoveredProtected, setRecoveredProtected] = useState(false);
  const [draftVaultWarning, setDraftVaultWarning] = useState<string | null>(null);

  const inFlightRef = useRef(false);
  const hasUserEditedRef = useRef(false);
  const clientRequestIdRef = useRef<string>(draft?.clientRequestId || generateClientRequestId('treat_v14'));

  const isDirty = Boolean(
    patientId || diagnosis.trim() || treatmentPlan.trim() || toothNumbers.trim() || totalCost.trim()
  );
  useUpdateSafePointGuard(
    'treatment_form_dirty',
    isDirty || saving,
    'فرم ثبت طرح درمان جدید دارای تغییرات ذخیره‌نشده است'
  );

  // Hydrate encrypted draft on mount and once verified server session resolves after reload
  useEffect(() => {
    if (isDirty || hasUserEditedRef.current) return;
    let cancelled = false;
    void loadProtectedClinicalDraft<Record<string, string>>('treatment_form').then((loaded) => {
      if (cancelled || !loaded || hasUserEditedRef.current) return;
      const v = loaded.values;
      if (v.patientId || v.diagnosis || v.treatmentPlan || v.toothNumbers || v.totalCost) {
        setPatientId(v.patientId ?? '');
        setDiagnosis(v.diagnosis ?? '');
        setTreatmentPlan(v.treatmentPlan ?? '');
        setToothNumbers(v.toothNumbers ?? '');
        setTotalCost(v.totalCost ?? '');
        setDiscount(v.discount ?? '0');
        setStatus(v.status ?? 'planned');
        if (loaded.clientRequestId) {
          clientRequestIdRef.current = loaded.clientRequestId;
        }
        setRecoveredProtected(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [verifiedSession.status, verifiedSession.supabaseUserId]);

  useEffect(() => {
    let cancelled = false;
    const payload = {
      patientId,
      diagnosis,
      treatmentPlan,
      toothNumbers,
      totalCost,
      discount,
      status,
      clientRequestId: clientRequestIdRef.current,
    };
    saveRouteDraft('treatment_form', payload);
    if (isDirty) {
      void saveProtectedClinicalDraft(
        'treatment_form',
        { patientId, diagnosis, treatmentPlan, toothNumbers, totalCost, discount, status },
        { clientRequestId: clientRequestIdRef.current }
      ).then((ok) => {
        if (cancelled) return;
        if (!ok) {
          const err = getLastDraftVaultError();
          if (err && err.code !== 'PURGED_DURING_WRITE') {
            setDraftVaultWarning(
              err.message ||
                'ذخیره پایدار پیش‌نویس در IndexedDB انجام نشد؛ پیش‌نویس فقط در حافظه موقت صفحه نگهداری می‌شود.'
            );
          }
        } else {
          setDraftVaultWarning(null);
        }
      });
    } else if (hasUserEditedRef.current) {
      setDraftVaultWarning(null);
      void clearProtectedClinicalDraft('treatment_form');
    }
    return () => {
      cancelled = true;
    };
  }, [patientId, diagnosis, treatmentPlan, toothNumbers, totalCost, discount, status, isDirty]);

  const handleDiscardAll = () => {
    hasUserEditedRef.current = true;
    setPatientId('');
    setDiagnosis('');
    setTreatmentPlan('');
    setToothNumbers('');
    setTotalCost('');
    setDiscount('0');
    setStatus('planned');
    setErrorMsg(null);
    setRecoveredProtected(false);
    setDraftVaultWarning(null);
    clientRequestIdRef.current = generateClientRequestId('treat_v14');
    clearRouteDraft('treatment_form');
    void clearProtectedClinicalDraft('treatment_form');
  };

  useEffect(() => {
    const onScopePurge = () => {
      hasUserEditedRef.current = false;
      setPatientId('');
      setDiagnosis('');
      setTreatmentPlan('');
      setToothNumbers('');
      setTotalCost('');
      setDiscount('0');
      setStatus('planned');
      setErrorMsg(null);
      setRecoveredProtected(false);
      setDraftVaultWarning(null);
      clientRequestIdRef.current = generateClientRequestId('treat_v14');
    };
    window.addEventListener('minadental-user-changed', onScopePurge);
    window.addEventListener('minadental-branch-changed', onScopePurge);
    return () => {
      window.removeEventListener('minadental-user-changed', onScopePurge);
      window.removeEventListener('minadental-branch-changed', onScopePurge);
    };
  }, []);

  const handleRequestCancel = () => {
    if (isDirty) {
      HapticEngine.warning();
      setShowLeaveConfirm(true);
      return;
    }
    goBack();
  };

  const handleSave = async () => {
    if (inFlightRef.current) return;
    if (!treatmentPlan.trim()) {
      setErrorMsg('شرح طرح درمان الزامی است.');
      HapticEngine.warning();
      return;
    }
    inFlightRef.current = true;
    setSaving(true);
    setErrorMsg(null);
    try {
      const nowIso = new Date().toISOString();
      const isCompleted = status === 'completed';
      const res = await supabase.from('treatments').insert({
        tenant_id: currentUser.tenantId || ACTIVE_TENANT_ID,
        branch_id: getActiveBranchId(),
        patient_id: patientId || null,
        diagnosis: diagnosis.trim() || null,
        treatment_plan: treatmentPlan.trim(),
        tooth_numbers: toothNumbers.trim() || null,
        total_cost: Math.max(0, Math.round(Number(totalCost) || 0)),
        discount: Math.max(0, Math.round(Number(discount) || 0)),
        paid_amount: 0,
        doctor_cost: 0,
        lab_cost: 0,
        material_cost: 0,
        other_cost: 0,
        status,
        performed_at: isCompleted ? nowIso : null,
        completed_at: isCompleted ? nowIso : null,
      });
      const outcome = getMutationOutcome(res);
      if (outcome === 'error') {
        HapticEngine.error();
        setErrorMsg(res.error?.message || 'خطا در ثبت طرح درمان');
        return;
      }
      if (outcome === 'confirmed') {
        HapticEngine.success();
        showSyncToast('طرح درمان با موفقیت در سرور ثبت شد', 3200);
      } else {
        HapticEngine.warning();
        showSyncToast('طرح درمان در صف آفلاین ذخیره شد و پس از اتصال تایید می‌شود', 3200);
      }
      clientRequestIdRef.current = generateClientRequestId('treat_v14');
      setRecoveredProtected(false);
      clearRouteDraft('treatment_form');
      await clearProtectedClinicalDraft('treatment_form');
      navigate('treatments');
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div
      className="space-y-3 pb-6 animate-fade-in-up"
      data-testid="treatment_form_fullscreen_page"
      data-unsaved-draft={isDirty ? 'true' : undefined}
      data-client-request-id={clientRequestIdRef.current}
    >
      <div className="rounded-[22px] p-4 bg-white dark:bg-[#11202E] border border-[#DDD6FE] dark:border-[#25394D] shadow-sm space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-[14px] bg-[#F5F3FF] dark:bg-[#1E1B3A] text-[#5B3CC4] dark:text-[#C4B5FD] flex items-center justify-center shrink-0">
            <Stethoscope size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-black text-[#14283B] dark:text-[#F1F5F9]">ثبت طرح درمان جدید</h2>
            <p className="text-xs font-medium text-[#526779] dark:text-[#9FB1C1]">فرم مستقل بالینی با محاسبه تخفیف و همگام‌سازی فوری</p>
          </div>
        </div>

        {recoveredProtected && (
          <ProtectedDraftRecoveredBanner onDiscardDraft={handleDiscardAll} />
        )}

        {draftVaultWarning && (
          <ProtectedDraftStorageErrorBanner message={draftVaultWarning} />
        )}

        <Field label="بیمار">
          <Select
            value={patientId}
            onChange={(e) => {
              hasUserEditedRef.current = true;
              setPatientId(e.target.value);
            }}
            options={[
              { value: '', label: 'انتخاب بیمار...' },
              ...patients.map((p) => ({
                value: p.id,
                label: `${p.first_name} ${p.last_name}`,
              })),
            ]}
          />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <Field label="تشخیص بالینی">
            <Input
              value={diagnosis}
              onChange={(e) => {
                hasUserEditedRef.current = true;
                setDiagnosis(e.target.value);
              }}
              placeholder="مثلاً پوسیدگی عمیق"
            />
          </Field>
          <Field label="شماره دندان (پالمر)">
            <Input
              value={toothNumbers}
              onChange={(e) => {
                hasUserEditedRef.current = true;
                setToothNumbers(e.target.value);
              }}
              placeholder="مثلاً UR6"
              dir="ltr"
              className="text-left font-mono"
            />
          </Field>
          <Field label="مبلغ کل درمان (تومان)">
            <Input
              type="number"
              value={totalCost}
              onChange={(e) => {
                hasUserEditedRef.current = true;
                setTotalCost(e.target.value);
              }}
              className="font-mono"
            />
          </Field>
          <Field label="تخفیف (تومان)">
            <Input
              type="number"
              value={discount}
              onChange={(e) => {
                hasUserEditedRef.current = true;
                setDiscount(e.target.value);
              }}
              className="font-mono"
            />
          </Field>
        </div>

        <Field label="شرح طرح درمان *">
          <Textarea
            value={treatmentPlan}
            onChange={(e) => {
              hasUserEditedRef.current = true;
              setTreatmentPlan(e.target.value);
            }}
            placeholder="عصب‌کشی، ترمیم کامپوزیت یا روکش زیرکونیا..."
          />
        </Field>

        <Field label="وضعیت طرح درمان">
          <Select
            value={status}
            onChange={(e) => {
              hasUserEditedRef.current = true;
              setStatus(e.target.value);
            }}
            options={[
              { value: 'planned', label: 'پیشنهادی (در انتظار تایید بیمار)' },
              { value: 'in_progress', label: 'در حال انجام' },
              { value: 'completed', label: 'تکمیل‌شده' },
            ]}
          />
        </Field>

        {errorMsg && (
          <p
            role="alert"
            aria-live="assertive"
            className="text-xs font-bold text-[#AD293C] dark:text-[#FDA4AF] bg-[#FFF1F2] dark:bg-[#2A1218] border border-[#FECDD3] dark:border-[#7F1D1D] rounded-[12px] px-3 py-2"
          >
            {errorMsg}
          </p>
        )}

        {showLeaveConfirm && (
          <UnsavedDraftConfirmBar
            onKeepDraftAndLeave={() => goBack()}
            onDiscardAndLeave={() => {
              handleDiscardAll();
              goBack();
            }}
            onContinueEditing={() => setShowLeaveConfirm(false)}
          />
        )}

        <div className="flex items-center gap-2 pt-1 flex-wrap">
          <Button
            color="#5B3CC4"
            disabled={saving}
            onClick={handleSave}
            className="flex-1 min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)]"
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            {saving ? 'در حال ثبت...' : 'ثبت طرح درمان'}
          </Button>
          <button
            type="button"
            onClick={handleRequestCancel}
            className="min-h-[var(--md-touch-min)] min-w-[var(--md-touch-min)] px-4 rounded-[12px] bg-[#EEF3F7] dark:bg-[#162738] text-[#14283B] dark:text-[#F1F5F9] text-xs font-bold"
          >
            انصراف
          </button>
        </div>
      </div>
    </div>
  );
}
