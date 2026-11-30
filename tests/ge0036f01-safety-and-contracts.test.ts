/**
 * MinaDental GE-0036F.01 — Safety, Privacy, Identity, Data State & Preflight Architecture Suite
 *
 * Verifies:
 *  - TASK 01 (REG-037): Notification Privacy (OS lock-screen generic PHI-free default, zero redactPhi:false bypass,
 *    opaque tags, non-destructive v1->v2 Zero-Loss Ledger migration preserving acknowledged/snoozed history,
 *    SW notificationclick privacy, Android bridge non-PHI verification)
 *  - TASK 02 (REG-038): Patient Identity Integrity (Persian/Arabic/English + +98/0098 normalization, strict incomplete
 *    phone rejection, shared-phone disambiguation, zero automatic selection, mandatory independent identity confirmation)
 *  - TASK 03 (REG-039): Data State Integrity (strict separation of Loading, Empty, Ready, Partial, Unauthorized,
 *    Offline, Error; zero false 0 / false empty / false settled across Dashboard, Appointments, Patients, Finance)
 *  - TASK 04 (REG-040): Modular Architecture Preflight documentation & reduced-motion compliance
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  ZERO_LOSS_LEDGER_KEY,
  acknowledgeZeroLossAlert,
  buildSafePublicNotificationPayload,
  loadZeroLossLedger,
  migrateZeroLossLedgerPrivacy,
  reconcileZeroLossAlerts,
  sanitizeNotificationPrivacyText,
  sendRealDeviceNotification,
  snoozeZeroLossAlert,
  syncSmartAlertsToDeviceNotifications,
} from '@/lib/deviceNotifications';
import {
  formatIndependentIdentityVerifier,
  isCompletePhoneForLookup,
  matchesNormalizedPhoneSearch,
  normalizeDigitsToAscii,
  normalizeIranianPhone,
  resolvePatientPhoneCandidates,
} from '@/features/patients/patientIdentityContract';
import {
  combineTableStatuses,
  getNonAccessibleStateCopyFa,
  isDataAccessibleForMetrics,
  mapTableStatusToDataState,
  shouldRenderTrueEmptyState,
} from '@/lib/dataStateContract';
import type { TableDataStatus } from '@/lib/useRealtimeTable';

export interface Ge0036f01TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const ROOT = process.cwd();

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function readSource(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

async function runCase(name: string, fn: () => void | Promise<void>): Promise<Ge0036f01TestResult> {
  try {
    await fn();
    return { name, passed: true };
  } catch (err) {
    return { name, passed: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function installMockBrowserEnv() {
  const store = new Map<string, string>();
  const dispatchedNotifications: Array<{ title: string; options: Record<string, unknown> }> = [];

  const mockStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };

  class MockNotification {
    static permission: NotificationPermission = 'granted';
    constructor(title: string, options: Record<string, unknown> = {}) {
      dispatchedNotifications.push({ title, options });
    }
  }

  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevLocalStorage = (globalThis as Record<string, unknown>).localStorage;
  const prevNotification = (globalThis as Record<string, unknown>).Notification;
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

  const mockReg = {
    showNotification: async (title: string, options: Record<string, unknown>) => {
      dispatchedNotifications.push({ title, options });
    },
  };

  (globalThis as Record<string, unknown>).localStorage = mockStorage;
  (globalThis as Record<string, unknown>).Notification = MockNotification;
  (globalThis as Record<string, unknown>).window = {
    Notification: MockNotification,
    localStorage: mockStorage,
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      serviceWorker: {
        getRegistration: async () => mockReg,
      },
    },
  });

  const restore = () => {
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
    if (prevLocalStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevLocalStorage;
    if (prevNotification === undefined) delete (globalThis as Record<string, unknown>).Notification;
    else (globalThis as Record<string, unknown>).Notification = prevNotification;
    if (prevNavigator) Object.defineProperty(globalThis, 'navigator', prevNavigator);
  };

  return { store, dispatchedNotifications, restore };
}

export async function runAllGe0036f01SafetyAndContractTests(): Promise<Ge0036f01TestResult[]> {
  const results: Ge0036f01TestResult[] = [];

  results.push(
    await runCase(
      'GE-0036F.01 #1 (TASK 01 / REG-037): Public OS notifications NEVER expose patient names, phones, national IDs, diagnoses, or Toman amounts (even if legacy caller passes PHI or redactPhi:false)',
      async () => {
        const env = installMockBrowserEnv();
        try {
          const sensitiveName = 'سارا محمدی';
          const sensitivePhone = '09123456789';
          const sensitiveNationalId = '0012345678';
          const sensitiveProcedure = 'عصب‌کشی دندان ۶';
          const sensitiveAmount = '12500000 تومان';

          // Call sendRealDeviceNotification with raw PHI + attempted legacy bypass
          const ok = await sendRealDeviceNotification({
            title: `بیمار ${sensitiveName} (${sensitivePhone})`,
            body: `کد ملی ${sensitiveNationalId} • ${sensitiveProcedure} • مانده ${sensitiveAmount}`,
            tag: `patient-${sensitiveName}-${sensitivePhone}`,
            domain: 'finance',
            urgent: true,
            // @ts-expect-error verifying runtime immunity against legacy redactPhi:false bypass
            redactPhi: false,
          });

          assert(ok === true, 'Notification dispatch should succeed when permission is granted');
          assert(env.dispatchedNotifications.length === 1, 'Expected 1 dispatched OS notification');

          const sent = env.dispatchedNotifications[0];
          const serialized = JSON.stringify(sent);
          for (const leak of [
            sensitiveName,
            sensitivePhone,
            sensitiveNationalId,
            sensitiveProcedure,
            '12500000',
            'عصب‌کشی',
          ]) {
            assert(
              !serialized.includes(leak),
              `Public OS notification leaked sensitive PHI token "${leak}": ${serialized}`
            );
          }

          assert(
            sent.title.includes('مینادنتال'),
            'Public OS notification title must remain generic مینادنتال brand'
          );
          assert(
            (sent.options.data as Record<string, unknown>)?.privacyMode === 'generic_no_phi',
            'Notification metadata must declare privacyMode=generic_no_phi'
          );

          // Also verify syncSmartAlertsToDeviceNotifications strips all PHI
          const count = await syncSmartAlertsToDeviceNotifications([
            {
              id: 'alert_fin_1',
              title: `بدهی معوق ${sensitiveName}`,
              subtitle: `شماره ${sensitivePhone} مبلغ ${sensitiveAmount}`,
              urgency: 'critical',
              domain: 'finance',
            },
          ]);
          assert(count === 1, 'syncSmartAlertsToDeviceNotifications should dispatch 1 generic alert');
          const syncedSerialized = JSON.stringify(env.dispatchedNotifications[1]);
          assert(!syncedSerialized.includes(sensitiveName), 'Synced OS alert must not leak patient name');
          assert(!syncedSerialized.includes(sensitivePhone), 'Synced OS alert must not leak patient phone');
          assert(!syncedSerialized.includes('12500000'), 'Synced OS alert must not leak financial amount');

          // Defensive regex sanitizer still preserves [شماره محفوظ], [کد محفوظ], [مبلغ محفوظ]
          const sanitized = sanitizeNotificationPrivacyText(
            `تماس ۰۹۱۲۳۴۵۶۷۸۹ کد ۰۰۱۲۳۴۵۶۷۸ مبلغ ۱۲۵۰۰۰۰ تومان`
          );
          assert(sanitized.includes('[شماره محفوظ]'), 'Sanitizer must redact Persian phone numbers');
          assert(sanitized.includes('[کد محفوظ]'), 'Sanitizer must redact Persian 10-digit IDs');
          assert(sanitized.includes('[مبلغ محفوظ]'), 'Sanitizer must redact monetary amounts');

          const sysPayload = buildSafePublicNotificationPayload({ systemEvent: 'connected' });
          assert(sysPayload.privacyMode === 'generic_no_phi', 'System payload must be generic_no_phi');
        } finally {
          env.restore();
        }
      }
    )
  );

  results.push(
    await runCase(
      'GE-0036F.01 #2 (TASK 01 / REG-037): Non-destructive Zero-Loss Ledger v1 -> v2 migration preserves acknowledged/snoozed history while scrubbing legacy PHI from localStorage',
      () => {
        const env = installMockBrowserEnv();
        try {
          const todayKey = new Date().toISOString().slice(0, 10);
          const futureSnooze = Date.now() + 30 * 60 * 1000;
          const legacyLedger = {
            [`rem_ack_${todayKey}`]: {
              alertId: 'rem_ack',
              title: 'چک صیادی علی رضایی 09121112222',
              subtitle: 'مبلغ 8500000 تومان بابت ایمپلنت',
              domain: 'finance',
              urgency: 'critical',
              targetSection: 'finance',
              patientName: 'علی رضایی',
              patientPhone: '09121112222',
              amount: 8500000,
              dueDate: todayKey,
              firstSeenAt: '2026-11-30T08:00:00.000Z',
              lastSurfacedAt: '2026-11-30T08:05:00.000Z',
              status: 'acknowledged',
              acknowledgedAt: '2026-11-30T08:10:00.000Z',
              osDispatched: true,
            },
            [`rem_snz_${todayKey}`]: {
              alertId: 'rem_snz',
              title: 'نوبت معاینه زهرا کریمی',
              subtitle: 'تماس 09129998877',
              domain: 'appointment',
              urgency: 'today',
              targetSection: 'appointments',
              patientName: 'زهرا کریمی',
              patientPhone: '09129998877',
              firstSeenAt: '2026-11-30T09:00:00.000Z',
              lastSurfacedAt: '2026-11-30T09:00:00.000Z',
              status: 'snoozed',
              snoozeUntil: futureSnooze,
              osDispatched: false,
            },
          };

          env.store.set(ZERO_LOSS_LEDGER_KEY, JSON.stringify(legacyLedger));

          // Direct migration unit check
          const mig = migrateZeroLossLedgerPrivacy(legacyLedger);
          assert(mig.migrated === true, 'Legacy v1 ledger must trigger migration');

          // Load via production API (triggers automatic in-place save)
          const loaded = loadZeroLossLedger();
          const ackEntry = loaded[`rem_ack_${todayKey}`];
          const snzEntry = loaded[`rem_snz_${todayKey}`];

          assert(Boolean(ackEntry) && Boolean(snzEntry), 'All historical ledger entries MUST be preserved');
          assert(ackEntry.status === 'acknowledged', 'Acknowledged status MUST be preserved');
          assert(ackEntry.acknowledgedAt === '2026-11-30T08:10:00.000Z', 'acknowledgedAt timestamp MUST be preserved');
          assert(ackEntry.osDispatched === true, 'osDispatched flag MUST be preserved');
          assert(ackEntry.schemaVersion === 2, 'Migrated entry must be marked schemaVersion 2');
          assert(snzEntry.status === 'snoozed', 'Snoozed status MUST be preserved');
          assert(snzEntry.snoozeUntil === futureSnooze, 'snoozeUntil timer MUST be preserved');

          const persistedRaw = env.store.get(ZERO_LOSS_LEDGER_KEY) || '';
          for (const phi of ['علی رضایی', 'زهرا کریمی', '09121112222', '09129998877', '8500000', 'ایمپلنت']) {
            assert(!persistedRaw.includes(phi), `Persisted localStorage ledger still contains PHI "${phi}"`);
          }

          // Reconcile must keep acknowledged & active-snoozed alerts suppressed while adding new alert PHI-free
          const surfaced = reconcileZeroLossAlerts([
            {
              id: 'rem_ack',
              title: 'چک صیادی علی رضایی',
              subtitle: '09121112222',
              domain: 'finance',
              urgency: 'critical',
              targetSection: 'finance',
            },
            {
              id: 'rem_snz',
              title: 'نوبت زهرا کریمی',
              subtitle: '09129998877',
              domain: 'appointment',
              urgency: 'today',
              targetSection: 'appointments',
            },
            {
              id: 'rem_new',
              title: 'ایمپلنت محمد حسینی',
              subtitle: '09127776655 مبلغ 15000000 تومان',
              domain: 'clinical',
              urgency: 'today',
              targetSection: 'implants',
              patientName: 'محمد حسینی',
              patientPhone: '09127776655',
              amount: 15000000,
            },
          ]);

          assert(surfaced.length === 1 && surfaced[0].id === 'rem_new', 'Acknowledged & snoozed alerts must NOT resurface prematurely');
          const afterReconcileRaw = env.store.get(ZERO_LOSS_LEDGER_KEY) || '';
          assert(!afterReconcileRaw.includes('محمد حسینی'), 'New reconciled ledger entry must not persist patient name');
          assert(!afterReconcileRaw.includes('09127776655'), 'New reconciled ledger entry must not persist phone');
          assert(!afterReconcileRaw.includes('15000000'), 'New reconciled ledger entry must not persist amount');

          // Acknowledge and snooze continue working without losing entries
          acknowledgeZeroLossAlert('rem_new');
          snoozeZeroLossAlert('rem_extra', 15);
          const finalLedger = loadZeroLossLedger();
          assert(finalLedger[`rem_new_${todayKey}`]?.status === 'acknowledged', 'New alert must acknowledge cleanly');
          assert(finalLedger[`rem_extra_${todayKey}`]?.status === 'snoozed', 'Extra alert must snooze cleanly');
        } finally {
          env.restore();
        }
      }
    )
  );

  results.push(
    await runCase(
      'GE-0036F.01 #3 (TASK 01 / REG-037): Service Worker, Reminders, AppearanceProvider & Android Bridge contain zero unguarded PHI notification paths',
      () => {
        const swSrc = readSource('public/sw.js');
        assert(swSrc.includes("addEventListener('notificationclick'"), 'sw.js must include privacy-safe notificationclick handler');
        assert(!swSrc.includes('patientName'), 'sw.js must never reference patientName');

        const notifSrc = readSource('src/lib/deviceNotifications.ts');
        assert(!notifSrc.includes('redactPhi?: boolean'), 'deviceNotifications.ts must NOT expose redactPhi:false bypass');

        const remindersSrc = readSource('src/components/sections/Reminders.tsx');
        assert(
          !remindersSrc.includes('topAlert.subtitle') && !remindersSrc.includes('`مینادنتال — ${topAlert.title}`'),
          'Reminders.tsx must not pass raw topAlert title/subtitle to OS device notifications'
        );

        const androidWebView = readSource('app/src/main/java/com/example/ui/DentalCareWebView.kt');
        assert(
          !androidWebView.includes('NotificationManager') && !androidWebView.includes('NotificationCompat'),
          'Android WebView bridge must not post unredacted native lock-screen notifications'
        );
      }
    )
  );

  results.push(
    await runCase(
      'GE-0036F.01 #4 (TASK 02 / REG-038): Patient phone normalization handles Persian, Arabic, English digits & +98/0098 prefixes and blocks auto-selection on incomplete or shared numbers',
      () => {
        // Normalization across Persian, Arabic, English, +98, 0098, formatting
        assert(normalizeDigitsToAscii('۰۹۱۲-٣٤٥ 6789') === '0912-345 6789', 'Mixed digits must convert to ASCII');
        assert(normalizeIranianPhone('۰۹۱۲-۳۴۵-۶۷۸۹') === '09123456789', 'Persian mobile must normalize to 09123456789');
        assert(normalizeIranianPhone('+98 ٩١٢ ٣٤٥ ٦٧٨٩') === '09123456789', 'Arabic +98 mobile must normalize to 09123456789');
        assert(normalizeIranianPhone('00989123456789') === '09123456789', '0098 mobile must normalize to 09123456789');
        assert(normalizeIranianPhone('9123456789') === '09123456789', '10-digit mobile must normalize to 09123456789');
        assert(normalizeIranianPhone('+98 21 8877 6655') === '02188776655', 'Tehran landline must normalize to 02188776655');

        // Completeness rules
        assert(!isCompletePhoneForLookup('0912').complete, '4-digit prefix 0912 must be rejected as incomplete');
        assert(!isCompletePhoneForLookup('091234567').complete, '9-digit partial mobile must be rejected as incomplete');
        assert(isCompletePhoneForLookup('09123456789').complete, '11-digit mobile must be accepted as complete');
        assert(isCompletePhoneForLookup('02188776655').complete, '11-digit landline must be accepted as complete');
        assert(isCompletePhoneForLookup('88776655').complete, '8-digit local landline must be accepted as complete');

        const patients = [
          { id: 'p1', first_name: 'مریم', last_name: 'احمدی', phone: '۰۹۱۲۳۴۵۶۷۸۹', national_id: '0011223344', notes: '[پرونده: 1001]' },
          { id: 'p2', first_name: 'رضا', last_name: 'کریمی', phone: '+98 912 999 8877', national_id: '0055667788', notes: '[پرونده: 1002]' },
          { id: 'p3', first_name: 'سارا', last_name: 'کریمی', phone: '٠٩١٢٩٩٩٨٨٧٧', national_id: '0099887766', notes: '[پرونده: 1003]' },
        ];

        // Incomplete phone -> zero candidates, zero auto-select
        const inc = resolvePatientPhoneCandidates('۰۹۱۲', patients);
        assert(inc.status === 'incomplete', `Expected incomplete, got ${inc.status}`);
        assert(inc.candidates.length === 0, 'Incomplete phone must return 0 candidates');
        assert(inc.autoSelectedPatient === null, 'Incomplete phone must NEVER auto-select a patient');

        // Exact single match -> requires explicit independent confirmation, NEVER autoSelectedPatient
        const single = resolvePatientPhoneCandidates('+98 912 345 6789', patients);
        assert(
          single.status === 'single_exact_requires_confirmation',
          `Expected single_exact_requires_confirmation, got ${single.status}`
        );
        assert(single.candidates.length === 1 && single.candidates[0].id === 'p1', 'Single exact Persian/English phone must match p1');
        assert(single.autoSelectedPatient === null, 'Even single exact match must NOT auto-select without explicit confirmation');
        assert(single.requiresExplicitConfirmation === true, 'Explicit independent confirmation must be required');

        // Shared family phone -> ambiguous_shared_phone with ALL candidates, zero auto-select
        const shared = resolvePatientPhoneCandidates('09129998877', patients);
        assert(shared.status === 'ambiguous_shared_phone', `Expected ambiguous_shared_phone, got ${shared.status}`);
        assert(shared.candidates.length === 2, 'Shared phone must return both family candidates');
        assert(shared.autoSelectedPatient === null, 'Shared phone must strictly prohibit auto-selection');

        // Non-matching complete phone -> no_match
        const none = resolvePatientPhoneCandidates('09351112233', patients);
        assert(none.status === 'no_match' && none.candidates.length === 0, 'Unknown complete phone must return no_match');

        // Normalized search helper handles Persian/Arabic/English
        assert(matchesNormalizedPhoneSearch('09123456789', '۰۹۱۲۳۴۵'), 'Search helper must match Persian digits');
        assert(matchesNormalizedPhoneSearch('+98 912 345 6789', '٠٩١٢٣٤٥'), 'Search helper must match Arabic digits');
        assert(!matchesNormalizedPhoneSearch('09123456789', '0935'), 'Search helper must reject non-matching numbers');

        const verifier = formatIndependentIdentityVerifier(patients[0]);
        assert(verifier.includes('0011223344') && verifier.includes('1001'), 'Verifier must include national ID and file number');
      }
    )
  );

  results.push(
    await runCase(
      'GE-0036F.01 #5 (TASK 02 / REG-038): Caller ID UI surfaces prohibit hardcoded "0912" prefill, substring auto-matching, and unconfirmed booking',
      () => {
        const overlaySrc = readSource('src/app/overlays/CallerIdAndWorkflowOverlays.tsx');
        assert(!overlaySrc.includes("useState('0912')"), 'CallerIdAndWorkflowOverlays must NOT prefill "0912"');
        assert(
          overlaySrc.includes('resolvePatientPhoneCandidates') &&
            overlaySrc.includes('identityConfirmed') &&
            overlaySrc.includes('overlay_caller_identity_confirm_checkbox'),
          'CallerIdAndWorkflowOverlays must enforce resolvePatientPhoneCandidates + explicit identity confirmation'
        );

        const apptSrc = readSource('src/components/sections/Appointments.tsx');
        assert(
          apptSrc.includes('resolvePatientPhoneCandidates') &&
            !apptSrc.includes('pPhone.includes(clean) || clean.includes(pPhone)'),
          'Appointments.tsx must replace partial substring .find() with resolvePatientPhoneCandidates'
        );

        const subViewsSrc = readSource('src/features/appointments/AppointmentSubViews.tsx');
        assert(
          subViewsSrc.includes('caller_id_incomplete_notice') &&
            subViewsSrc.includes('caller_id_shared_phone_panel') &&
            subViewsSrc.includes('caller_id_identity_confirm_checkbox'),
          'AppointmentCallerIdPanel must render incomplete guard, shared-phone disambiguation, and independent confirmation checkbox'
        );
      }
    )
  );

  results.push(
    await runCase(
      'GE-0036F.01 #6 (TASK 03 / REG-039): DataStateContract strictly separates Loading, Empty, Ready, Partial, Unauthorized, Offline, and Error states',
      () => {
        const expectations: Array<{ status: TableDataStatus; isStale?: boolean; category: string; metricsOk: boolean; emptyOk: boolean }> = [
          { status: 'loading', category: 'loading', metricsOk: false, emptyOk: false },
          { status: 'empty', category: 'empty', metricsOk: true, emptyOk: true },
          { status: 'ready', category: 'ready', metricsOk: true, emptyOk: true },
          { status: 'ready', isStale: true, category: 'partial', metricsOk: false, emptyOk: false },
          { status: 'partial', category: 'partial', metricsOk: false, emptyOk: false },
          { status: 'unauthorized', category: 'unauthorized', metricsOk: false, emptyOk: false },
          { status: 'offline', category: 'offline', metricsOk: false, emptyOk: false },
          { status: 'locked_offline', category: 'offline', metricsOk: false, emptyOk: false },
          { status: 'error', category: 'error', metricsOk: false, emptyOk: false },
          { status: 'timeout', category: 'error', metricsOk: false, emptyOk: false },
          { status: 'migration_required', category: 'error', metricsOk: false, emptyOk: false },
        ];

        for (const ex of expectations) {
          const cat = mapTableStatusToDataState(ex.status, ex.isStale);
          assert(cat === ex.category, `Status ${ex.status} (stale=${Boolean(ex.isStale)}) mapped to ${cat}, expected ${ex.category}`);
          assert(
            isDataAccessibleForMetrics(ex.status, ex.isStale) === ex.metricsOk,
            `isDataAccessibleForMetrics(${ex.status}) expected ${ex.metricsOk}`
          );
          assert(
            shouldRenderTrueEmptyState(ex.status, 0, ex.isStale) === ex.emptyOk,
            `shouldRenderTrueEmptyState(${ex.status}, 0) expected ${ex.emptyOk}`
          );
          assert(
            shouldRenderTrueEmptyState(ex.status, 3, ex.isStale) === false,
            `shouldRenderTrueEmptyState(${ex.status}, 3) must always be false`
          );
        }

        // Fail-closed status combiner priority
        assert(combineTableStatuses(['ready', 'unauthorized', 'empty']) === 'unauthorized', 'unauthorized must override ready/empty');
        assert(combineTableStatuses(['ready', 'partial', 'loading']) === 'partial', 'partial must override loading/ready');
        assert(combineTableStatuses(['ready', 'error', 'offline']) === 'error', 'error must override offline/ready');
        assert(combineTableStatuses(['empty', 'empty']) === 'empty', 'all empty must resolve to empty');
        assert(combineTableStatuses(['ready', 'empty']) === 'ready', 'ready + empty must resolve to ready');

        // Truthful non-accessible copy never claims zero or settled
        for (const blocked of ['loading', 'unauthorized', 'offline', 'locked_offline', 'partial', 'error', 'timeout', 'migration_required'] as TableDataStatus[]) {
          const copy = getNonAccessibleStateCopyFa(blocked, 'حساب‌های مالی');
          assert(copy.titleFa.length > 0 && copy.subtitleFa.length > 0, `Missing Persian copy for ${blocked}`);
          assert(!copy.titleFa.includes('تسویه'), `Blocked state ${blocked} must never claim settled`);
        }
      }
    )
  );

  results.push(
    await runCase(
      'GE-0036F.01 #7 (TASK 03 / REG-039): Appointments, Patients, Finance & Dashboard SmartBrief wire SectionStatusBanner + DataStateContract guards (zero false 0 / false empty / false settled)',
      () => {
        const appts = readSource('src/components/sections/Appointments.tsx');
        const apptsPort = readSource('src/features/appointments/appointmentsApplicationPort.ts');
        assert(
          appts.includes('<SectionStatusBanner') &&
            appts.includes('buildAppointmentsDayViewModel') &&
            appts.includes('UNAVAILABLE_METRIC_SYMBOL') &&
            apptsPort.includes('shouldRenderTrueEmptyState') &&
            apptsPort.includes('getNonAccessibleStateCopyFa'),
          'Appointments.tsx and appointmentsApplicationPort.ts must wire SectionStatusBanner and DataStateContract guards'
        );

        const patients = readSource('src/components/sections/Patients.tsx');
        assert(
          patients.includes('shouldRenderTrueEmptyState') &&
            patients.includes('isDataAccessibleForMetrics') &&
            patients.includes('UNAVAILABLE_METRIC_SYMBOL'),
          'Patients.tsx must gate empty state and chip counts via DataStateContract'
        );

        const finance = readSource('src/components/sections/Finance.tsx');
        assert(
          finance.includes('<SectionStatusBanner') &&
            finance.includes('combineTableStatuses') &&
            finance.includes('dataStatus={debtorsStatus}'),
          'Finance.tsx must aggregate statuses, render SectionStatusBanner, and pass dataStatus to FinanceDebtorsTab'
        );

        const debtors = readSource('src/features/finance/FinanceDebtorsTab.tsx');
        assert(
          debtors.includes('shouldRenderTrueEmptyState') && debtors.includes('dataAccessible={dataAccessible}'),
          'FinanceDebtorsTab must guard settled empty state and summary metrics'
        );

        const debtorsSummary = readSource('src/features/finance/FinanceDebtorsSummaryCard.tsx');
        assert(
          debtorsSummary.includes('dataAccessible') && debtorsSummary.includes('UNAVAILABLE_METRIC_LABEL_FA'),
          'FinanceDebtorsSummaryCard must hide 0 Toman receivables when data is inaccessible'
        );

        const smartBrief = readSource('src/features/dashboard/SmartBrief.tsx');
        const dashboardPage = readSource('src/features/dashboard/DashboardPage.tsx');
        assert(
          smartBrief.includes('appointmentsDataAccessible') &&
            dashboardPage.includes('appointmentsDataAccessible={isDataAccessibleForMetrics('),
          'Dashboard SmartBrief must guard todayApptsCount against inaccessible appointment states'
        );
      }
    )
  );

  results.push(
    await runCase(
      'GE-0036F.01 #8 (TASK 04 / REG-040): Modular Monolith Preflight architecture document & reduced-motion compliance verified',
      () => {
        const preflight = readSource('docs/architecture/GE0036F_MODULAR_MONOLITH_PREFLIGHT.md');
        for (const requiredSection of [
          'Modular Monolith with Versioned Public Contracts',
          'Canonical Module Inventory',
          'Route & Navigation Responsibility Audit',
          'Direct UI-to-Supabase Coupling Audit',
          'NotificationPrivacyContract',
          'PatientIdentityContract',
          'DataStateContract',
          'Data Preservation & Rollback Plan',
        ]) {
          assert(preflight.includes(requiredSection), `Preflight architecture doc missing required section: ${requiredSection}`);
        }

        const favModules = readSource('src/features/dashboard/FavoriteModules.tsx');
        assert(
          favModules.includes('prefers-reduced-motion') && favModules.includes("reducedMotion ? 'auto' : 'smooth'"),
          'FavoriteModules scrollIntoView must respect reduced-motion preference'
        );

        const regRegistry = readSource('docs/engineering/REGRESSION_REGISTRY.md');
        for (const id of ['REG-037', 'REG-038', 'REG-039', 'REG-040']) {
          assert(regRegistry.includes(id), `REGRESSION_REGISTRY.md must document ${id}`);
        }
      }
    )
  );

  return results;
}
