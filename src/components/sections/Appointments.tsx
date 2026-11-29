import { useState, useMemo, useEffect } from 'react';
import { AlertTriangle, BadgeCheck, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock, Layers, MessageSquare, PhoneIncoming, Play, Plus, Search, Sparkles, X, XCircle } from 'lucide-react';
import { useRealtimeTable } from '@/lib/useRealtimeTable';
import { supabase, type Appointment, type Patient } from '@/lib/supabase';
import { Sheet, ConfirmDialog } from '@/components/ui/Sheet';
import { Input, Badge, EmptyState } from '@/components/ui/Form';
import { AppointmentForm, type AppointmentPayload } from '@/components/sections/AppointmentForm';
import { dateStrToJalali, faDayNames, jalaliToFa, toJalaliStr, todayGregorian, shiftGregorianDate } from '@/lib/jalali';
import { APT_TYPES, APPOINTMENT_STATUS, minutesToTime, timeToMinutes, suggestFreeTimeSlots, findSmartConflicts } from '@/lib/appointments';
import { subscribeGlobalFocus } from '@/lib/globalFocus';
import { getMutationOutcome } from '@/lib/supabaseGuardian';
import { HapticEngine } from '@/lib/hapticsAudio';
import { ContextMenuTrigger } from '@/components/ui/ContextMenu';
import { useClinicShell } from '@/app/AppProviders';
import { canPerformAction } from '@/services/permissions/accessControl';
import { AdaptiveSplitView } from '@/design-system/primitives/AdaptiveLayout';
import { canTransitionAppointmentStatus, deleteAppointmentCommand, saveAppointmentCommand, transitionAppointmentStatusCommand } from '@/features/appointments/appointmentCommandService';
import { AppointmentCallerIdPanel, AppointmentFreeSlotsPanel, AppointmentUnitsTimelinePanel, QuickNewPatientSheet, STATUS_ACTIONS, type ApptTabMode } from '@/features/appointments/AppointmentSubViews';

export function Appointments() {
  const { effectiveRole } = useClinicShell();
  const { data: appointments, refresh } = useRealtimeTable<Appointment>('appointments');
  const { data: patients, refresh: refreshPatients } = useRealtimeTable<Patient>('patients');

  const [tabMode, setTabMode] = useState<ApptTabMode>('daily');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentDate, setCurrentDate] = useState(todayGregorian());
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [preselectedPatientId, setPreselectedPatientId] = useState<string>('');
  const [formKey, setFormKey] = useState(0);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [incomingPhone, setIncomingPhone] = useState('');
  const [quickNewPatientOpen, setQuickNewPatientOpen] = useState(false);
  const [quickFirstName, setQuickFirstName] = useState('');
  const [quickLastName, setQuickLastName] = useState('');
  const [quickFileNo, setQuickFileNo] = useState('');
  const [savingQuickPatient, setSavingQuickPatient] = useState(false);
  const today = todayGregorian();

  useEffect(() => {
    return subscribeGlobalFocus('appointments', (payload) => {
      if (payload.date) setCurrentDate(payload.date);
      if (payload.subTab) setTabMode(payload.subTab as ApptTabMode);
      if (payload.query) { setSearchQuery(payload.query); setSearchOpen(true); }
    });
  }, []);

  const weekDays = useMemo(() => {
    const jsDay = new Date(currentDate + 'T00:00:00').getDay();
    const iranDayOfWeek = (jsDay + 1) % 7;
    const start = shiftGregorianDate(currentDate, -iranDayOfWeek);
    return Array.from({ length: 7 }, (_, i) => {
      const ds = shiftGregorianDate(start, i);
      const weekday = new Date(ds + 'T00:00:00').getDay();
      return {
        date: ds,
        day: dateStrToJalali(ds).jd,
        dayName: faDayNames[weekday],
        isToday: ds === today,
        count: appointments.filter((a) => a.appointment_date === ds && a.status !== 'cancelled').length,
      };
    });
  }, [currentDate, appointments, today]);

  const dayAppts = useMemo(() => {
    let list = appointments.filter((a) => a.appointment_date === currentDate).sort((a, b) => a.appointment_time.localeCompare(b.appointment_time));
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((a) => {
        const p = patients.find((pt) => pt.id === a.patient_id);
        const pName = p ? `${p.first_name} ${p.last_name}`.toLowerCase() : '';
        return pName.includes(q) || (p?.phone && p.phone.includes(q)) || (a.room && a.room.toLowerCase().includes(q)) || a.type.toLowerCase().includes(q);
      });
    }
    return list;
  }, [appointments, currentDate, searchQuery, patients]);

  const weekStats = useMemo(() => {
    const weekDates = weekDays.map((w) => w.date);
    const weekAppts = appointments.filter((a) => weekDates.includes(a.appointment_date));
    return {
      total: weekAppts.length,
      today: appointments.filter((a) => a.appointment_date === today).length,
      completed: weekAppts.filter((a) => a.status === 'completed').length,
      pending: weekAppts.filter((a) => a.status === 'scheduled' || a.status === 'confirmed').length,
    };
  }, [appointments, weekDays, today]);

  const dayFreeSlots = useMemo(() => suggestFreeTimeSlots(appointments, currentDate, 30, null, { bufferMin: 10 }), [appointments, currentDate]);

  const matchedCallerPatient = useMemo(() => {
    const clean = incomingPhone.replace(/\D/g, '');
    if (clean.length < 4) return null;
    return patients.find((p) => {
      const pPhone = (p.phone || '').replace(/\D/g, '');
      return pPhone && (pPhone.includes(clean) || clean.includes(pPhone));
    }) ?? null;
  }, [incomingPhone, patients]);

  const getPatient = (id: string | null) => patients.find((p) => p.id === id);
  const navigateDay = (delta: number) => setCurrentDate(shiftGregorianDate(currentDate, delta));
  const navigateWeek = (delta: number) => setCurrentDate(shiftGregorianDate(currentDate, delta * 7));

  const openNew = (patientId = '') => { setEditing(null); setPreselectedPatientId(patientId); setFormKey((k) => k + 1); setSheetOpen(true); };
  const openEdit = (apt: Appointment) => { setEditing(apt); setPreselectedPatientId(apt.patient_id ?? ''); setFormKey((k) => k + 1); setSheetOpen(true); };
  const closeSheet = () => { setSheetOpen(false); setEditing(null); setPreselectedPatientId(''); };

  const handleSave = async (payload: AppointmentPayload): Promise<boolean> => {
    const cmd = await saveAppointmentCommand({ actorRole: effectiveRole, existingAppointments: appointments, draft: { ...payload, id: editing?.id ?? null } });
    if (!cmd.ok) {
      HapticEngine.error();
      setActionError(cmd.errorMessage || 'ثبت نوبت انجام نشد. لطفاً دوباره تلاش کنید.');
      return false;
    }
    if (cmd.outcome === 'confirmed') { HapticEngine.success(); setActionError(null); }
    else { HapticEngine.warning(); setActionError('نوبت در صف آفلاین ذخیره شد و پس از اتصال در سرور تایید می‌شود.'); }
    closeSheet();
    setCurrentDate(payload.appointment_date);
    refresh();
    return true;
  };

  const handleQuickCreatePatientAndBook = async () => {
    if (!quickFirstName.trim()) return;
    setSavingQuickPatient(true);
    const notesWithFileNo = quickFileNo.trim() ? `[شماره پرونده: ${quickFileNo.trim()}]` : null;
    const res = await supabase.from('patients').insert({
      first_name: quickFirstName.trim(),
      last_name: quickLastName.trim() || '—',
      phone: incomingPhone.trim() || null,
      gender: 'unknown',
      status: 'active',
      notes: notesWithFileNo,
    }).select('id,first_name,last_name,phone,insurance_number,status,notes').single();
    setSavingQuickPatient(false);
    const outcome = getMutationOutcome(res);
    const created = res.data;
    if (outcome === 'error' || !created) { HapticEngine.error(); return; }
    if (outcome === 'confirmed') HapticEngine.success(); else HapticEngine.warning();
    setQuickNewPatientOpen(false); setQuickFirstName(''); setQuickLastName(''); setQuickFileNo('');
    await refreshPatients();
    openNew(created.id);
  };

  const handleStatusChange = async (apt: Appointment, nextStatus: string) => {
    const cmd = await transitionAppointmentStatusCommand({ actorRole: effectiveRole, appointmentId: apt.id, currentStatus: apt.status, nextStatus });
    if (!cmd.ok) {
      HapticEngine.error();
      setActionError(cmd.errorMessage || 'تغییر وضعیت نوبت انجام نشد. لطفاً دوباره تلاش کنید.');
      return;
    }
    if (cmd.outcome === 'confirmed') { HapticEngine.success(); setActionError(null); }
    else { HapticEngine.warning(); setActionError('تغییر وضعیت در صف آفلاین ذخیره شد.'); }
    refresh();
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const cmd = await deleteAppointmentCommand({ actorRole: effectiveRole, appointmentId: deleteId });
    setDeleteId(null);
    if (!cmd.ok) {
      HapticEngine.error();
      setActionError(cmd.errorMessage || 'حذف نوبت انجام نشد. لطفاً دوباره تلاش کنید.');
      return;
    }
    if (cmd.outcome === 'confirmed') { HapticEngine.success(); setActionError(null); }
    else HapticEngine.warning();
    refresh();
  };

  const isToday = currentDate === today;
  const currentDayName = faDayNames[new Date(currentDate + 'T00:00:00').getDay()];

  return (
    <div className="space-y-2.5 pb-2 animate-fade-in-up">
      <div className="glass-card p-2.5">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              setSearchOpen(!searchOpen);
              if (searchOpen) setSearchQuery('');
            }}
            data-testid="appointments_search_toggle"
            className={`min-w-[var(--md-touch-min,48px)] min-h-[var(--md-touch-min,48px)] w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-all haptic ${
              searchOpen ? 'bg-amber-600 text-white shadow-md' : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
            }`}
            title="جستجو در نوبت‌ها"
            aria-label="جستجو در نوبت‌ها"
          >
            {searchOpen ? <X size={18} /> : <Search size={18} />}
          </button>

          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 flex-1 no-scrollbar">
            {[
              { id: 'daily' as const, label: 'نوبت‌های روز', icon: <CalendarDays size={13} />, badge: dayAppts.length },
              { id: 'units' as const, label: 'یونیت‌ها', icon: <Layers size={13} /> },
              { id: 'caller_id' as const, label: 'کالرآیدی', icon: <PhoneIncoming size={13} /> },
              { id: 'free_slots' as const, label: 'زمان‌های خالی', icon: <Sparkles size={13} />, badge: dayFreeSlots.length },
            ].map((chip) => {
              const active = tabMode === chip.id;
              return (
                <button
                  key={chip.id}
                  onClick={() => setTabMode(chip.id)}
                  className={`min-h-[var(--md-touch-min,48px)] flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-extrabold whitespace-nowrap transition-all shrink-0 haptic ${
                    active
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-md scale-[1.02]'
                      : 'bg-gray-100/90 text-gray-600 hover:bg-gray-200/70'
                  }`}
                >
                  {chip.icon}
                  <span>{chip.label}</span>
                  {chip.badge !== undefined && chip.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                        active ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {jalaliToFa(chip.badge)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            onClick={() => openNew('')}
            aria-label="نوبت جدید"
            data-testid="new_appointment_fullscreen_btn"
            className="min-h-[var(--md-touch-min,48px)] px-3.5 h-12 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-extrabold flex items-center gap-1 shrink-0 shadow-md haptic"
          >
            <Plus size={16} />
            <span>نوبت</span>
          </button>
        </div>

        {searchOpen && (
          <div className="mt-2.5 pt-2.5 border-t border-gray-100 animate-slide-down">
            <div className="relative">
              <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-amber-600" />
              <Input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجوی نام بیمار، شماره تماس، یونیت یا نوع درمان..."
                className="pr-9 text-xs"
              />
            </div>
          </div>
        )}

        <div className="flex items-center gap-1 mt-3 mb-1">
          <button
            onClick={() => navigateWeek(-1)}
            aria-label="هفته قبل"
            className="min-w-[var(--md-touch-min,48px)] min-h-[var(--md-touch-min,48px)] w-12 h-12 rounded-xl bg-gray-100 flex items-center justify-center haptic shrink-0"
          >
            <ChevronRight size={18} className="text-gray-600" />
          </button>
          <div className="flex-1 flex gap-1 justify-between">
            {weekDays.map((w) => (
              <button
                key={w.date}
                onClick={() => setCurrentDate(w.date)}
                className={`flex-1 min-h-[var(--md-touch-min,48px)] rounded-xl py-1.5 px-1 text-center transition-all haptic ${
                  w.date === currentDate
                    ? 'bg-amber-500 text-white shadow-md'
                    : w.isToday
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-gray-50 text-gray-500'
                }`}
              >
                <p className="text-[11px] font-semibold opacity-80 leading-none mb-0.5">{w.dayName.slice(0, 2)}</p>
                <p className="text-sm font-black leading-none">{jalaliToFa(w.day)}</p>
                {w.count > 0 && (
                  <span
                    className={`inline-block mt-0.5 text-[11px] font-bold px-1 rounded-full ${
                      w.date === currentDate ? 'bg-white/25' : 'bg-amber-200 text-amber-700'
                    }`}
                  >
                    {jalaliToFa(w.count)}
                  </span>
                )}
              </button>
            ))}
          </div>
          <button
            onClick={() => navigateWeek(1)}
            aria-label="هفته بعد"
            className="min-w-[var(--md-touch-min,48px)] min-h-[var(--md-touch-min,48px)] w-12 h-12 rounded-xl bg-gray-100 flex items-center justify-center haptic shrink-0"
          >
            <ChevronLeft size={18} className="text-gray-600" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 mt-2">
          <button onClick={() => navigateDay(-1)} aria-label="روز قبل" className="min-w-[var(--md-touch-min,48px)] min-h-[var(--md-touch-min,48px)] w-12 h-12 rounded-xl bg-gray-100 flex items-center justify-center haptic">
            <ChevronRight size={18} className="text-gray-600" />
          </button>
          <div className="flex-1 text-center">
            <p className="text-sm font-bold text-gray-700">{currentDayName} • {toJalaliStr(currentDate)}</p>
            <div className="flex items-center justify-center gap-1.5 mt-1 flex-wrap">
              {[
                { label: 'امروز', target: today, active: isToday },
                { label: 'فردا', target: shiftGregorianDate(today, 1), active: currentDate === shiftGregorianDate(today, 1) },
                { label: 'پس‌فردا', target: shiftGregorianDate(today, 2), active: currentDate === shiftGregorianDate(today, 2) },
              ].map((dBtn) => (
                <button
                  key={dBtn.label}
                  onClick={() => setCurrentDate(dBtn.target)}
                  className={`min-h-[36px] text-xs px-3 py-1 rounded-full transition-all ${dBtn.active ? 'bg-amber-500 text-white font-bold shadow-sm' : 'bg-gray-100 text-gray-600'}`}
                >
                  {dBtn.label}
                </button>
              ))}
            </div>
          </div>
          <button onClick={() => navigateDay(1)} aria-label="روز بعد" className="min-w-[var(--md-touch-min,48px)] min-h-[var(--md-touch-min,48px)] w-12 h-12 rounded-xl bg-gray-100 flex items-center justify-center haptic">
            <ChevronLeft size={18} className="text-gray-600" />
          </button>
        </div>
      </div>

      {tabMode === 'caller_id' && (
        <AppointmentCallerIdPanel
          incomingPhone={incomingPhone}
          onChangeIncomingPhone={setIncomingPhone}
          patients={patients}
          matchedCallerPatient={matchedCallerPatient}
          onBookExisting={(patientId) => openNew(patientId)}
          onOpenQuickNewPatient={() => setQuickNewPatientOpen(true)}
        />
      )}
      {tabMode === 'free_slots' && (
        <AppointmentFreeSlotsPanel currentDate={currentDate} dayFreeSlots={dayFreeSlots} onSelectSlot={() => openNew('')} />
      )}
      {tabMode === 'units' && (
        <AppointmentUnitsTimelinePanel dayAppts={dayAppts} getPatient={getPatient} onOpenEdit={openEdit} />
      )}

      <div className="grid grid-cols-3 gap-2">
        <div className="glass-card p-2 text-center">
          <p className="text-base font-black text-amber-500">{jalaliToFa(weekStats.today)}</p>
          <p className="text-[11px] text-gray-500">نوبت‌های امروز</p>
        </div>
        <div className="glass-card p-2 text-center">
          <p className="text-base font-black text-green-500">{jalaliToFa(weekStats.completed)}</p>
          <p className="text-[11px] text-gray-500">تکمیل‌شده این هفته</p>
        </div>
        <div className="glass-card p-2 text-center">
          <p className="text-base font-black text-blue-500">{jalaliToFa(weekStats.pending)}</p>
          <p className="text-[11px] text-gray-500">در انتظار این هفته</p>
        </div>
      </div>

      {actionError && <p className="text-xs text-red-500 bg-red-50 rounded-xl p-2.5">{actionError}</p>}

      {dayAppts.length === 0 ? (
        <EmptyState icon={<CalendarDays size={28} />} title="نوبتی برای این روز ثبت نشده" subtitle="برای ثبت نوبت جدید بدون تداخل روی «+ نوبت جدید» بزنید" color="#F59E0B" />
      ) : (
        <AdaptiveSplitView
          testId="appointments_adaptive_split_view"
          hasDetail={dayFreeSlots.length > 0}
          detail={<AppointmentFreeSlotsPanel currentDate={currentDate} dayFreeSlots={dayFreeSlots.slice(0, 6)} onSelectSlot={() => openNew('')} />}
          primary={
            <div className="space-y-2 stagger">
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
                      { id: 'edit_apt', label: 'ویرایش زمان / یونیت', icon: <Clock size={15} />, onSelect: () => openEdit(apt) },
                      ...(canTransitionAppointmentStatus(apt.status, 'confirmed') ? [{ id: 'confirm_apt', label: 'تایید نوبت', icon: <BadgeCheck size={15} />, onSelect: () => handleStatusChange(apt, 'confirmed') }] : []),
                      ...(canTransitionAppointmentStatus(apt.status, 'arrived') ? [{ id: 'arrive_apt', label: 'ثبت حضور در مطب', icon: <Clock size={15} />, onSelect: () => handleStatusChange(apt, 'arrived') }] : []),
                      ...(canTransitionAppointmentStatus(apt.status, 'in_progress') ? [{ id: 'start_apt', label: 'شروع درمان', icon: <Play size={15} />, onSelect: () => handleStatusChange(apt, 'in_progress') }] : []),
                      ...(canTransitionAppointmentStatus(apt.status, 'completed') ? [{ id: 'complete_apt', label: 'ثبت تکمیل درمان', icon: <CheckCircle2 size={15} />, onSelect: () => handleStatusChange(apt, 'completed') }] : []),
                      ...(canPerformAction(effectiveRole, 'delete_critical_records') ? [{ id: 'delete_apt', label: 'حذف / لغو نوبت', destructive: true, icon: <XCircle size={15} />, onSelect: () => setDeleteId(apt.id) }] : []),
                    ]}
                  >
                    <div className="glass-card p-3" style={{ borderRight: `3px solid ${hasConflict ? '#EF4444' : status.color}` }}>
                      <button onClick={() => openEdit(apt)} className="w-full text-right">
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
                            onClick={() => handleStatusChange(apt, a.status)}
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
                          <button onClick={() => setDeleteId(apt.id)} className="min-h-[var(--md-touch-min,48px)] px-3 py-2 rounded-lg bg-gray-50 text-gray-500 text-xs font-bold haptic">
                            حذف
                          </button>
                        )}
                      </div>
                    </div>
                  </ContextMenuTrigger>
                );
              })}
            </div>
          }
        />
      )}

      <Sheet
        open={sheetOpen}
        onClose={closeSheet}
        title={editing ? 'ویرایش هوشمند نوبت' : 'ثبت نوبت جدید (ضدتداخل هوشمند)'}
        subtitle="بررسی خودکار تداخل یونیت، پزشک و زمان استریل"
        icon={<CalendarDays size={20} />}
        color="#F59E0B"
      >
        <AppointmentForm key={formKey} appointment={editing} appointments={appointments} patients={patients} defaultDate={currentDate} preselectedPatientId={preselectedPatientId} onSave={handleSave} />
      </Sheet>

      <QuickNewPatientSheet
        open={quickNewPatientOpen}
        onClose={() => setQuickNewPatientOpen(false)}
        incomingPhone={incomingPhone}
        onChangeIncomingPhone={setIncomingPhone}
        quickFirstName={quickFirstName}
        onChangeQuickFirstName={setQuickFirstName}
        quickLastName={quickLastName}
        onChangeQuickLastName={setQuickLastName}
        quickFileNo={quickFileNo}
        onChangeQuickFileNo={setQuickFileNo}
        savingQuickPatient={savingQuickPatient}
        onSubmit={handleQuickCreatePatientAndBook}
      />

      <ConfirmDialog open={!!deleteId} onClose={() => setDeleteId(null)} onConfirm={handleDelete} title="حذف نوبت" message="آیا از حذف این نوبت اطمینان دارید؟" confirmLabel="حذف" />
    </div>
  );
}
