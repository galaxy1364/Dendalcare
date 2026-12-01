/**
 * MinaDental GE-0036F.02 — Isolated Appointments UI V2 Pilot Presentation
 *
 * Consumes the exact same authorized `AppointmentsDayViewModel`, record IDs, legal
 * status transitions, conflict detection, RBAC delete gates, and DataStateContract
 * guards as V1. Switching V1 <-> V2 NEVER alters data, record IDs, or unrelated modules.
 */
import { AlertTriangle, CalendarDays, CheckCircle2, Clock, Layers, Plus, Sparkles, XCircle } from 'lucide-react';
import type { Appointment } from '@/lib/supabase';
import type { EffectiveClinicRole } from '@/services/permissions/accessControl';
import { canPerformAction } from '@/services/permissions/accessControl';
import { APT_TYPES, APPOINTMENT_STATUS, minutesToTime, timeToMinutes } from '@/lib/appointments';
import { jalaliToFa } from '@/lib/jalali';
import { UNAVAILABLE_METRIC_SYMBOL } from '@/lib/dataStateContract';
import { EmptyState, Badge } from '@/components/ui/Form';
import { canTransitionAppointmentStatus } from '@/features/appointments/appointmentCommandService';
import { STATUS_ACTIONS } from '@/features/appointments/AppointmentSubViews';
import type { AppointmentsDayViewModel } from '@/features/appointments/appointmentsApplicationPort';

export function AppointmentsV2PilotView({
  viewModel,
  effectiveRole,
  currentDate,
  onSelectDate,
  onSwitchToV1,
  onOpenNew,
  onOpenEdit,
  onStatusChange,
  onRequestDelete,
}: {
  viewModel: AppointmentsDayViewModel;
  effectiveRole: EffectiveClinicRole;
  currentDate: string;
  onSelectDate: (date: string) => void;
  onSwitchToV1: () => void;
  onOpenNew: (preselectedPatientId?: string) => void;
  onOpenEdit: (apt: Appointment) => void;
  onStatusChange: (apt: Appointment, nextStatus: string) => void;
  onRequestDelete: (id: string) => void;
}) {
  const {
    metricsAccessible,
    trueEmpty,
    nonAccessibleCopy,
    weekDays,
    dayAppointments,
    weekStats,
    dayFreeSlots,
    conflictCountByAppointmentId,
    patientProjectionById,
  } = viewModel;

  return (
    <section
      data-testid="appointments_v2_pilot_surface"
      data-contract-version={viewModel.contractVersion}
      className="space-y-3 animate-fade-in"
    >
      {/* Isolated V2 Pilot Banner — Always Reversible Back to V1 */}
      <div className="glass-card p-3 border border-teal-500/30 bg-teal-50/70 dark:bg-teal-950/30 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[#087C76] text-white flex items-center justify-center shrink-0">
            <Sparkles size={15} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-black text-slate-900 dark:text-slate-100">
              پیش‌نمایش ایزوله نوبت‌دهی (نسخه V2 پایلوت)
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              داده، شناسه‌ها، مجوز نقش و کنترل تداخل دقیقاً یکسان با V1 است.
            </p>
          </div>
        </div>
        <button
          type="button"
          data-testid="appointments_v2_switch_to_v1"
          onClick={onSwitchToV1}
          className="min-h-[48px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-extrabold text-slate-800 dark:text-slate-100 hover:bg-slate-50"
        >
          بازگشت فوری به نسخه V1
        </button>
      </div>

      {/* Compact V2 Week Strip + KPI Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
        <div className="lg:col-span-2 glass-card p-2.5">
          <div className="grid grid-cols-7 gap-1">
            {weekDays.map((w) => {
              const selected = w.date === currentDate;
              return (
                <button
                  key={w.date}
                  type="button"
                  data-testid={`appointments_v2_day_${w.date}`}
                  onClick={() => onSelectDate(w.date)}
                  className={`min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-center transition-all ${
                    selected
                      ? 'bg-[#087C76] text-white shadow-sm font-black'
                      : w.isToday
                        ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 border border-amber-300/60'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <span className="text-[11px] opacity-80">{w.dayName.slice(0, 3)}</span>
                  <span className="text-sm font-black">{jalaliToFa(w.day)}</span>
                  <span className="text-[11px] font-bold">
                    {metricsAccessible ? jalaliToFa(w.count) : UNAVAILABLE_METRIC_SYMBOL}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="glass-card p-3 grid grid-cols-3 gap-2 items-center text-center">
          <div>
            <p className="text-base font-black text-amber-600" data-testid="appointments_v2_kpi_today">
              {metricsAccessible ? jalaliToFa(weekStats.today) : UNAVAILABLE_METRIC_SYMBOL}
            </p>
            <p className="text-[11px] text-slate-500">امروز</p>
          </div>
          <div>
            <p className="text-base font-black text-emerald-600" data-testid="appointments_v2_kpi_completed">
              {metricsAccessible ? jalaliToFa(weekStats.completed) : UNAVAILABLE_METRIC_SYMBOL}
            </p>
            <p className="text-[11px] text-slate-500">تکمیل هفته</p>
          </div>
          <div>
            <p className="text-base font-black text-sky-600" data-testid="appointments_v2_kpi_pending">
              {metricsAccessible ? jalaliToFa(weekStats.pending) : UNAVAILABLE_METRIC_SYMBOL}
            </p>
            <p className="text-[11px] text-slate-500">در انتظار</p>
          </div>
        </div>
      </div>

      {/* Authorized Data State Guard + V2 Timeline List */}
      {trueEmpty ? (
        <EmptyState
          icon={<CalendarDays size={28} />}
          title="نوبتی برای این روز ثبت نشده"
          subtitle="در نسخه V2 پایلوت می‌توانید از اسلات‌های آزاد یا دکمه «نوبت جدید» استفاده کنید."
          color="#087C76"
        />
      ) : dayAppointments.length === 0 && nonAccessibleCopy ? (
        <div
          data-testid={`appointments_v2_${nonAccessibleCopy.testId}`}
          className="glass-card p-5 text-center space-y-1.5"
        >
          <p className="text-sm font-black text-slate-800 dark:text-slate-100">{nonAccessibleCopy.titleFa}</p>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{nonAccessibleCopy.subtitleFa}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="lg:col-span-2 space-y-2" data-testid="appointments_v2_list">
            {dayAppointments.map((apt) => {
              const patient = apt.patient_id ? patientProjectionById[apt.patient_id] : undefined;
              const status = APPOINTMENT_STATUS[apt.status] ?? APPOINTMENT_STATUS.scheduled;
              const typeLabel = APT_TYPES.find((t) => t.value === apt.type)?.label ?? apt.type;
              const startTime = apt.appointment_time.slice(0, 5);
              const endTime = minutesToTime(timeToMinutes(startTime) + apt.duration_min);
              const conflictCount = conflictCountByAppointmentId[apt.id] || 0;
              const legalActions = (STATUS_ACTIONS[apt.status] ?? []).filter((a) =>
                canTransitionAppointmentStatus(apt.status, a.status)
              );

              return (
                <article
                  key={apt.id}
                  data-testid={`appointments_v2_record_${apt.id}`}
                  data-record-id={apt.id}
                  className="glass-card p-3.5 space-y-2.5 border-r-4"
                  style={{ borderRightColor: conflictCount > 0 ? '#EF4444' : status.color }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenEdit(apt)}
                      className="flex-1 text-right min-h-[48px] flex items-center gap-3"
                    >
                      <div className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-center shrink-0">
                        <div className="text-sm font-black text-[#087C76]">
                          {startTime.replace(/\d/g, (d) => jalaliToFa(Number(d)))}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          تا {endTime.replace(/\d/g, (d) => jalaliToFa(Number(d)))}
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">
                          {patient ? `${patient.first_name} ${patient.last_name}` : 'بیمار نامشخص'}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <Badge color="#087C76" bg="#CCFBF1">{typeLabel}</Badge>
                          <Badge color={status.color} bg={status.bg}>{status.label}</Badge>
                          {apt.room && (
                            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                              {apt.room}
                            </span>
                          )}
                          {conflictCount > 0 && (
                            <span className="text-[11px] font-bold text-red-700 bg-red-100 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                              <AlertTriangle size={11} aria-hidden="true" /> تداخل زمانی
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    {canPerformAction(effectiveRole, 'delete_critical_records') && (
                      <button
                        type="button"
                        aria-label="حذف یا لغو نوبت"
                        onClick={() => onRequestDelete(apt.id)}
                        className="min-w-[48px] min-h-[48px] rounded-xl text-rose-600 hover:bg-rose-50 flex items-center justify-center shrink-0"
                      >
                        <XCircle size={18} aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {legalActions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {legalActions.map((a) => (
                        <button
                          key={a.status}
                          type="button"
                          onClick={() => onStatusChange(apt, a.status)}
                          className="min-h-[48px] px-3 rounded-xl text-xs font-extrabold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 hover:border-[#087C76]"
                        >
                          <CheckCircle2 size={13} aria-hidden="true" />
                          {a.label}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          <aside className="glass-card p-3.5 space-y-2.5 h-fit">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Layers size={15} className="text-[#087C76]" aria-hidden="true" />
                <h2 className="text-xs font-black text-slate-900 dark:text-slate-100">اسلات‌های آزاد هوشمند</h2>
              </div>
              <button
                type="button"
                data-testid="appointments_v2_new_btn"
                onClick={() => onOpenNew('')}
                className="min-h-[48px] px-3 rounded-xl bg-[#087C76] text-white text-xs font-extrabold inline-flex items-center gap-1"
              >
                <Plus size={14} aria-hidden="true" /> نوبت جدید
              </button>
            </div>
            {dayFreeSlots.length === 0 ? (
              <p className="text-xs text-slate-500">اسلات آزادی برای این روز پیشنهاد نشد.</p>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                {dayFreeSlots.slice(0, 6).map((slot) => (
                  <button
                    key={`${slot.time}-${slot.endTime}`}
                    type="button"
                    onClick={() => onOpenNew('')}
                    className="min-h-[48px] px-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200 text-xs font-bold inline-flex items-center justify-center gap-1"
                  >
                    <Clock size={12} aria-hidden="true" />
                    {slot.time.replace(/\d/g, (d: string) => jalaliToFa(Number(d)))}
                  </button>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
