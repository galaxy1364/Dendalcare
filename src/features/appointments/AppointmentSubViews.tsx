import { useEffect, useState } from 'react';
import {
  AlertTriangle, BadgeCheck, CalendarDays, CheckCircle2, Clock, Layers,
  PhoneIncoming, Play, ShieldCheck, Sparkles, UserPlus, UserX, XCircle,
} from 'lucide-react';
import { type Appointment, type Patient } from '@/lib/supabase';
import { Sheet } from '@/components/ui/Sheet';
import { Badge, Button, Field, Input } from '@/components/ui/Form';
import { jalaliToFa, toJalaliStr } from '@/lib/jalali';
import { CLINIC_UNITS, minutesToTime, timeToMinutes, type SuggestedSlot } from '@/lib/appointments';
import {
  formatIndependentIdentityVerifier,
  type PatientPhoneLookupResult,
} from '@/features/patients/patientIdentityContract';

export type ApptTabMode = 'daily' | 'units' | 'caller_id' | 'free_slots';

export const STATUS_ACTIONS: Record<string, { status: string; label: string; icon: React.ReactNode; className: string }[]> = {
  scheduled: [
    { status: 'confirmed', label: 'تایید', icon: <BadgeCheck size={13} />, className: 'bg-emerald-50 text-emerald-600' },
    { status: 'arrived', label: 'حضور بیمار', icon: <Clock size={13} />, className: 'bg-teal-50 text-teal-700' },
    { status: 'cancelled', label: 'لغو', icon: <XCircle size={13} />, className: 'bg-red-50 text-red-500' },
  ],
  confirmed: [
    { status: 'arrived', label: 'حضور بیمار', icon: <Clock size={13} />, className: 'bg-teal-50 text-teal-700' },
    { status: 'in_progress', label: 'شروع درمان', icon: <Play size={13} />, className: 'bg-blue-50 text-blue-600' },
    { status: 'no_show', label: 'غیبت', icon: <UserX size={13} />, className: 'bg-gray-100 text-gray-500' },
    { status: 'cancelled', label: 'لغو', icon: <XCircle size={13} />, className: 'bg-red-50 text-red-500' },
  ],
  arrived: [
    { status: 'waiting', label: 'انتظار یونیت', icon: <Clock size={13} />, className: 'bg-amber-50 text-amber-700' },
    { status: 'in_progress', label: 'شروع درمان', icon: <Play size={13} />, className: 'bg-blue-50 text-blue-600' },
    { status: 'no_show', label: 'غیبت', icon: <UserX size={13} />, className: 'bg-gray-100 text-gray-500' },
    { status: 'cancelled', label: 'لغو', icon: <XCircle size={13} />, className: 'bg-red-50 text-red-500' },
  ],
  waiting: [
    { status: 'in_progress', label: 'شروع درمان', icon: <Play size={13} />, className: 'bg-blue-50 text-blue-600' },
    { status: 'cancelled', label: 'لغو', icon: <XCircle size={13} />, className: 'bg-red-50 text-red-500' },
  ],
  in_progress: [
    { status: 'completed', label: 'تکمیل', icon: <CheckCircle2 size={13} />, className: 'bg-green-50 text-green-600' },
    { status: 'cancelled', label: 'لغو', icon: <XCircle size={13} />, className: 'bg-red-50 text-red-500' },
  ],
};

export function AppointmentCallerIdPanel({
  incomingPhone,
  onChangeIncomingPhone,
  patients,
  lookupResult,
  onBookExisting,
  onOpenQuickNewPatient,
}: {
  incomingPhone: string;
  onChangeIncomingPhone: (val: string) => void;
  patients: Patient[];
  lookupResult: PatientPhoneLookupResult<Patient>;
  onBookExisting: (patientId: string) => void;
  onOpenQuickNewPatient: () => void;
}) {
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [identityConfirmed, setIdentityConfirmed] = useState(false);

  // Reset explicit selection & confirmation whenever the normalized phone changes
  useEffect(() => {
    setSelectedCandidateId(null);
    setIdentityConfirmed(false);
  }, [lookupResult.normalizedPhone, lookupResult.status]);

  const selectedCandidate =
    lookupResult.candidates.find((c) => c.id === selectedCandidateId) ?? null;

  return (
    <div
      data-testid="appointments_caller_id_panel"
      className="glass-card p-4 space-y-3 border-2 border-amber-300/80 animate-fade-in"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md">
            <PhoneIncoming size={20} />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-gray-800">تشخیص ایمن تماس بیمار (Caller ID)</h3>
            <p className="text-xs text-gray-500">
              شماره کامل را به فارسی، عربی یا انگلیسی وارد کنید؛ انتخاب خودکار بدون تأیید هویت مستقل غیرفعال است.
            </p>
          </div>
        </div>
      </div>

      <Field label="شماره تماس کامل ورودی بیمار (۱۱ رقمی موبایل یا شماره ثابت کامل)">
        <Input
          dir="ltr"
          data-testid="appointments_caller_id_input"
          value={incomingPhone}
          onChange={(e) => onChangeIncomingPhone(e.target.value)}
          placeholder="مثلاً 09123456789 یا ۰۹۱۲۳۴۵۶۷۸۹"
          className="text-center font-mono font-bold text-base tracking-wider"
        />
      </Field>

      {patients.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-gray-500 font-semibold">تست سریع تماس بیماران فعلی:</span>
          {patients
            .filter((p) => p.phone)
            .slice(0, 4)
            .map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onChangeIncomingPhone(p.phone || '')}
                className="min-h-[var(--md-touch-min,48px)] px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold border border-amber-200"
              >
                📞 {p.first_name} {p.last_name} ({p.phone})
              </button>
            ))}
        </div>
      )}

      {lookupResult.status === 'incomplete' && (
        <div
          data-testid="caller_id_incomplete_notice"
          className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 flex items-start gap-2"
        >
          <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-extrabold text-slate-900">شماره تماس ناقص است — انتخاب خودکار بیمار مجاز نیست</p>
            <p className="mt-0.5 text-slate-600">
              شماره استانداردشده فعلی: <span dir="ltr" className="font-mono font-bold">{lookupResult.normalizedPhone}</span>{' '}
              ({jalaliToFa(lookupResult.normalizedPhone.length)} رقم از {jalaliToFa(lookupResult.minDigitsRequired)} رقم). برای تطبیق دقیق، شماره کامل بیمار را وارد کنید.
            </p>
          </div>
        </div>
      )}

      {(lookupResult.status === 'single_exact_requires_confirmation' ||
        lookupResult.status === 'ambiguous_shared_phone') && (
        <div
          data-testid={
            lookupResult.status === 'ambiguous_shared_phone'
              ? 'caller_id_shared_phone_panel'
              : 'caller_id_single_match_panel'
          }
          className={`rounded-2xl p-3.5 space-y-3 border-2 ${
            lookupResult.status === 'ambiguous_shared_phone'
              ? 'bg-amber-50/90 border-amber-400'
              : 'bg-emerald-50 border-emerald-300'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span
                className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full ${
                  lookupResult.status === 'ambiguous_shared_phone'
                    ? 'text-amber-900 bg-amber-200'
                    : 'text-emerald-800 bg-emerald-200/80'
                }`}
              >
                {lookupResult.status === 'ambiguous_shared_phone'
                  ? `شماره مشترک بین ${jalaliToFa(lookupResult.candidates.length)} پرونده — انتخاب دستی و تأیید هویت الزامی است`
                  : 'تطبیق دقیق شماره یافت شد — نیازمند تأیید هویت مستقل'}
              </span>
              <p className="text-xs text-gray-700 mt-1">
                پیش از ثبت نوبت، پرونده صحیح را انتخاب کرده و نام کامل و کد ملی / شماره پرونده را با مراجعه‌کننده تطبیق دهید.
              </p>
            </div>
            {lookupResult.status === 'ambiguous_shared_phone' ? (
              <AlertTriangle size={22} className="text-amber-700 shrink-0" />
            ) : (
              <ShieldCheck size={24} className="text-emerald-700 shrink-0" />
            )}
          </div>

          <div className="space-y-2">
            {lookupResult.candidates.map((candidate) => {
              const isSelected = selectedCandidateId === candidate.id;
              return (
                <button
                  key={candidate.id}
                  type="button"
                  data-testid={`caller_id_candidate_${candidate.id}`}
                  onClick={() => {
                    setSelectedCandidateId(candidate.id);
                    setIdentityConfirmed(false);
                  }}
                  className={`w-full min-h-[var(--md-touch-min,48px)] text-right p-3 rounded-xl border-2 transition-all ${
                    isSelected
                      ? 'bg-white border-emerald-600 shadow-sm'
                      : 'bg-white/80 border-slate-200 hover:border-emerald-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-black text-slate-900">
                        {candidate.first_name} {candidate.last_name}
                      </p>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        {formatIndependentIdentityVerifier(candidate)}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full ${
                        isSelected ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isSelected ? 'انتخاب‌شده' : 'انتخاب پرونده'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {selectedCandidate && (
            <label
              data-testid="caller_id_identity_confirm_label"
              className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white border border-emerald-200 cursor-pointer min-h-[48px]"
            >
              <input
                type="checkbox"
                data-testid="caller_id_identity_confirm_checkbox"
                checked={identityConfirmed}
                onChange={(e) => setIdentityConfirmed(e.target.checked)}
                className="mt-1 w-4 h-4 accent-emerald-600 shrink-0"
              />
              <span className="text-xs font-bold text-slate-800 leading-relaxed">
                هویت مستقل بیمار ({selectedCandidate.first_name} {selectedCandidate.last_name}) با{' '}
                {formatIndependentIdentityVerifier(selectedCandidate)} بررسی و تأیید شد.
              </span>
            </label>
          )}

          <Button
            color="#10B981"
            disabled={!selectedCandidate || !identityConfirmed}
            onClick={() => {
              if (selectedCandidate && identityConfirmed) {
                onBookExisting(selectedCandidate.id);
              }
            }}
            className="w-full"
            icon={<CalendarDays size={16} />}
          >
            {selectedCandidate && identityConfirmed
              ? `ثبت نوبت فوری برای ${selectedCandidate.first_name} ${selectedCandidate.last_name}`
              : 'ابتدا پرونده را انتخاب و هویت مستقل را تأیید کنید'}
          </Button>
        </div>
      )}

      {lookupResult.status === 'no_match' && (
        <div
          data-testid="caller_id_no_match_panel"
          className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-extrabold text-amber-800 bg-amber-200/70 px-2 py-0.5 rounded-full">
                بیمار جدید (فاقد پرونده قبلی)
              </span>
              <h4 className="text-sm font-black text-gray-900 mt-1">
                شماره <span dir="ltr" className="font-mono">{lookupResult.normalizedPhone}</span> در سیستم پرونده ندارد
              </h4>
              <p className="text-xs text-gray-600">
                با یک کلیک پرونده سریع تشکیل دهید و همزمان نوبت بدون تداخل ثبت کنید.
              </p>
            </div>
            <UserPlus size={26} className="text-amber-600 shrink-0" />
          </div>
          <Button
            color="#F59E0B"
            onClick={onOpenQuickNewPatient}
            className="w-full"
            icon={<UserPlus size={16} />}
          >
            تشکیل پرونده سریع و تعیین نوبت اتوماتیک (فول‌اسکرین)
          </Button>
        </div>
      )}
    </div>
  );
}

export function AppointmentFreeSlotsPanel({
  currentDate,
  dayFreeSlots,
  onSelectSlot,
}: {
  currentDate: string;
  dayFreeSlots: SuggestedSlot[];
  onSelectSlot: () => void;
}) {
  return (
    <div className="glass-card p-4 space-y-3 animate-fade-in">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-extrabold text-gray-800 flex items-center gap-1.5">
          <Sparkles size={16} className="text-amber-500" />
          بازه‌های زمانی آزاد در تاریخ {toJalaliStr(currentDate)}
        </h3>
        <Badge color="#10B981" bg="#D1FAE5">
          {jalaliToFa(dayFreeSlots.length)} نوبت خالی
        </Badge>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {dayFreeSlots.map((slot) => (
          <button
            key={slot.time}
            onClick={onSelectSlot}
            className="min-h-[var(--md-touch-min,48px)] p-2.5 rounded-2xl bg-emerald-50/80 hover:bg-emerald-100 border border-emerald-200 text-right transition-all haptic"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-black text-emerald-800">
                {slot.time.replace(/\d/g, (d: string) => jalaliToFa(Number(d)))}
              </span>
              <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-white text-emerald-700">
                {slot.shiftLabel}
              </span>
            </div>
            <p className="text-[11px] text-emerald-700 mt-1">
              تا ساعت {slot.endTime.replace(/\d/g, (d: string) => jalaliToFa(Number(d)))} • آماده رزرو
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}

export function AppointmentUnitsTimelinePanel({
  dayAppts,
  getPatient,
  onOpenEdit,
}: {
  dayAppts: Appointment[];
  getPatient: (id: string | null) => Patient | undefined;
  onOpenEdit: (apt: Appointment) => void;
}) {
  return (
    <div className="space-y-2.5 animate-fade-in">
      {CLINIC_UNITS.map((unit) => {
        const unitAppts = dayAppts.filter(
          (a) => (a.room || CLINIC_UNITS[0].value) === unit.value
        );
        return (
          <div key={unit.value} className="glass-card p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-gray-800 flex items-center gap-1.5">
                <Layers size={14} className="text-amber-600" />
                {unit.label}
              </span>
              <Badge color="#F59E0B" bg="#FEF3C7">
                {jalaliToFa(unitAppts.length)} نوبت فعال
              </Badge>
            </div>
            {unitAppts.length === 0 ? (
              <p className="text-xs text-emerald-600 font-semibold flex items-center gap-1">
                <ShieldCheck size={13} /> تمام ساعات این یونیت در این تاریخ آزاد است
              </p>
            ) : (
              <div className="space-y-1.5">
                {unitAppts.map((apt) => {
                  const p = getPatient(apt.patient_id);
                  const st = apt.appointment_time.slice(0, 5);
                  const et = minutesToTime(timeToMinutes(st) + apt.duration_min);
                  return (
                    <div
                      key={apt.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`ویرایش نوبت ${p ? `${p.first_name} ${p.last_name}` : 'بیمار'}`}
                      onClick={() => onOpenEdit(apt)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenEdit(apt);
                        }
                      }}
                      className="min-h-[var(--md-touch-min,48px)] flex items-center justify-between p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
                    >
                      <span className="text-xs font-bold text-gray-800">
                        {p ? `${p.first_name} ${p.last_name}` : 'بیمار'}
                      </span>
                      <span className="text-xs font-mono font-bold text-amber-700">
                        {st.replace(/\d/g, (d) => jalaliToFa(Number(d)))} -{' '}
                        {et.replace(/\d/g, (d) => jalaliToFa(Number(d)))}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function QuickNewPatientSheet({
  open,
  onClose,
  incomingPhone,
  onChangeIncomingPhone,
  quickFirstName,
  onChangeQuickFirstName,
  quickLastName,
  onChangeQuickLastName,
  quickFileNo,
  onChangeQuickFileNo,
  savingQuickPatient,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  incomingPhone: string;
  onChangeIncomingPhone: (v: string) => void;
  quickFirstName: string;
  onChangeQuickFirstName: (v: string) => void;
  quickLastName: string;
  onChangeQuickLastName: (v: string) => void;
  quickFileNo: string;
  onChangeQuickFileNo: (v: string) => void;
  savingQuickPatient: boolean;
  onSubmit: () => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="تشکیل سریع پرونده از تماس ورودی و تعیین نوبت"
      subtitle={`شماره تماس: ${incomingPhone}`}
      icon={<UserPlus size={20} />}
      color="#10B981"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="نام بیمار">
            <Input
              value={quickFirstName}
              onChange={(e) => onChangeQuickFirstName(e.target.value)}
              placeholder="نام"
            />
          </Field>
          <Field label="نام خانوادگی">
            <Input
              value={quickLastName}
              onChange={(e) => onChangeQuickLastName(e.target.value)}
              placeholder="نام خانوادگی"
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="شماره موبایل">
            <Input
              dir="ltr"
              value={incomingPhone}
              onChange={(e) => onChangeIncomingPhone(e.target.value)}
              placeholder="0912..."
            />
          </Field>
          <Field label="شماره پرونده دستی (اختیاری)">
            <Input
              value={quickFileNo}
              onChange={(e) => onChangeQuickFileNo(e.target.value)}
              placeholder="مثلاً 1403-108"
            />
          </Field>
        </div>
        <Button
          color="#10B981"
          disabled={savingQuickPatient || !quickFirstName.trim()}
          onClick={onSubmit}
          className="w-full"
        >
          {savingQuickPatient ? 'در حال ثبت پرونده...' : 'ذخیره پرونده و انتقال به فرم تعیین نوبت'}
        </Button>
      </div>
    </Sheet>
  );
}
