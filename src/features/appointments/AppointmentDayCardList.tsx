import { AlertTriangle, BadgeCheck, CheckCircle2, Clock, MessageSquare, Play, XCircle } from 'lucide-react';
import type { Appointment, Patient } from '@/lib/supabase';
import { Badge } from '@/components/ui/Form';
import { ContextMenuTrigger } from '@/components/ui/ContextMenu';
import { jalaliToFa, toJalaliStr } from '@/lib/jalali';
import { APT_TYPES, APPOINTMENT_STATUS, findSmartConflicts, minutesToTime, timeToMinutes } from '@/lib/appointments';
import { canPerformAction, type EffectiveClinicRole } from '@/services/permissions/accessControl';
import { canTransitionAppointmentStatus } from '@/features/appointments/appointmentCommandService';
import { STATUS_ACTIONS } from '@/features/appointments/AppointmentSubViews';

export function AppointmentDayCardList({
  dayAppts,
  effectiveRole,
  getPatient,
  onOpenEdit,
  onStatusChange,
  onRequestDelete,
}: {
  dayAppts: Appointment[];
  effectiveRole: EffectiveClinicRole;
  getPatient: (id: string | null) => Patient | undefined;
  onOpenEdit: (apt: Appointment) => void;
  onStatusChange: (apt: Appointment, nextStatus: string) => void;
  onRequestDelete: (id: string) => void;
}) {
  return (
    <div className="space-y-2 stagger" data-testid="appointments_v1_list">
      {dayAppts.map((apt) => {
        const patient = getPatient(apt.patient_id);
        const status = APPOINTMENT_STATUS[apt.status] ?? APPOINTMENT_STATUS.scheduled;
        const typeLabel = APT_TYPES.find((t) => t.value === apt.type)?.label ?? apt.type;
        const startTime = apt.appointment_time.slice(0, 5);
        const endTime = minutesToTime(timeToMinutes(startTime) + apt.duration_min);
        const actions = STATUS_ACTIONS[apt.status] ?? [];
        const conflicts = findSmartConflicts(dayAppts, apt.appointment_date, startTime, apt.duration_min, apt.id, { room: apt.room });
        const hasConflict = conflicts.length > 0;

        return (
          <ContextMenuTrigger
            key={apt.id}
            title={patient ? `${patient.first_name} ${patient.last_name}` : 'نوبت بیمار'}
            testId={`appt_context_${apt.id}`}
            items={[
              { id: 'edit_apt', label: 'ویرایش زمان / یونیت', icon: <Clock size={15} />, onSelect: () => onOpenEdit(apt) },
              ...(canTransitionAppointmentStatus(apt.status, 'confirmed') ? [{ id: 'confirm_apt', label: 'تایید نوبت', icon: <BadgeCheck size={15} />, onSelect: () => onStatusChange(apt, 'confirmed') }] : []),
              ...(canTransitionAppointmentStatus(apt.status, 'arrived') ? [{ id: 'arrive_apt', label: 'ثبت حضور در مطب', icon: <Clock size={15} />, onSelect: () => onStatusChange(apt, 'arrived') }] : []),
              ...(canTransitionAppointmentStatus(apt.status, 'in_progress') ? [{ id: 'start_apt', label: 'شروع درمان', icon: <Play size={15} />, onSelect: () => onStatusChange(apt, 'in_progress') }] : []),
              ...(canTransitionAppointmentStatus(apt.status, 'completed') ? [{ id: 'complete_apt', label: 'ثبت تکمیل درمان', icon: <CheckCircle2 size={15} />, onSelect: () => onStatusChange(apt, 'completed') }] : []),
              ...(canPerformAction(effectiveRole, 'delete_critical_records') ? [{ id: 'delete_apt', label: 'حذف / لغو نوبت', destructive: true, icon: <XCircle size={15} />, onSelect: () => onRequestDelete(apt.id) }] : []),
            ]}
          >
            <div
              className="glass-card p-3"
              data-testid={`appointments_v1_record_${apt.id}`}
              data-record-id={apt.id}
              style={{ borderRight: `3px solid ${hasConflict ? '#EF4444' : status.color}` }}
            >
              <button onClick={() => onOpenEdit(apt)} className="w-full text-right">
                <div className="flex items-center gap-3">
                  <div className="flex flex-col items-center justify-center w-14 shrink-0">
                    <span className="text-base font-black text-amber-500">{startTime.replace(/\d/g, (d) => jalaliToFa(Number(d)))}</span>
                    <span className="text-[11px] text-gray-500">تا {endTime.replace(/\d/g, (d) => jalaliToFa(Number(d)))}</span>
                  </div>
                  <div className="w-px h-10 bg-gray-200" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-gray-800 truncate">{patient ? `${patient.first_name} ${patient.last_name}` : 'بیمار نامشخص'}</p>
                      {hasConflict && (
                        <span className="text-[11px] font-bold text-red-700 bg-red-100 px-2 py-0.5 rounded-md flex items-center gap-1">
                          <AlertTriangle size={11} /> {conflicts[0].reasonLabel}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                      <Badge color="#F59E0B" bg="#FEF3C7">{typeLabel}</Badge>
                      <Badge color={status.color} bg={status.bg}>{status.label}</Badge>
                      {apt.room && <span className="text-[11px] font-semibold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">{apt.room}</span>}
                    </div>
                  </div>
                </div>
              </button>
              <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-gray-100">
                {actions.filter((a) => canTransitionAppointmentStatus(apt.status, a.status)).map((a) => (
                  <button
                    key={a.status}
                    onClick={() => onStatusChange(apt, a.status)}
                    className={`flex-1 min-h-[var(--md-touch-min,48px)] flex items-center justify-center gap-1 py-2 px-2.5 rounded-lg text-xs font-bold haptic ${a.className}`}
                  >
                    {a.icon} {a.label}
                  </button>
                ))}
                {patient?.phone && (
                  <a
                    href={`sms:${patient.phone}?body=${encodeURIComponent(`سلام ${patient.first_name} عزیز، یادآوری نوبت دندانپزشکی در کلینیک مینادنتال: روز ${toJalaliStr(apt.appointment_date)} ساعت ${startTime}`)}`}
                    className="min-h-[var(--md-touch-min,48px)] flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs font-bold bg-sky-50 text-sky-600 hover:bg-sky-100 haptic"
                  >
                    <MessageSquare size={13} /> پیامک
                  </a>
                )}
                {canPerformAction(effectiveRole, 'delete_critical_records') && (
                  <button onClick={() => onRequestDelete(apt.id)} className="min-h-[var(--md-touch-min,48px)] px-3 py-2 rounded-lg bg-gray-50 text-gray-500 text-xs font-bold haptic">
                    حذف
                  </button>
                )}
              </div>
            </div>
          </ContextMenuTrigger>
        );
      })}
    </div>
  );
}
