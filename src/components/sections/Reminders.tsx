import { useState, useMemo, useEffect } from 'react';
import { Anchor, BellRing, CalendarClock, CheckCircle2, CreditCard, Package, Plus, Search, SlidersHorizontal, Sparkles, X, Zap } from 'lucide-react';
import { useRealtimeTable } from '@/lib/useRealtimeTable';
import { supabase, type Reminder, type Patient, type Check as CheckType, type Installment, type LabOrder, type Implant, type Appointment, type Treatment, type InventoryItem, type Safteh } from '@/lib/supabase';
import { Sheet, ConfirmDialog } from '@/components/ui/Sheet';
import { Input } from '@/components/ui/Form';
import { todayGregorian } from '@/lib/jalali';
import { loadSmartReminderRules, saveSmartReminderRules, computeLiveSmartAlerts, syncLiveAlertsToDatabaseReminders, addDaysIso, type SmartReminderRules } from '@/lib/smartReminderEngine';
import { sendRealDeviceNotification, resetAllZeroLossAlertsForToday, acknowledgeZeroLossAlert, snoozeZeroLossAlert, reconcileZeroLossAlerts } from '@/lib/deviceNotifications';
import { HapticEngine, playTactileFeedback } from '@/lib/hapticsAudio';
import { subscribeGlobalFocus } from '@/lib/globalFocus';
import { getMutationOutcome } from '@/lib/supabaseGuardian';
import { clearOrBounceInstrumentCommand, postPatientPaymentCommand } from '@/features/finance/financialCommandService';
import { ReminderForm, ReminderRulesConfigPanel, SmartSmsComposerSheet, type ReminderTabMode } from '@/features/reminders/ReminderSubComponents';
import { ReminderLiveRadarList, ReminderStoredList } from '@/features/reminders/ReminderRadarAndStoredLists';

export function Reminders() {
  const { data: reminders, refresh } = useRealtimeTable<Reminder>('reminders');
  const { data: patients } = useRealtimeTable<Patient>('patients');
  const { data: checks, refresh: rChecks } = useRealtimeTable<CheckType>('checks');
  const { data: safteh } = useRealtimeTable<Safteh>('safteh');
  const { data: installments, refresh: rInst } = useRealtimeTable<Installment>('installments');
  const { data: labOrders, refresh: rLab } = useRealtimeTable<LabOrder>('lab_orders');
  const { data: implants, refresh: rImp } = useRealtimeTable<Implant>('implants');
  const { data: appointments } = useRealtimeTable<Appointment>('appointments');
  const { data: treatments } = useRealtimeTable<Treatment>('treatments');
  const { data: inventory } = useRealtimeTable<InventoryItem>('inventory');

  const [tabMode, setTabMode] = useState<ReminderTabMode>('live_radar');
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Reminder | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [rules, setRules] = useState<SmartReminderRules>(() => loadSmartReminderRules());
  const [scanningAll, setScanningAll] = useState(false);
  const [scanResult, setScanResult] = useState<string | null>(null);
  const [zeroLossTick, setZeroLossTick] = useState(0);

  useEffect(() => {
    const onUpdated = () => setZeroLossTick((t) => t + 1);
    window.addEventListener('minadental-zero-loss-updated', onUpdated);
    const unsub = subscribeGlobalFocus('reminders', (payload) => {
      if (payload.query) { setSearch(payload.query); setSearchOpen(true); }
      if (payload.subTab) setTabMode(payload.subTab as ReminderTabMode);
    });
    return () => { window.removeEventListener('minadental-zero-loss-updated', onUpdated); unsub(); };
  }, []);

  const [smsAlert, setSmsAlert] = useState<{ patientName: string; phone: string | null; text: string } | null>(null);
  const today = todayGregorian();

  const updateRules = (partial: Partial<SmartReminderRules>) => {
    const next = { ...rules, ...partial };
    setRules(next);
    saveSmartReminderRules(next);
  };

  const liveAlerts = useMemo(() => {
    void zeroLossTick;
    return reconcileZeroLossAlerts(
      computeLiveSmartAlerts({ patients, appointments, treatments, labOrders, implants, inventory, installments, checks, safteh, rules })
    );
  }, [patients, appointments, treatments, labOrders, implants, inventory, installments, checks, safteh, rules, zeroLossTick]);

  const filteredLiveAlerts = useMemo(() => {
    let list = liveAlerts;
    if (tabMode === 'finance') list = list.filter((a) => a.domain === 'check' || a.domain === 'safteh' || a.domain === 'installment' || a.domain === 'debt');
    else if (tabMode === 'implant_lab') list = list.filter((a) => a.domain === 'implant' || a.domain === 'lab');
    else if (tabMode === 'appointments') list = list.filter((a) => a.domain === 'appointment' || a.domain === 'treatment');
    else if (tabMode === 'inventory') list = list.filter((a) => a.domain === 'inventory');
    const q = search.trim().toLowerCase();
    if (q) list = list.filter((a) => a.title.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q) || a.patientName.toLowerCase().includes(q));
    return list;
  }, [liveAlerts, tabMode, search]);

  const filteredStoredReminders = useMemo(() => {
    let list = reminders;
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((r) => {
        const p = patients.find((pt) => pt.id === r.patient_id);
        const pName = p ? `${p.first_name} ${p.last_name}`.toLowerCase() : '';
        return r.title.toLowerCase().includes(q) || r.description?.toLowerCase().includes(q) || pName.includes(q);
      });
    }
    return list.sort((a, b) => {
      if (a.status === 'done' && b.status !== 'done') return 1;
      if (a.status !== 'done' && b.status === 'done') return -1;
      return a.reminder_date.localeCompare(b.reminder_date);
    });
  }, [reminders, search, patients]);

  const radarCounts = useMemo(() => {
    const critical = liveAlerts.filter((a) => a.urgency === 'critical').length;
    const todayDue = liveAlerts.filter((a) => a.urgency === 'today').length;
    const finance = liveAlerts.filter((a) => a.domain === 'check' || a.domain === 'safteh' || a.domain === 'installment' || a.domain === 'debt').length;
    const impLab = liveAlerts.filter((a) => a.domain === 'implant' || a.domain === 'lab').length;
    const inv = liveAlerts.filter((a) => a.domain === 'inventory').length;
    const appts = liveAlerts.filter((a) => a.domain === 'appointment').length;
    return { critical, todayDue, finance, impLab, inv, appts, total: liveAlerts.length };
  }, [liveAlerts]);

  const getPatient = (id: string | null) => patients.find((p) => p.id === id);

  const handleSyncToDatabase = async () => {
    setScanningAll(true);
    setScanResult(null);
    try {
      const inserted = await syncLiveAlertsToDatabaseReminders(liveAlerts, reminders);
      refresh();
      setScanResult(
        inserted > 0
          ? `${inserted.toLocaleString('fa-IR')} هشدار هوشمند جدید از کلیه بخش‌های مطب در پایگاه داده یادآوری‌ها ثبت و همگام شد.`
          : 'تمامی هشدارهای زنده مطب از قبل در پایگاه داده یادآوری‌ها ثبت و همگام هستند.'
      );
    } catch {
      setScanResult('خطا در همگام‌سازی خودکار یادآوری‌ها.');
    } finally {
      setScanningAll(false);
    }
  };

  const applyMutationFeedback = (res: Parameters<typeof getMutationOutcome>[0], onRefresh: () => void) => {
    const outcome = getMutationOutcome(res);
    if (outcome === 'confirmed') HapticEngine.success();
    else if (outcome === 'queued_offline') HapticEngine.warning();
    else HapticEngine.error();
    onRefresh();
  };

  const handleAdvanceImplantStage = async (implantId: string, nextStage: string) => {
    const update: Record<string, unknown> = { stage: nextStage };
    if (nextStage === 'implant_placement') update.placement_date = today;
    if (nextStage === 'osseointegration') update.osseointegration_date = today;
    if (nextStage === 'abutment_placement') update.abutment_date = today;
    if (nextStage === 'crown_fitting') update.crown_date = today;
    applyMutationFeedback(await supabase.from('implants').update(update).eq('id', implantId), rImp);
  };

  const handleAdvanceLabStage = async (labId: string, nextStatus: string) => {
    const update: Record<string, unknown> = { status: nextStatus };
    if (nextStatus === 'received') update.received_date = today;
    applyMutationFeedback(await supabase.from('lab_orders').update(update).eq('id', labId), rLab);
  };

  const handleQuickClearCheck = async (checkId: string) => {
    const ch = checks.find((c) => c.id === checkId);
    if (!ch) return;
    const res = await clearOrBounceInstrumentCommand({ kind: 'check', record: ch, nextStatus: 'cleared' });
    if (res.ok || res.resolution === 'queued') HapticEngine.success();
    else HapticEngine.error();
    rChecks();
  };

  const handleQuickPayInstallment = async (instId: string) => {
    const inst = installments.find((i) => i.id === instId);
    if (!inst || !inst.patient_id) return;
    const payRes = await postPatientPaymentCommand({
      patientId: inst.patient_id,
      amountInput: Number(inst.monthly_amount),
      paymentMethod: 'installment',
      businessDate: today,
      description: `دریافت قسط شماره ${inst.paid_months + 1}`,
      installmentId: inst.id,
      idempotencyKey: `inst_${inst.id}_m_${inst.paid_months + 1}`,
    });
    if (!payRes.ok && payRes.resolution !== 'queued') { HapticEngine.error(); return; }
    const newPaid = Number(inst.paid_amount) + Number(inst.monthly_amount);
    const newMonths = inst.paid_months + 1;
    const nextDue = addDaysIso(inst.next_due_date || today, 30);
    const isComplete = newPaid >= Number(inst.total_amount);
    applyMutationFeedback(await supabase.from('installments').update({ paid_amount: newPaid, paid_months: newMonths, next_due_date: isComplete ? null : nextDue, status: isComplete ? 'completed' : 'active' }).eq('id', inst.id), rInst);
  };

  const handleSave = async (data: Partial<Reminder>): Promise<boolean> => {
    setSaving(true);
    const result = editing
      ? await supabase.from('reminders').update(data).eq('id', editing.id)
      : await supabase.from('reminders').insert(data);
    setSaving(false);
    const outcome = getMutationOutcome(result);
    if (outcome === 'error') {
      HapticEngine.error();
      setActionError('ثبت یادآوری انجام نشد.');
      return false;
    }
    if (outcome === 'confirmed') {
      HapticEngine.success();
      setActionError(null);
    } else {
      HapticEngine.warning();
    }
    setSheetOpen(false);
    setEditing(null);
    refresh();
    return true;
  };

  const handleStatusChange = async (id: string, status: string) => {
    const res = await supabase.from('reminders').update({ status }).eq('id', id);
    const outcome = getMutationOutcome(res);
    if (outcome === 'error') {
      HapticEngine.error();
      setActionError('تغییر وضعیت انجام نشد. لطفاً دوباره تلاش کنید.');
      return;
    }
    if (outcome === 'confirmed') HapticEngine.success();
    else HapticEngine.warning();
    setActionError(null);
    refresh();
  };

  const handleSnoozeDays = async (r: Reminder, days: number) => {
    const nextDate = addDaysIso(r.reminder_date < today ? today : r.reminder_date, days);
    const res = await supabase
      .from('reminders')
      .update({ reminder_date: nextDate, status: 'pending' })
      .eq('id', r.id);
    const outcome = getMutationOutcome(res);
    if (outcome === 'confirmed') HapticEngine.selection();
    else if (outcome === 'queued_offline') HapticEngine.warning();
    else HapticEngine.error();
    refresh();
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const res = await supabase.from('reminders').delete().eq('id', deleteId);
    setDeleteId(null);
    const outcome = getMutationOutcome(res);
    if (outcome === 'error') {
      HapticEngine.error();
      setActionError('حذف انجام نشد. لطفاً دوباره تلاش کنید.');
      return;
    }
    if (outcome === 'confirmed') HapticEngine.success();
    else HapticEngine.warning();
    setActionError(null);
    refresh();
  };

  useEffect(() => {
    if (rules.autoPilotEnabled && liveAlerts.length > 0 && reminders.length === 0) {
      syncLiveAlertsToDatabaseReminders(liveAlerts, reminders).then(() => refresh());
    }
  }, [rules.autoPilotEnabled, liveAlerts.length]);

  const chips: { v: ReminderTabMode; l: string; count: number; icon: React.ReactNode }[] = [
    { v: 'live_radar', l: 'رادار هوشمند کل مطب', count: radarCounts.total, icon: <Zap size={13} /> },
    { v: 'finance', l: 'چک، اقساط و بدهی', count: radarCounts.finance, icon: <CreditCard size={13} /> },
    { v: 'implant_lab', l: 'ایمپلنت و لابراتوار', count: radarCounts.impLab, icon: <Anchor size={13} /> },
    { v: 'appointments', l: 'نوبت‌دهی و فالوآپ', count: radarCounts.appts, icon: <CalendarClock size={13} /> },
    { v: 'inventory', l: 'کمبود و انقضای انبار', count: radarCounts.inv, icon: <Package size={13} /> },
    { v: 'stored', l: 'یادآوری‌های دستی/ثبت‌شده', count: reminders.length, icon: <BellRing size={13} /> },
  ];

  return (
    <div className="space-y-2.5 pb-36 animate-fade-in-up">
      <div className="glass-card p-2.5">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              setSearchOpen(!searchOpen);
              if (searchOpen) setSearch('');
            }}
            data-testid="reminders_search_toggle"
            aria-label={searchOpen ? 'بستن جستجوی یادآوری‌ها' : 'جستجو در رادار یادآوری‌ها'}
            className={`min-w-[var(--md-touch-min,48px)] min-h-[var(--md-touch-min,48px)] w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-all haptic ${
              searchOpen ? 'bg-rose-600 text-white shadow-md' : 'bg-rose-50 text-rose-600'
            }`}
            title="جستجو در رادار یادآوری‌ها"
          >
            {searchOpen ? <X size={18} /> : <Search size={18} />}
          </button>

          <button
            onClick={() => setRulesOpen(!rulesOpen)}
            data-testid="reminders_rules_toggle"
            aria-label="تنظیم چند روز قبل یادآوری کند"
            className={`min-w-[var(--md-touch-min,48px)] min-h-[var(--md-touch-min,48px)] w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-all haptic ${
              rulesOpen ? 'bg-amber-500 text-white shadow-md' : 'bg-amber-50 text-amber-700'
            }`}
            title="تنظیم چند روز قبل یادآوری کند"
          >
            <SlidersHorizontal size={18} />
          </button>

          <button
            onClick={() => { setEditing(null); setSheetOpen(true); }}
            data-testid="add_manual_reminder_button"
            aria-label="ثبت یادآوری جدید"
            className="min-w-[var(--md-touch-min,48px)] min-h-[var(--md-touch-min,48px)] w-12 h-12 rounded-2xl bg-rose-500 text-white flex items-center justify-center shrink-0 shadow-md haptic"
            title="ثبت یادآوری جدید"
          >
            <Plus size={20} />
          </button>

          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 flex-1 no-scrollbar">
            {chips.map((c) => {
              const active = tabMode === c.v;
              return (
                <button
                  key={c.v}
                  onClick={() => setTabMode(c.v)}
                  className={`min-h-[var(--md-touch-min,48px)] flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-bold whitespace-nowrap transition-all haptic ${
                    active
                      ? 'bg-gradient-to-r from-rose-600 to-orange-500 text-white shadow-md shadow-rose-500/25 scale-[1.02]'
                      : 'bg-gray-100/90 text-gray-600 hover:bg-gray-200/70'
                  }`}
                >
                  {c.icon}
                  <span>{c.l}</span>
                  {c.count > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                        active ? 'bg-white/25 text-white' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {c.count.toLocaleString('fa-IR')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {searchOpen && (
          <div className="mt-2 pt-2 border-t border-gray-100 animate-slide-down">
            <div className="relative">
              <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-rose-500" />
              <Input
                autoFocus
                placeholder="جستجوی نام بیمار، شماره دندان، شماره چک، کالای انبار، لابراتوار..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pr-9 text-xs"
              />
            </div>
          </div>
        )}

        {rulesOpen && <ReminderRulesConfigPanel rules={rules} onUpdateRules={updateRules} />}
      </div>

      {/* Executive Smart Radar Summary Banner */}
      <div
        className="rounded-[24px] p-3.5 bg-white border-2 border-rose-200 shadow-sm space-y-2.5"
        style={{ background: 'linear-gradient(155deg, #FFFFFF 0%, #FFF2F4 58%, #FFE4E6 100%)' }}
      >
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
              <Sparkles size={14} className="text-rose-600" />
              <span>{radarCounts.total.toLocaleString('fa-IR')} یادآوری فعال مطب</span>
            </h2>
            <p className="text-[11px] font-bold text-slate-600 mt-0.5">
              سوایپ چپ: انجام شد • سوایپ راست: تعویق ۱۵ دقیقه‌ای
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => {
                playTactileFeedback('tap');
                resetAllZeroLossAlertsForToday();
                window.dispatchEvent(new Event('minadental-trigger-ios-reminder-popup'));
                const topAlert = liveAlerts[0];
                sendRealDeviceNotification({
                  title: topAlert ? `مینادنتال — ${topAlert.title}` : 'مینادنتال — رادار یادآوری',
                  body: topAlert ? topAlert.subtitle : `${radarCounts.total.toLocaleString('fa-IR')} یادآوری فعال آماده بررسی است.`,
                  tag: 'minadental-reminders-radar-push',
                  urgent: topAlert?.urgency === 'critical',
                });
              }}
              data-testid="reminders_section_trigger_ios_popup_btn"
              className="min-h-[var(--md-touch-min,48px)] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm flex items-center gap-1.5 transition-all active:scale-95"
            >
              <BellRing size={14} />
              <span>پاپ‌آپ و اعلان گوشی</span>
            </button>

            <button
              onClick={handleSyncToDatabase}
              disabled={scanningAll}
              data-testid="smart_auto_scan_reminders_button"
              className="min-h-[var(--md-touch-min,48px)] px-3.5 py-2 rounded-xl bg-white text-rose-900 hover:bg-rose-50 border border-rose-300 text-xs font-extrabold shadow-sm flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50"
            >
              <Sparkles size={14} className="text-rose-600" />
              {scanningAll ? 'در حال ثبت...' : 'همگام‌سازی خودکار'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2.5 border-t border-rose-200/80 text-center">
          <div className="bg-white border border-rose-200 rounded-xl p-2 shadow-sm">
            <p className="text-sm font-black text-rose-800 tabular-nums">{radarCounts.critical.toLocaleString('fa-IR')}</p>
            <p className="text-[11px] text-rose-950 font-extrabold">بحرانی / معوق</p>
          </div>
          <div className="bg-white border border-amber-200 rounded-xl p-2 shadow-sm">
            <p className="text-sm font-black text-amber-800 tabular-nums">{radarCounts.finance.toLocaleString('fa-IR')}</p>
            <p className="text-[11px] text-amber-950 font-extrabold">چک / قسط / بدهی</p>
          </div>
          <div className="bg-white border border-cyan-200 rounded-xl p-2 shadow-sm">
            <p className="text-sm font-black text-cyan-800 tabular-nums">{radarCounts.impLab.toLocaleString('fa-IR')}</p>
            <p className="text-[11px] text-cyan-950 font-extrabold">ایمپلنت و لابراتوار</p>
          </div>
          <div className="bg-white border border-orange-200 rounded-xl p-2 shadow-sm">
            <p className="text-sm font-black text-orange-800 tabular-nums">{radarCounts.inv.toLocaleString('fa-IR')}</p>
            <p className="text-[11px] text-orange-950 font-extrabold">هشدار انبار</p>
          </div>
        </div>
      </div>

      {scanResult && (
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-1.5">
          <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
          <span>{scanResult}</span>
        </div>
      )}

      {tabMode !== 'stored' ? (
        <ReminderLiveRadarList
          alerts={filteredLiveAlerts}
          onAcknowledgeAlert={(alertId) => {
            playTactileFeedback('success');
            acknowledgeZeroLossAlert(alertId);
            setZeroLossTick((t) => t + 1);
            window.dispatchEvent(new Event('minadental-zero-loss-updated'));
          }}
          onSnoozeAlert={(alertId) => {
            playTactileFeedback('soft');
            snoozeZeroLossAlert(alertId, 15);
            setZeroLossTick((t) => t + 1);
            window.dispatchEvent(new Event('minadental-zero-loss-updated'));
          }}
          onAdvanceImplantStage={handleAdvanceImplantStage}
          onAdvanceLabStage={handleAdvanceLabStage}
          onQuickClearCheck={handleQuickClearCheck}
          onQuickPayInstallment={handleQuickPayInstallment}
          onOpenSmsComposer={setSmsAlert}
        />
      ) : (
        <ReminderStoredList
          reminders={filteredStoredReminders}
          today={today}
          getPatient={getPatient}
          onStatusChange={handleStatusChange}
          onSnoozeDays={handleSnoozeDays}
          onEdit={(r) => { setEditing(r); setSheetOpen(true); }}
          onDelete={setDeleteId}
        />
      )}

      <SmartSmsComposerSheet
        smsAlert={smsAlert}
        onChangeSmsAlert={setSmsAlert}
        onClose={() => setSmsAlert(null)}
      />

      {actionError && <p className="text-xs text-red-500 bg-red-50 rounded-xl p-2.5">{actionError}</p>}

      <Sheet
        open={sheetOpen}
        onClose={() => { setSheetOpen(false); setEditing(null); }}
        title={editing ? 'ویرایش یادآوری' : 'یادآوری جدید'}
        icon={<BellRing size={20} />}
        color="#EF4444"
      >
        <ReminderForm reminder={editing} patients={patients} onSave={handleSave} saving={saving} />
      </Sheet>

      <ConfirmDialog
        open={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
        title="حذف یادآوری"
        message="آیا از حذف این یادآوری اطمینان دارید؟"
        confirmLabel="حذف"
      />
    </div>
  );
}
