import { useState, useMemo, useEffect } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Layers, PhoneIncoming, Plus, Search, Sparkles, X } from 'lucide-react';
import { useRealtimeTable } from '@/lib/useRealtimeTable';
import { supabase, type Appointment, type Patient } from '@/lib/supabase';
import { Sheet, ConfirmDialog } from '@/components/ui/Sheet';
import { Input, EmptyState } from '@/components/ui/Form';
import { AppointmentForm, type AppointmentPayload } from '@/components/sections/AppointmentForm';
import { dateStrToJalali, faDayNames, jalaliToFa, toJalaliStr, todayGregorian, shiftGregorianDate } from '@/lib/jalali';
import { suggestFreeTimeSlots } from '@/lib/appointments';
import { subscribeGlobalFocus } from '@/lib/globalFocus';
import { getMutationOutcome } from '@/lib/supabaseGuardian';
import { HapticEngine } from '@/lib/hapticsAudio';
import { useClinicShell } from '@/app/AppProviders';
import { AdaptiveSplitView } from '@/design-system/primitives/AdaptiveLayout';
import { SectionStatusBanner } from '@/components/shared/SectionStatusBanner';
import {
  combineTableStatuses,
  getNonAccessibleStateCopyFa,
  isDataAccessibleForMetrics,
  shouldRenderTrueEmptyState,
  UNAVAILABLE_METRIC_SYMBOL,
} from '@/lib/dataStateContract';
import {
  matchesNormalizedPhoneSearch,
  normalizeIranianPhone,
  resolvePatientPhoneCandidates,
} from '@/features/patients/patientIdentityContract';
import { deleteAppointmentCommand, saveAppointmentCommand, transitionAppointmentStatusCommand } from '@/features/appointments/appointmentCommandService';
import { AppointmentCallerIdPanel, AppointmentFreeSlotsPanel, AppointmentUnitsTimelinePanel, QuickNewPatientSheet, type ApptTabMode } from '@/features/appointments/AppointmentSubViews';
import { AppointmentDayCardList } from '@/features/appointments/AppointmentDayCardList';

export function Appointments() {
  const { effectiveRole } = useClinicShell();
  const {
    data: appointments,
    status: appointmentsStatus,
    isStale: appointmentsStale,
    error: appointmentsError,
    refresh,
  } = useRealtimeTable<Appointment>('appointments');
  const {
    data: patients,
    status: patientsStatus,
    isStale: patientsStale,
    error: patientsError,
    refresh: refreshPatients,
  } = useRealtimeTable<Patient>('patients');

  const sectionStatus = combineTableStatuses([appointmentsStatus, patientsStatus]);
  const sectionStale = appointmentsStale || patientsStale;
  const sectionError = appointmentsError || patientsError;
  const metricsAccessible = isDataAccessibleForMetrics(appointmentsStatus, appointmentsStale);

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
        return (
          pName.includes(q) ||
          matchesNormalizedPhoneSearch(p?.phone, searchQuery) ||
          (a.room && a.room.toLowerCase().includes(q)) ||
          a.type.toLowerCase().includes(q)
        );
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

  const callerLookupResult = useMemo(
    () => resolvePatientPhoneCandidates(incomingPhone, patients),
    [incomingPhone, patients]
  );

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
    const normalizedPhone = normalizeIranianPhone(incomingPhone);
    const res = await supabase.from('patients').insert({
      first_name: quickFirstName.trim(),
      last_name: quickLastName.trim() || '—',
      phone: normalizedPhone || incomingPhone.trim() || null,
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

  const nonAccessibleApptCopy = !metricsAccessible
    ? getNonAccessibleStateCopyFa(appointmentsStatus, 'نوبت‌های کلینیک', appointmentsStale)
    : null;

  return (
    <div className="space-y-2.5 pb-2 animate-fade-in-up">
      <SectionStatusBanner
        status={sectionStatus}
        isStale={sectionStale}
        errorMessage={sectionError}
        onRetry={() => {
          refresh();
          refreshPatients();
        }}
      />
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
              { id: 'daily' as const, label: 'نوبت‌های روز', icon: <CalendarDays size={13} />, badge: metricsAccessible ? dayAppts.length : undefined },
              { id: 'units' as const, label: 'یونیت‌ها', icon: <Layers size={13} /> },
              { id: 'caller_id' as const, label: 'کالرآیدی', icon: <PhoneIncoming size={13} /> },
              { id: 'free_slots' as const, label: 'زمان‌های خالی', icon: <Sparkles size={13} />, badge: metricsAccessible ? dayFreeSlots.length : undefined },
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
          lookupResult={callerLookupResult}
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

      <div className="grid grid-cols-3 gap-2" data-testid="appointments_kpi_strip">
        <div className="glass-card p-2 text-center">
          <p className="text-base font-black text-amber-500" data-testid="appointments_kpi_today">
            {metricsAccessible ? jalaliToFa(weekStats.today) : UNAVAILABLE_METRIC_SYMBOL}
          </p>
          <p className="text-[11px] text-gray-500">نوبت‌های امروز</p>
        </div>
        <div className="glass-card p-2 text-center">
          <p className="text-base font-black text-green-500" data-testid="appointments_kpi_completed">
            {metricsAccessible ? jalaliToFa(weekStats.completed) : UNAVAILABLE_METRIC_SYMBOL}
          </p>
          <p className="text-[11px] text-gray-500">تکمیل‌شده این هفته</p>
        </div>
        <div className="glass-card p-2 text-center">
          <p className="text-base font-black text-blue-500" data-testid="appointments_kpi_pending">
            {metricsAccessible ? jalaliToFa(weekStats.pending) : UNAVAILABLE_METRIC_SYMBOL}
          </p>
          <p className="text-[11px] text-gray-500">در انتظار این هفته</p>
        </div>
      </div>

      {actionError && <p className="text-xs text-red-500 bg-red-50 rounded-xl p-2.5">{actionError}</p>}

      {shouldRenderTrueEmptyState(appointmentsStatus, dayAppts.length, appointmentsStale) ? (
        <EmptyState icon={<CalendarDays size={28} />} title="نوبتی برای این روز ثبت نشده" subtitle="برای ثبت نوبت جدید بدون تداخل روی «+ نوبت جدید» بزنید" color="#F59E0B" />
      ) : dayAppts.length === 0 && nonAccessibleApptCopy ? (
        <div data-testid={`appointments_${nonAccessibleApptCopy.testId}`} className="glass-card p-5 text-center space-y-1.5">
          <p className="text-sm font-black text-slate-800 dark:text-slate-100">{nonAccessibleApptCopy.titleFa}</p>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{nonAccessibleApptCopy.subtitleFa}</p>
        </div>
      ) : (
        <AdaptiveSplitView
          testId="appointments_adaptive_split_view"
          hasDetail={dayFreeSlots.length > 0}
          detail={<AppointmentFreeSlotsPanel currentDate={currentDate} dayFreeSlots={dayFreeSlots.slice(0, 6)} onSelectSlot={() => openNew('')} />}
          primary={
            <AppointmentDayCardList
              dayAppts={dayAppts}
              effectiveRole={effectiveRole}
              getPatient={getPatient}
              onOpenEdit={openEdit}
              onStatusChange={handleStatusChange}
              onRequestDelete={setDeleteId}
            />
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
