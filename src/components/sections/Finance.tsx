import { useEffect, useState } from 'react';
import {
  Briefcase,
  CreditCard,
  FileCheck,
  ScrollText,
  Search,
  ShieldAlert,
  UserCog,
  Wallet,
  X,
} from 'lucide-react';
import { useRealtimeTable } from '@/lib/useRealtimeTable';
import type {
  Check,
  FinanceTransaction,
  Installment,
  Patient,
  Payment,
  Reminder,
  Safteh,
  Staff,
  Treatment,
} from '@/lib/supabase';
import { Input } from '@/components/ui/Form';
import { PersonalFinance } from '@/components/sections/PersonalFinance';
import { subscribeGlobalFocus } from '@/lib/globalFocus';
import { getMutationOutcome } from '@/lib/supabaseGuardian';
import { HapticEngine } from '@/lib/hapticsAudio';
import { FinanceDebtorsTab } from '@/features/finance/FinanceDebtorsTab';
import { FinanceDoctorShareTab } from '@/features/finance/FinanceDoctorShareTab';
import {
  FinanceChecksTab,
  FinanceInstallmentsTab,
  FinanceSaftehTab,
} from '@/features/finance/FinanceInstrumentsTabs';
import { FinanceTransactionsAndCloseTab } from '@/features/finance/FinanceTransactionsAndCloseTab';
import { SectionStatusBanner } from '@/components/shared/SectionStatusBanner';
import { combineTableStatuses, isDataAccessibleForMetrics } from '@/lib/dataStateContract';

type FinanceTab =
  | 'debtors'
  | 'doctor'
  | 'personal'
  | 'installments'
  | 'checks'
  | 'safteh'
  | 'transactions';

export function Finance() {
  const { data: transactions, status: transactionsStatus, isStale: transactionsStale, error: transactionsError, refresh: rt } = useRealtimeTable<FinanceTransaction>('finance_transactions');
  const { data: patients, status: patientsStatus, isStale: patientsStale, error: patientsError } = useRealtimeTable<Patient>('patients');
  const { data: installments, status: installmentsStatus, isStale: installmentsStale, error: installmentsError, refresh: ri } = useRealtimeTable<Installment>('installments');
  const { data: checks, status: checksStatus, isStale: checksStale, error: checksError, refresh: rc } = useRealtimeTable<Check>('checks');
  const { data: safteh, status: saftehStatus, isStale: saftehStale, error: saftehError, refresh: rs } = useRealtimeTable<Safteh>('safteh');
  const { data: treatments, status: treatmentsStatus, isStale: treatmentsStale, error: treatmentsError } = useRealtimeTable<Treatment>('treatments');
  const { data: payments, status: paymentsStatus, isStale: paymentsStale, error: paymentsError, refresh: rpay } = useRealtimeTable<Payment>('payments');
  const { data: staff, status: staffStatus, isStale: staffStale } = useRealtimeTable<Staff>('staff');
  const { data: reminders, status: remindersStatus, isStale: remindersStale, refresh: rrem } = useRealtimeTable<Reminder>('reminders');

  const financeStatus = combineTableStatuses([
    transactionsStatus,
    patientsStatus,
    installmentsStatus,
    checksStatus,
    saftehStatus,
    treatmentsStatus,
    paymentsStatus,
    staffStatus,
    remindersStatus,
  ]);
  const financeStale =
    transactionsStale ||
    patientsStale ||
    installmentsStale ||
    checksStale ||
    saftehStale ||
    treatmentsStale ||
    paymentsStale ||
    staffStale ||
    remindersStale;
  const financeError =
    transactionsError ||
    patientsError ||
    installmentsError ||
    checksError ||
    saftehError ||
    treatmentsError ||
    paymentsError;

  const debtorsStatus = combineTableStatuses([
    patientsStatus,
    treatmentsStatus,
    paymentsStatus,
    installmentsStatus,
    checksStatus,
    saftehStatus,
  ]);
  const debtorsStale =
    patientsStale ||
    treatmentsStale ||
    paymentsStale ||
    installmentsStale ||
    checksStale ||
    saftehStale;

  const [tab, setTab] = useState<FinanceTab>('debtors');
  const [searchOpen, setSearchOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [focusedPatientId, setFocusedPatientId] = useState<string | null>(null);

  useEffect(() => {
    return subscribeGlobalFocus('finance', (payload) => {
      if (payload.subTab) setTab(payload.subTab as FinanceTab);
      if (payload.recordId) {
        setFocusedPatientId(payload.recordId);
        setTab('debtors');
      }
      if (payload.query) {
        setGlobalSearch(payload.query);
        setSearchOpen(true);
      }
    });
  }, []);

  const chips: { v: FinanceTab; l: string; i: React.ReactNode; badge?: number }[] = [
    { v: 'debtors', l: 'بدهکاران و مطالبات مطب', i: <ShieldAlert size={13} /> },
    { v: 'doctor', l: 'سهم کارکرد پزشکان', i: <UserCog size={13} /> },
    { v: 'personal', l: 'مالی شخصی', i: <Briefcase size={13} /> },
    {
      v: 'installments',
      l: 'اقساط',
      i: <CreditCard size={13} />,
      badge: isDataAccessibleForMetrics(installmentsStatus, installmentsStale)
        ? installments.filter((i) => i.status === 'active').length
        : undefined,
    },
    {
      v: 'checks',
      l: 'چک‌های صیادی',
      i: <FileCheck size={13} />,
      badge: isDataAccessibleForMetrics(checksStatus, checksStale)
        ? checks.filter((c) => c.status === 'pending').length
        : undefined,
    },
    {
      v: 'safteh',
      l: 'سفته و ضمانت',
      i: <ScrollText size={13} />,
      badge: isDataAccessibleForMetrics(saftehStatus, saftehStale)
        ? safteh.filter((s) => s.status === 'pending').length
        : undefined,
    },
    { v: 'transactions', l: 'خزانه و تراکنش‌ها', i: <Wallet size={13} /> },
  ];

  const refreshAll = (serverRes?: { error?: unknown; data?: unknown }) => {
    if (serverRes && getMutationOutcome(serverRes) === 'error') {
      HapticEngine.error();
      return;
    }
    rpay();
    ri();
    rc();
    rs();
    rt();
    rrem();
  };

  const selectTab = (next: FinanceTab) => {
    HapticEngine.selection();
    setTab(next);
  };

  return (
    <div className="space-y-2.5 pb-36 animate-fade-in-up">
      <SectionStatusBanner
        status={financeStatus}
        isStale={financeStale}
        errorMessage={financeError}
        onRetry={() => refreshAll()}
      />
      <div className="glass-card p-2.5">
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              HapticEngine.selection();
              setSearchOpen(!searchOpen);
              if (searchOpen) {
                setGlobalSearch('');
                setFocusedPatientId(null);
              }
            }}
            data-testid="finance_search_toggle"
            aria-label={searchOpen ? 'بستن جستجوی امور مالی' : 'جستجوی سریع در امور مالی'}
            className={`min-w-[var(--md-touch-min,48px)] min-h-[var(--md-touch-min,48px)] w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-all haptic ${
              searchOpen
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-500/30'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
            title="جستجوی سریع در امور مالی"
          >
            {searchOpen ? <X size={18} /> : <Search size={18} />}
          </button>

          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 flex-1 no-scrollbar">
            {chips.map((c) => {
              const active = tab === c.v;
              return (
                <button
                  key={c.v}
                  onClick={() => selectTab(c.v)}
                  data-testid={`finance_tab_${c.v}`}
                  className={`min-h-[var(--md-touch-min,48px)] flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-bold whitespace-nowrap transition-all haptic ${
                    active
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-500/25 scale-[1.02]'
                      : 'bg-gray-100/90 text-gray-600 hover:bg-gray-200/70'
                  }`}
                >
                  {c.i}
                  <span>{c.l}</span>
                  {c.badge !== undefined && c.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                        active ? 'bg-white/25 text-white' : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {c.badge.toLocaleString('fa-IR')}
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
              <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-600" />
              <Input
                autoFocus
                value={globalSearch}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  setFocusedPatientId(null);
                }}
                placeholder="جستجوی نام بیمار، شماره دندان، شماره چک صیادی، کد درمان..."
                className="pr-9 text-xs"
              />
            </div>
          </div>
        )}
      </div>

      {tab === 'debtors' && (
        <FinanceDebtorsTab
          patients={patients}
          treatments={treatments}
          payments={payments}
          installments={installments}
          checks={checks}
          safteh={safteh}
          reminders={reminders}
          searchQuery={globalSearch}
          focusedPatientId={focusedPatientId}
          dataStatus={debtorsStatus}
          isStale={debtorsStale}
          onRefreshAll={refreshAll}
        />
      )}
      {tab === 'doctor' && (
        <FinanceDoctorShareTab
          treatments={treatments}
          patients={patients}
          staff={staff}
          transactions={transactions}
          searchQuery={globalSearch}
          onRefreshTransactions={rt}
        />
      )}
      {tab === 'personal' && <PersonalFinance />}
      {tab === 'installments' && (
        <FinanceInstallmentsTab installments={installments} patients={patients} refresh={ri} />
      )}
      {tab === 'checks' && (
        <FinanceChecksTab checks={checks} patients={patients} refresh={rc} />
      )}
      {tab === 'safteh' && (
        <FinanceSaftehTab safteh={safteh} patients={patients} refresh={rs} />
      )}
      {tab === 'transactions' && (
        <FinanceTransactionsAndCloseTab
          transactions={transactions}
          payments={payments}
          treatments={treatments}
          patients={patients}
          refresh={refreshAll}
        />
      )}
    </div>
  );
}
