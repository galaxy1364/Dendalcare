import { useState, useRef } from 'react';
import {
  Anchor, CalendarClock, Check, CheckCircle2, Clock, Copy,
  CreditCard, FileCheck, FlaskConical, MessageSquare, Package, Send,
} from 'lucide-react';
import { type Patient, type Reminder } from '@/lib/supabase';
import { Sheet } from '@/components/ui/Sheet';
import { Button, Field, Input, Select, Textarea } from '@/components/ui/Form';
import { JalaliDatePicker } from '@/components/ui/JalaliDatePicker';
import { todayGregorian } from '@/lib/jalali';
import { type LiveSmartAlert, type SmartReminderRules } from '@/lib/smartReminderEngine';

export const CATEGORIES = [
  { value: 'appointment', label: 'نوبت و ویزیت' },
  { value: 'payment', label: 'چک، اقساط و بدهی' },
  { value: 'lab', label: 'لابراتوار رفت و برگشت' },
  { value: 'implant', label: 'مراحل ایمپلنت' },
  { value: 'inventory', label: 'کمبود و انقضای انبار' },
  { value: 'treatment', label: 'پیگیری درمان' },
  { value: 'follow_up', label: 'فالوآپ بیمار' },
  { value: 'other', label: 'سایر' },
];

export const PRIORITIES = [
  { value: 'low', label: 'کم', color: '#9CA3AF', bg: '#F3F4F6' },
  { value: 'medium', label: 'متوسط', color: '#F59E0B', bg: '#FEF3C7' },
  { value: 'high', label: 'زیاد', color: '#F97316', bg: '#FFEDD5' },
  { value: 'urgent', label: 'فوری', color: '#EF4444', bg: '#FEE2E2' },
];

export const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  pending: { label: 'در انتظار پیگیری', color: '#F59E0B', bg: '#FEF3C7' },
  sent: { label: 'اطلاع‌رسانی شده', color: '#3B82F6', bg: '#DBEAFE' },
  done: { label: 'انجام‌شده', color: '#22C55E', bg: '#DCFCE7' },
  snoozed: { label: 'به تعویق افتاده', color: '#9CA3AF', bg: '#F3F4F6' },
};

export const CATEGORY_COLORS: Record<string, string> = {
  appointment: '#F59E0B',
  treatment: '#8B5CF6',
  lab: '#EC4899',
  implant: '#06B6D4',
  payment: '#22C55E',
  inventory: '#F97316',
  follow_up: '#3B82F6',
  other: '#6B7280',
};

export const IMPLANT_PIPELINE = [
  { value: 'planning', label: 'برنامه‌ریزی' },
  { value: 'extraction_and_graft', label: 'کشیدن/پیوند' },
  { value: 'implant_placement', label: 'جراحی فیکسچر' },
  { value: 'osseointegration', label: 'هیلینگ' },
  { value: 'abutment_placement', label: 'قالب‌گیری' },
  { value: 'crown_fitting', label: 'نصب روکش' },
  { value: 'completed', label: 'تکمیل' },
];

export const LAB_PIPELINE = [
  { value: 'sent', label: 'ارسال به لابراتوار' },
  { value: 'in_progress', label: 'در حال ساخت' },
  { value: 'received', label: 'دریافت در مطب' },
  { value: 'delivered_to_patient', label: 'تحویل به بیمار' },
];

export const URGENCY_STYLES: Record<LiveSmartAlert['urgency'], { label: string; color: string; bg: string; border: string }> = {
  critical: { label: 'بحرانی / سررسید گذشته', color: '#DC2626', bg: '#FEE2E2', border: '#EF4444' },
  today: { label: 'فوری / موعد امروز', color: '#D97706', bg: '#FEF3C7', border: '#F59E0B' },
  upcoming: { label: 'پیش‌هشدار هوشمند', color: '#2563EB', bg: '#DBEAFE', border: '#3B82F6' },
  normal: { label: 'عادی', color: '#64748B', bg: '#F1F5F9', border: '#94A3B8' },
};

export type ReminderTabMode =
  | 'live_radar'
  | 'finance'
  | 'implant_lab'
  | 'appointments'
  | 'inventory'
  | 'stored';

export function ReminderRulesConfigPanel({
  rules,
  onUpdateRules,
}: {
  rules: SmartReminderRules;
  onUpdateRules: (partial: Partial<SmartReminderRules>) => void;
}) {
  return (
    <div className="mt-2.5 pt-2.5 border-t border-gray-200/80 space-y-2.5 animate-slide-down">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <span className="text-xs font-extrabold text-gray-800">
          تنظیم هوشمند بازه پیش‌هشدار (چند روز قبل از سررسید به شما هشدار دهد؟)
        </span>
        <label className="min-h-[var(--md-touch-min,48px)] flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-2 rounded-xl border border-emerald-200 cursor-pointer">
          <input
            type="checkbox"
            checked={rules.autoPilotEnabled}
            onChange={(e) => onUpdateRules({ autoPilotEnabled: e.target.checked })}
            className="accent-emerald-600"
          />
          <span>اتوپایلوت هوشمند (پایش خودکار ۲۴ ساعته)</span>
        </label>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-xs">
        <div className="bg-gray-50 p-2 rounded-xl border border-gray-200/70">
          <span className="text-gray-500 block mb-1 flex items-center gap-1">
            <FileCheck size={12} className="text-amber-600" /> چک و سفته:
          </span>
          <select
            value={rules.checkLeadDays}
            onChange={(e) => onUpdateRules({ checkLeadDays: Number(e.target.value) })}
            className="w-full min-h-[40px] bg-white rounded-lg px-2 py-1 font-bold text-gray-800 border border-gray-200"
          >
            {[1, 2, 3, 5, 7, 10, 14, 30].map((d) => (
              <option key={d} value={d}>{d.toLocaleString('fa-IR')} روز قبل</option>
            ))}
          </select>
        </div>

        <div className="bg-gray-50 p-2 rounded-xl border border-gray-200/70">
          <span className="text-gray-500 block mb-1 flex items-center gap-1">
            <CreditCard size={12} className="text-emerald-600" /> اقساط ماهانه:
          </span>
          <select
            value={rules.installmentLeadDays}
            onChange={(e) => onUpdateRules({ installmentLeadDays: Number(e.target.value) })}
            className="w-full min-h-[40px] bg-white rounded-lg px-2 py-1 font-bold text-gray-800 border border-gray-200"
          >
            {[1, 2, 3, 5, 7, 10, 14].map((d) => (
              <option key={d} value={d}>{d.toLocaleString('fa-IR')} روز قبل</option>
            ))}
          </select>
        </div>

        <div className="bg-gray-50 p-2 rounded-xl border border-gray-200/70">
          <span className="text-gray-500 block mb-1 flex items-center gap-1">
            <Anchor size={12} className="text-cyan-600" /> مراحل ایمپلنت:
          </span>
          <select
            value={rules.implantLeadDays}
            onChange={(e) => onUpdateRules({ implantLeadDays: Number(e.target.value) })}
            className="w-full min-h-[40px] bg-white rounded-lg px-2 py-1 font-bold text-gray-800 border border-gray-200"
          >
            {[1, 2, 3, 5, 7, 14, 30].map((d) => (
              <option key={d} value={d}>{d.toLocaleString('fa-IR')} روز قبل</option>
            ))}
          </select>
        </div>

        <div className="bg-gray-50 p-2 rounded-xl border border-gray-200/70">
          <span className="text-gray-500 block mb-1 flex items-center gap-1">
            <FlaskConical size={12} className="text-pink-600" /> لابراتوار:
          </span>
          <select
            value={rules.labLeadDays}
            onChange={(e) => onUpdateRules({ labLeadDays: Number(e.target.value) })}
            className="w-full min-h-[40px] bg-white rounded-lg px-2 py-1 font-bold text-gray-800 border border-gray-200"
          >
            {[1, 2, 3, 5, 7].map((d) => (
              <option key={d} value={d}>{d.toLocaleString('fa-IR')} روز قبل</option>
            ))}
          </select>
        </div>

        <div className="bg-gray-50 p-2 rounded-xl border border-gray-200/70">
          <span className="text-gray-500 block mb-1 flex items-center gap-1">
            <CalendarClock size={12} className="text-blue-600" /> نوبت بیمار:
          </span>
          <select
            value={rules.appointmentLeadDays}
            onChange={(e) => onUpdateRules({ appointmentLeadDays: Number(e.target.value) })}
            className="w-full min-h-[40px] bg-white rounded-lg px-2 py-1 font-bold text-gray-800 border border-gray-200"
          >
            {[1, 2, 3, 5, 7].map((d) => (
              <option key={d} value={d}>{d.toLocaleString('fa-IR')} روز قبل</option>
            ))}
          </select>
        </div>

        <div className="bg-gray-50 p-2 rounded-xl border border-gray-200/70">
          <span className="text-gray-500 block mb-1 flex items-center gap-1">
            <Package size={12} className="text-orange-600" /> انقضای انبار:
          </span>
          <select
            value={rules.inventoryExpiryLeadDays}
            onChange={(e) => onUpdateRules({ inventoryExpiryLeadDays: Number(e.target.value) })}
            className="w-full min-h-[40px] bg-white rounded-lg px-2 py-1 font-bold text-gray-800 border border-gray-200"
          >
            {[7, 14, 30, 60, 90].map((d) => (
              <option key={d} value={d}>{d.toLocaleString('fa-IR')} روز قبل</option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

export function SmartSmsComposerSheet({
  smsAlert,
  onChangeSmsAlert,
  onClose,
}: {
  smsAlert: { patientName: string; phone: string | null; text: string } | null;
  onChangeSmsAlert: (next: { patientName: string; phone: string | null; text: string }) => void;
  onClose: () => void;
}) {
  const [copiedSms, setCopiedSms] = useState(false);

  return (
    <Sheet
      open={!!smsAlert}
      onClose={() => {
        setCopiedSms(false);
        onClose();
      }}
      title={smsAlert ? `ارسال پیام هوشمند به ${smsAlert.patientName}` : ''}
      icon={<MessageSquare size={20} />}
      color="#4F46E5"
    >
      {smsAlert && (
        <div className="space-y-3.5">
          <Field label="متن پیام هوشمند آماده ارسال (قابل ویرایش)">
            <Textarea
              rows={4}
              value={smsAlert.text}
              onChange={(e) => onChangeSmsAlert({ ...smsAlert, text: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              onClick={() => {
                navigator.clipboard?.writeText(smsAlert.text);
                setCopiedSms(true);
                setTimeout(() => setCopiedSms(false), 2000);
              }}
              className="min-h-[var(--md-touch-min,48px)] py-2.5 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
            >
              {copiedSms ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}
              {copiedSms ? 'کپی شد!' : 'کپی متن پیام'}
            </button>

            {smsAlert.phone && (
              <a
                href={`sms:${smsAlert.phone}?body=${encodeURIComponent(smsAlert.text)}`}
                className="min-h-[var(--md-touch-min,48px)] py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 no-underline transition-all"
              >
                <Send size={14} />
                ارسال پیامک (SMS)
              </a>
            )}

            {smsAlert.phone && (
              <a
                href={`https://wa.me/${smsAlert.phone.replace(/^0/, '98')}?text=${encodeURIComponent(smsAlert.text)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[var(--md-touch-min,48px)] py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 no-underline transition-all"
              >
                <MessageSquare size={14} />
                ارسال در واتساپ
              </a>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}

export function ReminderForm({
  reminder,
  patients,
  onSave,
  saving,
}: {
  reminder: Reminder | null;
  patients: Patient[];
  onSave: (d: Partial<Reminder>) => Promise<boolean>;
  saving: boolean;
}) {
  const [form, setForm] = useState({
    patient_id: reminder?.patient_id ?? '',
    title: reminder?.title ?? '',
    description: reminder?.description ?? '',
    reminder_date: reminder?.reminder_date ?? todayGregorian(),
    reminder_time: reminder?.reminder_time ?? '09:00',
    category: reminder?.category ?? 'payment',
    priority: reminder?.priority ?? 'high',
    status: reminder?.status ?? 'pending',
  });

  const [formError, setFormError] = useState<string | null>(null);
  const submit = async () => {
    if (!form.title.trim()) {
      setFormError('عنوان یادآوری را وارد کنید.');
      return;
    }
    setFormError(null);
    const ok = await onSave({
      ...form,
      title: form.title.trim(),
      description: form.description.trim() || null,
      patient_id: form.patient_id || null,
      reminder_time: form.reminder_time || undefined,
    });
    if (!ok) setFormError('ذخیره انجام نشد. لطفاً دوباره تلاش کنید.');
  };

  return (
    <div className="space-y-4">
      <Field label="عنوان"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="عنوان یادآوری" /></Field>
      <Field label="شرح"><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} placeholder="شرح..." /></Field>
      <Field label="بیمار (اختیاری)">
        <Select
          value={form.patient_id}
          onChange={(e) => setForm({ ...form, patient_id: e.target.value })}
          options={[
            { value: '', label: 'بدون بیمار' },
            ...patients.map((p) => ({ value: p.id, label: `${p.first_name} ${p.last_name}` })),
          ]}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="تاریخ یادآوری"><JalaliDatePicker value={form.reminder_date} onChange={(v) => setForm({ ...form, reminder_date: v })} /></Field>
        <Field label="ساعت"><Input type="time" value={form.reminder_time} onChange={(e) => setForm({ ...form, reminder_time: e.target.value })} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="بخش">
          <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} options={CATEGORIES} />
        </Field>
        <Field label="اولویت">
          <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} options={PRIORITIES.map((p) => ({ value: p.value, label: p.label }))} />
        </Field>
      </div>
      {formError && <p className="text-xs text-red-500 px-1">{formError}</p>}
      <Button onClick={submit} color="#EF4444" disabled={saving} className="w-full">
        {saving ? 'در حال ذخیره...' : 'ذخیره یادآوری'}
      </Button>
    </div>
  );
}

export function SwipeableReminderCard({
  children,
  borderColor,
  onAcknowledge,
  onSnooze,
}: {
  children: React.ReactNode;
  borderColor: string;
  onAcknowledge: () => void;
  onSnooze: () => void;
}) {
  const [dragX, setDragX] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const axisRef = useRef<'x' | 'y' | null>(null);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button, a, select, input')) return;
    startRef.current = { x: e.clientX, y: e.clientY };
    axisRef.current = null;
    setSwiping(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startRef.current) return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    if (!axisRef.current) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      axisRef.current = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    }
    if (axisRef.current === 'x') {
      const clamped = Math.max(-130, Math.min(130, dx));
      setDragX(clamped);
    }
  };

  const finishSwipe = () => {
    if (!startRef.current) return;
    const finalX = dragX;
    startRef.current = null;
    axisRef.current = null;
    setSwiping(false);
    if (finalX <= -64) {
      setDragX(0);
      onAcknowledge();
    } else if (finalX >= 64) {
      setDragX(0);
      onSnooze();
    } else {
      setDragX(0);
    }
  };

  return (
    <div className="relative rounded-3xl overflow-hidden">
      <div
        className="absolute inset-0 flex items-center justify-between px-4 pointer-events-none"
        aria-hidden="true"
      >
        <div
          className="flex items-center gap-1.5 text-amber-800 bg-amber-100 px-3 py-1.5 rounded-2xl border border-amber-300 text-xs font-black transition-opacity"
          style={{ opacity: dragX > 18 ? 1 : 0 }}
        >
          <Clock size={14} />
          <span>۱۵ دقیقه بعد</span>
        </div>
        <div
          className="flex items-center gap-1.5 text-emerald-800 bg-emerald-100 px-3 py-1.5 rounded-2xl border border-emerald-300 text-xs font-black transition-opacity"
          style={{ opacity: dragX < -18 ? 1 : 0 }}
        >
          <CheckCircle2 size={14} />
          <span>انجام شد</span>
        </div>
      </div>

      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishSwipe}
        onPointerCancel={finishSwipe}
        className="glass-card p-3.5 space-y-2.5 relative z-10 touch-pan-y select-none"
        style={{
          borderRight: `4px solid ${borderColor}`,
          transform: `translate3d(${dragX}px, 0, 0)`,
          transition: swiping ? 'none' : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {children}
      </div>
    </div>
  );
}
