import {
  Bell, BellRing, Calendar, CheckCircle2, Clock, MessageSquare, Phone,
} from 'lucide-react';
import { type Patient, type Reminder } from '@/lib/supabase';
import { Badge, EmptyState } from '@/components/ui/Form';
import { toJalaliStr } from '@/lib/jalali';
import { type LiveSmartAlert } from '@/lib/smartReminderEngine';
import {
  CATEGORIES,
  CATEGORY_COLORS,
  IMPLANT_PIPELINE,
  LAB_PIPELINE,
  STATUS_CONFIG,
  SwipeableReminderCard,
  URGENCY_STYLES,
} from './ReminderSubComponents';

export function ReminderLiveRadarList({
  alerts,
  onAcknowledgeAlert,
  onSnoozeAlert,
  onAdvanceImplantStage,
  onAdvanceLabStage,
  onQuickClearCheck,
  onQuickPayInstallment,
  onOpenSmsComposer,
}: {
  alerts: LiveSmartAlert[];
  onAcknowledgeAlert: (alertId: string) => void;
  onSnoozeAlert: (alertId: string) => void;
  onAdvanceImplantStage: (implantId: string, nextStage: string) => void;
  onAdvanceLabStage: (labId: string, nextStatus: string) => void;
  onQuickClearCheck: (checkId: string) => void;
  onQuickPayInstallment: (instId: string) => void;
  onOpenSmsComposer: (sms: { patientName: string; phone: string | null; text: string }) => void;
}) {
  if (alerts.length === 0) {
    return (
      <EmptyState
        icon={<CheckCircle2 size={28} />}
        title="هیچ هشدار یا مورد معوقی در این بخش وجود ندارد"
        subtitle="تمامی امور این بخش در وضعیت سبز و استاندارد قرار دارند"
        color="#10B981"
      />
    );
  }

  return (
    <div className="space-y-2.5 stagger">
      {alerts.map((alert) => {
        const u = URGENCY_STYLES[alert.urgency];
        return (
          <SwipeableReminderCard
            key={alert.id}
            borderColor={u.border}
            onAcknowledge={() => onAcknowledgeAlert(alert.id)}
            onSnooze={() => onSnoozeAlert(alert.id)}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap mb-1">
                  <Badge color={u.color} bg={u.bg}>{u.label}</Badge>
                  <span className="text-[11px] font-bold text-gray-500">
                    موعد: {toJalaliStr(alert.dueDate)}
                  </span>
                </div>
                <h3 className="text-sm font-extrabold text-gray-800 leading-snug">
                  {alert.title}
                </h3>
                <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">
                  {alert.subtitle}
                </p>
              </div>
            </div>

            {alert.domain === 'implant' && alert.stageEntityId && (
              <div className="bg-cyan-50/70 border border-cyan-200/80 rounded-2xl p-2.5 space-y-1.5">
                <p className="text-[11px] font-extrabold text-cyan-900">
                  خط روند زنده ایمپلنت (برای تغییر مرحله کلیک کنید):
                </p>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {IMPLANT_PIPELINE.map((st, idx) => {
                    const currentIdx = IMPLANT_PIPELINE.findIndex((s) => s.value === alert.stageCurrent);
                    const isDone = idx < currentIdx;
                    const isCurrent = idx === currentIdx;
                    return (
                      <button
                        key={st.value}
                        onClick={() => onAdvanceImplantStage(alert.stageEntityId!, st.value)}
                        className={`min-h-[40px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all haptic ${
                          isCurrent
                            ? 'bg-cyan-600 text-white shadow-sm scale-105'
                            : isDone
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-white text-gray-500 border border-gray-200'
                        }`}
                      >
                        {isDone ? '✓ ' : ''}{st.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {alert.domain === 'lab' && alert.stageEntityId && (
              <div className="bg-pink-50/70 border border-pink-200/80 rounded-2xl p-2.5 space-y-1.5">
                <p className="text-[11px] font-extrabold text-pink-900">
                  خط روند زنده لابراتوار (برای تغییر مرحله کلیک کنید):
                </p>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {LAB_PIPELINE.map((st, idx) => {
                    const currentIdx = LAB_PIPELINE.findIndex((s) => s.value === alert.stageCurrent);
                    const isDone = idx < currentIdx;
                    const isCurrent = idx === currentIdx;
                    return (
                      <button
                        key={st.value}
                        onClick={() => onAdvanceLabStage(alert.stageEntityId!, st.value)}
                        className={`min-h-[40px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all haptic ${
                          isCurrent
                            ? 'bg-pink-600 text-white shadow-sm scale-105'
                            : isDone
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-white text-gray-500 border border-gray-200'
                        }`}
                      >
                        {isDone ? '✓ ' : ''}{st.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 pt-1 flex-wrap">
              {alert.domain === 'check' && alert.stageEntityId && (
                <button
                  onClick={() => onQuickClearCheck(alert.stageEntityId!)}
                  className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 transition-all active:scale-95"
                >
                  <CheckCircle2 size={14} /> ثبت پاس شدن چک
                </button>
              )}

              {alert.domain === 'installment' && alert.stageEntityId && (
                <button
                  onClick={() => onQuickPayInstallment(alert.stageEntityId!)}
                  className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 transition-all active:scale-95"
                >
                  <CheckCircle2 size={14} /> ثبت وصول این قسط
                </button>
              )}

              <button
                onClick={() =>
                  onOpenSmsComposer({
                    patientName: alert.patientName,
                    phone: alert.patientPhone,
                    text: alert.smsTemplate,
                  })
                }
                className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1 transition-all active:scale-95"
              >
                <MessageSquare size={14} />
                پیامک / واتساپ هوشمند
              </button>

              {alert.patientPhone && (
                <a
                  href={`tel:${alert.patientPhone}`}
                  className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold flex items-center gap-1 no-underline transition-all"
                >
                  <Phone size={13} />
                  تماس ({alert.patientPhone})
                </a>
              )}
            </div>
          </SwipeableReminderCard>
        );
      })}
    </div>
  );
}

export function ReminderStoredList({
  reminders,
  today,
  getPatient,
  onStatusChange,
  onSnoozeDays,
  onEdit,
  onDelete,
}: {
  reminders: Reminder[];
  today: string;
  getPatient: (id: string | null) => Patient | undefined;
  onStatusChange: (id: string, status: string) => void;
  onSnoozeDays: (r: Reminder, days: number) => void;
  onEdit: (r: Reminder) => void;
  onDelete: (id: string) => void;
}) {
  if (reminders.length === 0) {
    return <EmptyState icon={<BellRing size={28} />} title="یادآوری ثبت‌شده‌ای یافت نشد" color="#EF4444" />;
  }

  return (
    <div className="space-y-2 stagger">
      {reminders.map((r) => {
        const patient = getPatient(r.patient_id);
        const status = STATUS_CONFIG[r.status] ?? STATUS_CONFIG.pending;
        const catColor = CATEGORY_COLORS[r.category] ?? '#6B7280';
        const catLabel = CATEGORIES.find((c) => c.value === r.category)?.label ?? r.category;
        const isOverdue = r.reminder_date < today && r.status === 'pending';
        const isToday = r.reminder_date === today;

        return (
          <div
            key={r.id}
            className="glass-card p-3"
            style={{
              borderRight: isOverdue
                ? '4px solid #EF4444'
                : isToday
                ? '4px solid #F59E0B'
                : `4px solid ${catColor}`,
            }}
          >
            <div className="flex items-start gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: `${catColor}15`, color: catColor }}
              >
                <Bell size={18} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                  <p className="text-sm font-bold text-gray-800">{r.title}</p>
                  <Badge color={catColor} bg={`${catColor}18`}>{catLabel}</Badge>
                  {r.priority === 'urgent' && r.status === 'pending' && (
                    <Badge color="#EF4444" bg="#FEE2E2">فوری</Badge>
                  )}
                </div>
                {r.description && <p className="text-xs text-gray-600 mb-1 leading-relaxed">{r.description}</p>}
                <div className="flex items-center gap-3 text-xs text-gray-500 flex-wrap">
                  {patient && (
                    <span className="font-bold text-gray-700">
                      بیمار: {patient.first_name} {patient.last_name}
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <Calendar size={12} /> {toJalaliStr(r.reminder_date)}
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock size={12} /> {r.reminder_time.slice(0, 5)}
                  </span>
                </div>
              </div>
              <Badge color={status.color} bg={status.bg}>{status.label}</Badge>
            </div>

            <div className="flex items-center gap-1.5 mt-2.5 pt-2 border-t border-gray-100 flex-wrap">
              {r.status !== 'done' && (
                <>
                  <button
                    onClick={() => onStatusChange(r.id, 'done')}
                    className="flex-1 min-h-[var(--md-touch-min,48px)] flex items-center justify-center gap-1 py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold haptic"
                  >
                    <CheckCircle2 size={14} /> انجام شد
                  </button>
                  <button
                    onClick={() => onSnoozeDays(r, 1)}
                    className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-bold haptic"
                  >
                    +۱ روز
                  </button>
                  <button
                    onClick={() => onSnoozeDays(r, 3)}
                    className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-bold haptic"
                  >
                    +۳ روز
                  </button>
                  <button
                    onClick={() => onSnoozeDays(r, 7)}
                    className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-bold haptic"
                  >
                    +۱ هفته
                  </button>
                </>
              )}
              {patient?.phone && (
                <a
                  href={`tel:${patient.phone}`}
                  className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold flex items-center gap-1 no-underline"
                >
                  <Phone size={13} /> تماس
                </a>
              )}
              <button
                onClick={() => onEdit(r)}
                className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-xl bg-gray-100 text-gray-600 text-xs font-bold haptic"
              >
                ویرایش
              </button>
              <button
                onClick={() => onDelete(r.id)}
                className="min-h-[var(--md-touch-min,48px)] py-2 px-3 rounded-xl bg-gray-50 text-gray-400 text-xs font-bold haptic"
              >
                حذف
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
