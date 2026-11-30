import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BellRing, CheckCircle2, PhoneCall, PhoneIncoming, ShieldCheck } from 'lucide-react';
import { todayGregorian } from '@/lib/jalali';
import { supabase, type Patient } from '@/lib/supabase';
import { verifyServerMutation } from '@/lib/supabaseGuardian';
import { HapticEngine } from '@/platform/haptics';
import { saveAppointmentCommand } from '@/features/appointments/appointmentCommandService';
import { useNavigation } from '@/navigation/NavigationStack';
import { Badge, Button, Field, Input } from '@/components/ui/Form';
import { Sheet } from '@/components/ui/Sheet';
import { ModalDialog } from '@/design-system/primitives/ModalDialog';
import { useClinicShell } from '@/app/AppProviders';
import {
  formatIndependentIdentityVerifier,
  normalizeIranianPhone,
  resolvePatientPhoneCandidates,
} from '@/features/patients/patientIdentityContract';

export function CallerIdAndWorkflowOverlays() {
  const {
    effectiveRole,
    callerIdOpen,
    setCallerIdOpen,
    smartWorkflowPopup,
    setSmartWorkflowPopup,
    patients,
    treatments,
    showSyncToast,
  } = useClinicShell();

  const { navigate } = useNavigation();

  const [incomingPhone, setIncomingPhone] = useState('');
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [callerNewFirstName, setCallerNewFirstName] = useState('');
  const [callerNewLastName, setCallerNewLastName] = useState('');
  const [callerApptTime, setCallerApptTime] = useState('17:00');
  const [callerBookingBusy, setCallerBookingBusy] = useState(false);

  const lookupResult = useMemo(
    () => resolvePatientPhoneCandidates(incomingPhone, patients),
    [incomingPhone, patients]
  );

  useEffect(() => {
    setSelectedCandidateId(null);
    setIdentityConfirmed(false);
  }, [lookupResult.normalizedPhone, lookupResult.status]);

  const selectedPatient =
    lookupResult.candidates.find((p) => p.id === selectedCandidateId) ?? null;
  const cleanPhone = lookupResult.normalizedPhone || normalizeIranianPhone(incomingPhone);
  const pTreatments = selectedPatient
    ? treatments.filter((t) => t.patient_id === selectedPatient.id)
    : [];

  const handleQuickBookExisting = async (pat: Patient) => {
    setCallerBookingBusy(true);
    const cmd = await saveAppointmentCommand({
      actorRole: effectiveRole,
      draft: {
        patient_id: pat.id,
        title: `نوبت تلفنی: ${pat.first_name} ${pat.last_name}`,
        appointment_date: todayGregorian(),
        appointment_time: callerApptTime || '17:00',
        duration_min: 30,
        type: 'checkup',
        status: 'confirmed',
        notes: 'ثبت از طریق کالر آیدی تماس ورودی',
        skipConflictCheck: true,
      },
    });
    setCallerBookingBusy(false);
    if (!cmd.ok) {
      HapticEngine.error();
      if (cmd.errorMessage) showSyncToast(cmd.errorMessage, 3200);
      return;
    }
    if (cmd.outcome === 'confirmed') {
      HapticEngine.success();
      showSyncToast(
        `نوبت فوری برای ${pat.first_name} ${pat.last_name} در ساعت ${callerApptTime} در سرور ثبت شد`,
        3500
      );
    } else {
      HapticEngine.warning();
      showSyncToast('نوبت در صف آفلاین ذخیره شد و پس از اتصال تایید می‌شود', 3500);
    }
    setCallerIdOpen(false);
    navigate('appointments', { date: todayGregorian() });
  };

  const handleQuickCreateAndBook = async () => {
    if (!callerNewFirstName.trim()) return;
    setCallerBookingBusy(true);
    const fileNo = String(1001 + patients.length);
    const patRes = await supabase
      .from('patients')
      .insert({
        first_name: callerNewFirstName.trim(),
        last_name: callerNewLastName.trim() || 'بیمار جدید',
        phone: cleanPhone,
        insurance_number: fileNo,
        notes: `[پرونده: ${fileNo}] ثبت از تماس ورودی`,
        status: 'active',
      })
      .select('id,first_name,last_name');
    const createdList = patRes.data;
    const newPat = Array.isArray(createdList) ? createdList[0] : null;
    const apptCmd = await saveAppointmentCommand({
      actorRole: effectiveRole,
      draft: {
        patient_id: newPat?.id ?? null,
        allowMissingPatient: !newPat?.id,
        title: `نوبت اول: ${callerNewFirstName.trim()} ${callerNewLastName.trim()}`,
        appointment_date: todayGregorian(),
        appointment_time: callerApptTime || '17:00',
        duration_min: 30,
        type: 'consultation',
        status: 'confirmed',
        notes: `تماس ورودی شماره ${cleanPhone}`,
        skipConflictCheck: true,
      },
    });
    setCallerBookingBusy(false);
    const patOk = verifyServerMutation(patRes);
    if (!apptCmd.ok) {
      HapticEngine.error();
      if (apptCmd.errorMessage) showSyncToast(apptCmd.errorMessage, 3200);
      return;
    }
    if (patOk && apptCmd.outcome === 'confirmed') {
      HapticEngine.success();
      showSyncToast(`پرونده و نوبت فوری برای ${callerNewFirstName} در سرور ثبت شد`, 3500);
    } else {
      HapticEngine.warning();
      showSyncToast('اطلاعات در صف آفلاین ذخیره شد و پس از اتصال تایید می‌شود', 3500);
    }
    setCallerIdOpen(false);
    setCallerNewFirstName('');
    setCallerNewLastName('');
    navigate('appointments', { date: todayGregorian() });
  };

  return (
    <>
      {/* Smart Caller-ID & Auto-Booking Sheet */}
      <Sheet
        open={callerIdOpen}
        onClose={() => setCallerIdOpen(false)}
        title="کالر آیدی هوشمند و نوبت‌دهی سریع"
        icon={<PhoneIncoming size={20} />}
        color="#176B52"
      >
        <div className="space-y-4">
          <div className="rounded-[20px] bg-[#F2FBF7] border border-[#B7E4CE] p-3 flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-[14px] bg-[#176B52] text-white flex items-center justify-center shrink-0">
              <PhoneCall size={20} />
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#0F4B39]">تشخیص شماره تماس بیمار</h4>
              <p className="text-[11px] text-[#176B52] mt-0.5">
                شماره تماس ورودی را وارد کنید تا پرونده بیمار فوراً شناسایی شود.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <Field label="شماره تماس ورودی بیمار">
                <Input
                  value={incomingPhone}
                  onChange={(e) => setIncomingPhone(e.target.value)}
                  placeholder="مثلاً 0912..."
                  className="font-mono font-bold text-left"
                />
              </Field>
            </div>
            <Field label="ساعت نوبت">
              <Input
                type="time"
                value={callerApptTime}
                onChange={(e) => setCallerApptTime(e.target.value)}
                className="font-mono font-bold"
              />
            </Field>
          </div>

          {patients.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              <span className="text-[11px] font-bold text-[#526779] shrink-0">بیماران اخیر:</span>
              {patients.slice(0, 4).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setIncomingPhone(p.phone || '')}
                  className="min-h-[var(--md-touch-min,48px)] px-3 py-2 rounded-[10px] bg-[#EEF3F7] hover:bg-[#DFF5EA] text-xs font-bold text-[#14283B] whitespace-nowrap shrink-0"
                >
                  {p.first_name} {p.last_name} ({p.phone || 'بدون شماره'})
                </button>
              ))}
            </div>
          )}

          {lookupResult.status === 'incomplete' && (
            <div
              data-testid="overlay_caller_id_incomplete_notice"
              className="rounded-[18px] bg-[#F8FAFC] border border-[#CBD5E1] p-3.5 text-xs text-[#334155] flex items-start gap-2.5"
            >
              <AlertTriangle size={16} className="text-[#D97706] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold text-[#0F172A]">
                  شماره ناقص است — انتخاب خودکار بیمار مجاز نیست
                </p>
                <p className="mt-0.5 leading-relaxed">
                  شماره کامل ({lookupResult.minDigitsRequired.toLocaleString('fa-IR')} رقم) را به فارسی، عربی یا انگلیسی وارد کنید تا تطبیق دقیق انجام شود.
                </p>
              </div>
            </div>
          )}

          {(lookupResult.status === 'single_exact_requires_confirmation' ||
            lookupResult.status === 'ambiguous_shared_phone') && (
            <div
              data-testid={
                lookupResult.status === 'ambiguous_shared_phone'
                  ? 'overlay_caller_id_shared_phone'
                  : 'overlay_caller_id_exact_match'
              }
              className={`rounded-[20px] p-4 shadow-md space-y-3 border ${
                lookupResult.status === 'ambiguous_shared_phone'
                  ? 'bg-[#FFFBEB] border-[#F59E0B] text-[#78350F]'
                  : 'bg-[#176B52] border-[#176B52] text-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      lookupResult.status === 'ambiguous_shared_phone'
                        ? 'bg-[#FEF3C7] text-[#92400E]'
                        : 'bg-white/20 text-white'
                    }`}
                  >
                    {lookupResult.status === 'ambiguous_shared_phone'
                      ? `شماره مشترک (${lookupResult.candidates.length.toLocaleString('fa-IR')} پرونده) — انتخاب دستی الزامی`
                      : 'تطبیق دقیق شماره — نیازمند تأیید هویت مستقل'}
                  </span>
                  <p
                    className={`text-xs mt-1.5 ${
                      lookupResult.status === 'ambiguous_shared_phone'
                        ? 'text-[#92400E]'
                        : 'text-emerald-100'
                    }`}
                  >
                    پیش از ثبت نوبت یا باز کردن پرونده، نام کامل و کد ملی / شماره پرونده بیمار را تطبیق و تأیید کنید.
                  </p>
                </div>
                {lookupResult.status === 'ambiguous_shared_phone' ? (
                  <AlertTriangle size={20} className="text-[#D97706] shrink-0" />
                ) : (
                  <ShieldCheck size={22} className="text-emerald-200 shrink-0" />
                )}
              </div>

              <div className="space-y-2">
                {lookupResult.candidates.map((cand) => {
                  const isPicked = selectedCandidateId === cand.id;
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      data-testid={`overlay_caller_candidate_${cand.id}`}
                      onClick={() => {
                        setSelectedCandidateId(cand.id);
                        setIdentityConfirmed(false);
                      }}
                      className={`w-full min-h-[var(--md-touch-min,48px)] text-right p-3 rounded-[14px] border-2 transition-all ${
                        isPicked
                          ? 'bg-white text-[#0F4B39] border-[#10B981]'
                          : 'bg-white/90 text-[#14283B] border-transparent hover:border-[#A7F3D0]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold">
                            {cand.first_name} {cand.last_name}
                          </p>
                          <p className="text-[11px] text-[#526779] mt-0.5">
                            {formatIndependentIdentityVerifier(cand)}
                          </p>
                        </div>
                        <Badge color={isPicked ? '#FFFFFF' : '#0F4B39'} bg={isPicked ? '#176B52' : '#DFF5EA'}>
                          {isPicked ? 'انتخاب‌شده' : 'انتخاب'}
                        </Badge>
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedPatient && (
                <label
                  data-testid="overlay_caller_identity_confirm_label"
                  className="flex items-start gap-2.5 p-2.5 rounded-[12px] bg-white text-[#14283B] cursor-pointer min-h-[48px]"
                >
                  <input
                    type="checkbox"
                    data-testid="overlay_caller_identity_confirm_checkbox"
                    checked={identityConfirmed}
                    onChange={(e) => setIdentityConfirmed(e.target.checked)}
                    className="mt-1 w-4 h-4 accent-[#176B52] shrink-0"
                  />
                  <span className="text-xs font-bold leading-relaxed">
                    تأیید می‌کنم هویت مستقل {selectedPatient.first_name} {selectedPatient.last_name} ({pTreatments.length.toLocaleString('fa-IR')} سابقه درمان) تطبیق داده شد.
                  </span>
                </label>
              )}

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-black/10">
                <button
                  type="button"
                  disabled={callerBookingBusy || !selectedPatient || !identityConfirmed}
                  onClick={() => {
                    if (selectedPatient && identityConfirmed) {
                      handleQuickBookExisting(selectedPatient);
                    }
                  }}
                  className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-[12px] bg-white text-[#0F4B39] font-bold text-xs disabled:opacity-50"
                >
                  {callerBookingBusy ? 'در حال ثبت...' : `ثبت نوبت فوری (${callerApptTime})`}
                </button>
                <button
                  type="button"
                  disabled={!selectedPatient || !identityConfirmed}
                  onClick={() => {
                    if (!selectedPatient || !identityConfirmed) return;
                    setCallerIdOpen(false);
                    navigate('patients', { recordId: selectedPatient.id });
                  }}
                  className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-[12px] bg-[#0F4B39] text-white font-bold text-xs disabled:opacity-50"
                >
                  مشاهده پرونده کامل
                </button>
              </div>
            </div>
          )}

          {lookupResult.status === 'no_match' && (
            <div className="rounded-[20px] bg-[#FFFBEB] border border-[#FDE0A6] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#92510C]">
                  پرونده‌ای با شماره <span dir="ltr" className="font-mono">{lookupResult.normalizedPhone}</span> یافت نشد — تشکیل فوری پرونده:
                </span>
                <Badge color="#92510C" bg="#FEF3C7">بیمار جدید</Badge>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="نام بیمار">
                  <Input
                    value={callerNewFirstName}
                    onChange={(e) => setCallerNewFirstName(e.target.value)}
                    placeholder="نام"
                  />
                </Field>
                <Field label="نام خانوادگی">
                  <Input
                    value={callerNewLastName}
                    onChange={(e) => setCallerNewLastName(e.target.value)}
                    placeholder="نام خانوادگی"
                  />
                </Field>
              </div>
              <Button
                color="#176B52"
                disabled={callerBookingBusy || !callerNewFirstName.trim()}
                onClick={handleQuickCreateAndBook}
                className="w-full"
              >
                {callerBookingBusy ? 'در حال ثبت...' : `تشکیل پرونده و ثبت نوبت (${callerApptTime})`}
              </Button>
            </div>
          )}
        </div>
      </Sheet>

      {/* Smart Cross-Role Real-Time Workflow Popup — P0 Accessible ModalDialog */}
      <ModalDialog
        open={Boolean(smartWorkflowPopup)}
        onClose={() => setSmartWorkflowPopup(null)}
        title={smartWorkflowPopup?.title ?? ''}
        subtitle={smartWorkflowPopup?.subtitle}
        headerBg={
          smartWorkflowPopup?.type === 'appointment_booked' ? '#142E43' : '#087C76'
        }
        headerBadge={
          smartWorkflowPopup ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-xs font-bold">
              <BellRing size={12} aria-hidden="true" />
              {smartWorkflowPopup.targetRolesLabel}
            </span>
          ) : null
        }
        maxWidthClass="max-w-md"
        testId="smart_workflow_popup"
        closeButtonTestId="smart_workflow_popup_close"
        closeLabel="بستن پنجره اطلاع‌رسانی"
      >
        {smartWorkflowPopup && (
          <div className="space-y-3">
            <div className="rounded-[16px] bg-[#F4F7F9] dark:bg-[#162738] border border-[#D8E2EA] dark:border-[#25394D] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#526779] dark:text-[#9FB1C1]">
                  نام بیمار:
                </span>
                <span className="text-xs font-bold text-[#14283B] dark:text-[#F1F5F9]">
                  {smartWorkflowPopup.patientName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#526779] dark:text-[#9FB1C1]">
                  پزشک معالج:
                </span>
                <span className="text-xs font-bold text-[#087C76] dark:text-[#2DD4BF]">
                  {smartWorkflowPopup.doctorName}
                </span>
              </div>
              <div className="pt-1.5 border-t border-[#D8E2EA] dark:border-[#25394D] flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#14283B] dark:text-[#F1F5F9]">
                  {smartWorkflowPopup.detailLine}
                </span>
                {smartWorkflowPopup.amountLine && (
                  <span className="text-xs font-bold text-[#176B52] dark:text-[#34D399] bg-[#DFF5EA] dark:bg-[#0D2B22] px-2 py-0.5 rounded-lg border border-[#B7E4CE] dark:border-[#1E5641]">
                    {smartWorkflowPopup.amountLine}
                  </span>
                )}
              </div>
              {smartWorkflowPopup.suggestedNextStep && (
                <div className="rounded-[10px] bg-[#E2F5F3] dark:bg-[#0E2A2B] border border-[#B8E5E1] dark:border-[#1D4E4F] px-2.5 py-1.5 text-xs font-bold text-[#065A56] dark:text-[#5EEAD4] leading-relaxed">
                  {smartWorkflowPopup.suggestedNextStep}
                </div>
              )}
              {smartWorkflowPopup.doctorSharePreview && (
                <div className="rounded-[10px] bg-[#FFFBEB] dark:bg-[#2B2110] border border-[#FDE0A6] dark:border-[#6B4A12] px-2.5 py-1.5 text-xs font-bold text-[#92510C] dark:text-[#FCD34D] leading-relaxed">
                  {smartWorkflowPopup.doctorSharePreview}
                </div>
              )}
              <div className="flex items-center justify-between text-xs text-[#526779] dark:text-[#9FB1C1] pt-1">
                <span>ثبت توسط: {smartWorkflowPopup.actorName}</span>
                <span>ساعت {smartWorkflowPopup.timestamp}</span>
              </div>
            </div>

            {smartWorkflowPopup.type === 'appointment_booked' ? (
              <div className="space-y-2">
                <button
                  type="button"
                  data-testid="smart_popup_open_treatment_btn"
                  onClick={() => {
                    setSmartWorkflowPopup(null);
                    navigate('treatments', { recordId: smartWorkflowPopup.patientId });
                  }}
                  className="w-full min-h-[48px] py-2.5 px-3.5 rounded-[var(--radius-btn,12px)] bg-[#087C76] hover:bg-[#065A56] text-white text-xs font-bold flex items-center justify-center gap-2"
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  ورود به چارت درمان (ویژه پزشک و مدیر)
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSmartWorkflowPopup(null);
                      navigate('appointments');
                    }}
                    className="min-h-[48px] py-2 px-3 rounded-[var(--radius-btn,12px)] bg-[#EEF3F7] dark:bg-[#162738] text-[#14283B] dark:text-[#F1F5F9] text-xs font-bold"
                  >
                    مشاهده لیست نوبت‌ها
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSmartWorkflowPopup(null);
                      navigate('patients', { recordId: smartWorkflowPopup.patientId });
                    }}
                    className="min-h-[48px] py-2 px-3 rounded-[var(--radius-btn,12px)] bg-[#EEF3F7] dark:bg-[#162738] text-[#14283B] dark:text-[#F1F5F9] text-xs font-bold"
                  >
                    پرونده کامل بیمار
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  data-testid="smart_popup_open_finance_btn"
                  onClick={() => {
                    setSmartWorkflowPopup(null);
                    navigate('finance');
                  }}
                  className="w-full min-h-[48px] py-2.5 px-3.5 rounded-[var(--radius-btn,12px)] bg-[#176B52] hover:bg-[#0F4B39] text-white text-xs font-bold flex items-center justify-center gap-2"
                >
                  <CheckCircle2 size={16} aria-hidden="true" />
                  ثبت دریافتی، تقسیط یا چک ضمانت
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="smart_popup_open_next_appt_btn"
                    onClick={() => {
                      setSmartWorkflowPopup(null);
                      navigate('appointments');
                    }}
                    className="min-h-[48px] py-2 px-3 rounded-[var(--radius-btn,12px)] bg-[#E2F5F3] dark:bg-[#0E2A2B] text-[#065A56] dark:text-[#5EEAD4] border border-[#B8E5E1] dark:border-[#1D4E4F] text-xs font-bold"
                  >
                    تعیین نوبت جلسه بعد
                  </button>
                  <button
                    type="button"
                    data-testid="smart_popup_open_lab_btn"
                    onClick={() => {
                      setSmartWorkflowPopup(null);
                      navigate('lab');
                    }}
                    className="min-h-[48px] py-2 px-3 rounded-[var(--radius-btn,12px)] bg-[#FFFBEB] dark:bg-[#2B2110] text-[#92510C] dark:text-[#FCD34D] border border-[#FDE0A6] dark:border-[#6B4A12] text-xs font-bold"
                  >
                    سفارش لابراتوار
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </ModalDialog>
    </>
  );
}
