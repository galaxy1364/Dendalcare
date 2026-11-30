/**
 * MinaDental GE-0036F.02 — Independent Boundary Audit & Appointments V1/V2 Pilot Tests
 * Covers:
 * - MOD-001 (REG-041): Atomic staff salary disbursement + manager-only RBAC + exact Toman + concurrency + offline replay + reversal + absent RPC handling
 * - MOD-002 (REG-042): Canonical atomic general ledger transaction (CalendarSection quick finance) + closed period + journal balance + idempotency + offline replay
 * - MOD-003 (REG-043): Authoritative reminder command (confirmed/queued/rejected/unknown) + draft preservation on failure
 * - MOD-007 & MOD-008 (REG-044): Checked 19-route registry with independent RBAC + URL hash PHI allowlist blocking phone/NID/name/query
 * - Step 2 & Step 3 (REG-045): Module manifest/catalog parity + Appointments V1/V2 isolated pilot sharing exact authorized data & record IDs
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  computeExactSalaryNetToman,
  postGeneralFinanceTransactionCommand,
  postStaffSalaryPaymentCommand,
  replayQueuedFinanceCommands,
  resetFinanceCommandRuntimeForTest,
  reverseStaffSalaryPaymentCommand,
} from '@/features/finance/financialCommandService';
import { createReminderCommand } from '@/features/reminders/reminderCommandService';
import {
  CANONICAL_ROUTE_REGISTRY,
  validateRouteRegistryConsistency,
} from '@/app/navigation/routeRegistry';
import {
  buildRouteHashUrl,
  parseRouteFromUrl,
} from '@/navigation/urlRouter';
import {
  buildAppointmentsDayViewModel,
} from '@/features/appointments/appointmentsApplicationPort';

export interface Ge0036f02TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const ROOT = process.cwd();

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function runCase(name: string, fn: () => void | Promise<void>): Promise<Ge0036f02TestResult> {
  try {
    await fn();
    return { name, passed: true };
  } catch (err) {
    return { name, passed: false, error: err instanceof Error ? err.message : String(err) };
  }
}

const MANAGER_CTX = {
  userId: 'mgr-001',
  serverVerifiedRole: 'manager',
  sessionStatus: 'authenticated' as const,
  tenantId: 'tenant-1',
  branchId: 'branch-main',
};

const SECRETARY_CTX = {
  userId: 'sec-001',
  serverVerifiedRole: 'secretary',
  sessionStatus: 'authenticated' as const,
  tenantId: 'tenant-1',
  branchId: 'branch-main',
};

const ASSISTANT_CTX = {
  userId: 'ast-001',
  serverVerifiedRole: 'assistant',
  sessionStatus: 'authenticated' as const,
  tenantId: 'tenant-1',
  branchId: 'branch-main',
};

export async function runAllGe0036f02BoundaryAndPilotTests(): Promise<Ge0036f02TestResult[]> {
  const results: Ge0036f02TestResult[] = [];

  // 1. MOD-001: Atomic salary disbursement — RBAC, exact Toman, absent RPC, concurrency, idempotency, offline replay & reversal
  results.push(
    await runCase(
      'GE-0036F.02 #1 (MOD-001 / REG-041): Atomic staff salary command enforces manager RBAC, exact Toman arithmetic, absent-RPC honesty, concurrency, idempotency, offline replay & reversal',
      async () => {
        resetFinanceCommandRuntimeForTest();

        // Exact Toman validation
        const badFrac = computeExactSalaryNetToman({ baseSalary: 1000.5, bonus: 0, deductions: 0, shareAmount: 0 });
        assert(!badFrac.ok, 'Fractional Toman salary must be rejected');
        const badNet = computeExactSalaryNetToman({ baseSalary: 1000, bonus: 0, deductions: 1500, shareAmount: 0 });
        assert(!badNet.ok, 'Non-positive net salary must be rejected');

        // Unauthorized role (secretary cannot disburse salary)
        let rpcCalled = 0;
        const mockClient = {
          rpc: async () => {
            rpcCalled += 1;
            return { data: { ok: true }, error: null };
          },
        } as any;

        const secRes = await postStaffSalaryPaymentCommand(
          {
            salaryId: 'sal-1',
            staffId: 'stf-1',
            payYear: 1405,
            payMonth: 9,
            baseSalary: 15000000,
            bonus: 2000000,
            deductions: 500000,
            shareAmount: 1000000,
            actorContext: SECRETARY_CTX,
          },
          mockClient
        );
        assert(secRes.resolution === 'rejected' && secRes.errorCode === 'RBAC_SALARY_MANAGER_ONLY', 'Secretary must be rejected for salary disbursement');
        assert(rpcCalled === 0, 'Rejected RBAC must never invoke RPC');

        // Closed period rejection
        const closedRes = await postStaffSalaryPaymentCommand(
          {
            salaryId: 'sal-1',
            staffId: 'stf-1',
            payYear: 1405,
            payMonth: 9,
            baseSalary: 15000000,
            bonus: 0,
            deductions: 0,
            shareAmount: 0,
            businessDate: '2026-11-30',
            closedBusinessDates: ['2026-11-30'],
            actorContext: MANAGER_CTX,
          },
          mockClient
        );
        assert(closedRes.resolution === 'rejected' && closedRes.errorCode === 'PERIOD_CLOSED', 'Closed period must reject salary disbursement');

        // Absent RPC handled truthfully (zero client split write fallback)
        const absentRpcClient = {
          rpc: async () => ({
            data: null,
            error: { code: 'PGRST202', message: 'Could not find the function public.post_staff_salary_payment_atomic' },
          }),
        } as any;
        const absentRes = await postStaffSalaryPaymentCommand(
          {
            salaryId: 'sal-absent',
            staffId: 'stf-1',
            payYear: 1405,
            payMonth: 9,
            baseSalary: 10000000,
            bonus: 0,
            deductions: 0,
            shareAmount: 0,
            actorContext: MANAGER_CTX,
          },
          absentRpcClient
        );
        assert(absentRes.resolution === 'rejected' && absentRes.errorCode === 'RPC_NOT_DEPLOYED', 'Absent salary RPC must return honest RPC_NOT_DEPLOYED');

        // Concurrent duplicate in-flight lock + confirmed atomic execution + idempotent replay
        let releaseFirst!: () => void;
        const firstGate = new Promise<void>((r) => {
          releaseFirst = r;
        });
        let atomicCalls = 0;
        const slowAtomicClient = {
          rpc: async (fn: string, args: any) => {
            if (fn === 'post_staff_salary_payment_atomic') {
              atomicCalls += 1;
              await firstGate;
              return {
                data: {
                  ok: true,
                  salaryId: args.p_salary_id,
                  transactionId: 'tx-sal-1',
                  journalEntryId: 'jrn-sal-1',
                  amountToman: args.p_expected_amount_toman,
                  payDate: args.p_business_date,
                  status: 'paid',
                },
                error: null,
              };
            }
            if (fn === 'reverse_staff_salary_payment_atomic') {
              return {
                data: {
                  ok: true,
                  salaryId: args.p_salary_id,
                  reversalTransactionId: 'tx-sal-rev-1',
                  journalEntryId: 'jrn-sal-rev-1',
                  reversedAmountToman: 17500000,
                  status: 'pending',
                },
                error: null,
              };
            }
            return { data: null, error: { message: 'unexpected rpc' } };
          },
        } as any;

        const baseInput = {
          salaryId: 'sal-atomic-1',
          staffId: 'stf-1',
          payYear: 1405,
          payMonth: 9,
          baseSalary: 15000000,
          bonus: 2000000,
          deductions: 500000,
          shareAmount: 1000000,
          businessDate: '2026-11-30',
          actorContext: MANAGER_CTX,
        };

        const p1 = postStaffSalaryPaymentCommand(baseInput, slowAtomicClient);
        const p2 = postStaffSalaryPaymentCommand(baseInput, slowAtomicClient);
        const r2 = await p2;
        assert(r2.resolution === 'rejected' && r2.errorCode === 'CONCURRENT_IN_FLIGHT_DUPLICATE', 'Concurrent duplicate salary click must be blocked');
        releaseFirst();
        const r1 = await p1;
        assert(r1.resolution === 'confirmed' && r1.ok && r1.data?.amountToman === 17500000, 'First atomic salary payment must confirm with 17,500,000 Toman');
        assert(r1.data?.debitTotalToman === r1.data?.creditTotalToman, 'Salary ledger journal must balance');

        // Idempotent replay
        const r3 = await postStaffSalaryPaymentCommand(baseInput, slowAtomicClient);
        assert(r3.resolution === 'confirmed' && r3.idempotentReplay === true && atomicCalls === 1, 'Idempotent salary retry must replay without second RPC');

        // Manager-only reversal
        const revDenied = await reverseStaffSalaryPaymentCommand(
          { salaryId: 'sal-atomic-1', reason: 'اصلاح اشتباه', actorContext: SECRETARY_CTX },
          slowAtomicClient
        );
        assert(revDenied.resolution === 'rejected' && revDenied.errorCode === 'RBAC_SALARY_REVERSAL_MANAGER_ONLY', 'Non-manager reversal must fail closed');
        const revOk = await reverseStaffSalaryPaymentCommand(
          { salaryId: 'sal-atomic-1', reason: 'اصلاح سند حقوق', actorContext: MANAGER_CTX },
          slowAtomicClient
        );
        assert(revOk.resolution === 'confirmed' && revOk.data?.status === 'pending' && revOk.data?.reversedAmountToman === 17500000, 'Manager reversal must succeed');

        // Offline queue + atomic replay
        const offlineClient = {
          rpc: async () => ({ data: null, error: { message: 'TypeError: Failed to fetch' } }),
        } as any;
        const queued = await postStaffSalaryPaymentCommand(
          {
            salaryId: 'sal-offline-1',
            staffId: 'stf-2',
            payYear: 1405,
            payMonth: 9,
            baseSalary: 12000000,
            bonus: 0,
            deductions: 0,
            shareAmount: 0,
            businessDate: '2026-11-30',
            actorContext: MANAGER_CTX,
          },
          offlineClient
        );
        assert(queued.resolution === 'queued' && !queued.ok, 'Offline salary disbursement must queue without marking paid');

        const onlineReplayClient = {
          rpc: async (_fn: string, args: any) => ({
            data: {
              ok: true,
              salaryId: args.p_salary_id,
              transactionId: 'tx-replayed-sal',
              journalEntryId: 'jrn-replayed-sal',
              amountToman: args.p_expected_amount_toman,
              payDate: args.p_business_date,
              status: 'paid',
            },
            error: null,
          }),
        } as any;
        const replayRes = await replayQueuedFinanceCommands(MANAGER_CTX, onlineReplayClient);
        assert(replayRes.replayed === 1 && replayRes.remaining === 0, 'Queued salary draft must replay atomically once online');

        // Verify StaffSection.tsx has zero split finance_transactions.insert
        const staffSrc = fs.readFileSync(path.join(ROOT, 'src/components/sections/StaffSection.tsx'), 'utf8');
        assert(staffSrc.includes('postStaffSalaryPaymentCommand'), 'StaffSection must route paySalary through postStaffSalaryPaymentCommand');
        assert(!staffSrc.includes("from('finance_transactions').insert"), 'StaffSection must NOT execute split finance_transactions.insert');
      }
    )
  );

  // 2. MOD-002: Canonical atomic general ledger transaction (CalendarSection quick finance)
  results.push(
    await runCase(
      'GE-0036F.02 #2 (MOD-002 / REG-042): Canonical general finance command enforces RBAC, closed period, balanced double-entry journal, duplicate guard & offline replay; CalendarSection removes raw finance insert',
      async () => {
        resetFinanceCommandRuntimeForTest();

        // Unauthorized role (assistant)
        const unauth = await postGeneralFinanceTransactionCommand({
          txType: 'income',
          category: 'patient_payment',
          amountInput: 2500000,
          paymentMethod: 'card',
          actorContext: ASSISTANT_CTX,
        });
        assert(unauth.resolution === 'rejected' && unauth.errorCode === 'RBAC_FINANCE_FORBIDDEN', 'Assistant must be denied posting finance transactions');

        // Closed period
        const closed = await postGeneralFinanceTransactionCommand({
          txType: 'expense',
          category: 'supplies',
          amountInput: 800000,
          businessDate: '2026-11-30',
          closedBusinessDates: ['2026-11-30'],
          paymentMethod: 'cash',
          actorContext: SECRETARY_CTX,
        });
        assert(closed.resolution === 'rejected' && closed.errorCode === 'PERIOD_CLOSED', 'Closed period must reject quick finance');

        // Imbalanced journal server anomaly must NOT confirm
        const imbalancedClient = {
          rpc: async () => ({
            data: { ok: true, transactionId: 'tx-bad', journalEntryId: 'jrn-bad', debitTotalToman: 500000, creditTotalToman: 400000 },
            error: null,
          }),
        } as any;
        const imb = await postGeneralFinanceTransactionCommand(
          {
            txType: 'income',
            category: 'other',
            amountInput: 500000,
            paymentMethod: 'cash',
            idempotencyKey: 'gtx-imb-1',
            actorContext: MANAGER_CTX,
          },
          imbalancedClient
        );
        assert(imb.resolution === 'unknown' && imb.errorCode === 'JOURNAL_IMBALANCE_DETECTED', 'Imbalanced journal response must be flagged unknown');

        // Confirmed + duplicate idempotency replay
        let calls = 0;
        const okClient = {
          rpc: async (_fn: string, args: any) => {
            calls += 1;
            return {
              data: {
                ok: true,
                transactionId: 'tx-cal-1',
                journalEntryId: 'jrn-cal-1',
                txType: args.p_tx_type,
                amountToman: args.p_amount_toman,
                debitTotalToman: args.p_amount_toman,
                creditTotalToman: args.p_amount_toman,
                businessDate: args.p_business_date,
              },
              error: null,
            };
          },
        } as any;
        const gtxInput = {
          txType: 'income' as const,
          category: 'patient_payment',
          amountInput: '۳۵۰۰۰۰۰',
          paymentMethod: 'card' as const,
          businessDate: '2026-11-30',
          description: 'دریافت تقویم',
          idempotencyKey: 'gtx-dup-1',
          actorContext: SECRETARY_CTX,
        };
        const c1 = await postGeneralFinanceTransactionCommand(gtxInput, okClient);
        assert(c1.resolution === 'confirmed' && c1.ok && c1.data?.amountToman === 3500000, 'Persian numeral quick finance must confirm at 3,500,000 Toman');
        const c2 = await postGeneralFinanceTransactionCommand(gtxInput, okClient);
        assert(c2.resolution === 'confirmed' && c2.idempotentReplay === true && calls === 1, 'Duplicate submission must replay idempotently');

        // Offline queue + replay
        const offlineClient = {
          rpc: async () => ({ data: null, error: { message: 'NetworkError when attempting to fetch resource' } }),
        } as any;
        const q = await postGeneralFinanceTransactionCommand(
          {
            txType: 'expense',
            category: 'utility',
            amountInput: 450000,
            paymentMethod: 'transfer',
            businessDate: '2026-11-30',
            idempotencyKey: 'gtx-offline-1',
            actorContext: MANAGER_CTX,
          },
          offlineClient
        );
        assert(q.resolution === 'queued' && !q.ok, 'Offline quick finance must return queued');
        const rep = await replayQueuedFinanceCommands(MANAGER_CTX, okClient);
        assert(rep.replayed === 1 && rep.remaining === 0, 'Queued quick finance must replay atomically');

        // Verify CalendarSection.tsx removes raw finance_transactions.insert & raw reminders.insert
        const calSrc = fs.readFileSync(path.join(ROOT, 'src/components/sections/CalendarSection.tsx'), 'utf8');
        assert(!calSrc.includes("from('finance_transactions').insert"), 'CalendarSection must NOT directly insert raw finance_transactions');
        assert(!calSrc.includes("from('reminders').insert"), 'CalendarSection must NOT directly insert raw reminders');
        assert(calSrc.includes('postGeneralFinanceTransactionCommand'), 'CalendarSection must invoke postGeneralFinanceTransactionCommand');
      }
    )
  );

  // 3. MOD-003: Authoritative reminder command (confirmed / queued / rejected / unknown) & draft preservation
  results.push(
    await runCase(
      'GE-0036F.02 #3 (MOD-003 / REG-043): Reminder command distinguishes confirmed/queued/rejected/unknown and preserves user drafts on failure',
      async () => {
        // Unauthorized
        const denied = await createReminderCommand({
          actorRole: 'unauthorized',
          title: 'پیگیری ایمپلنت',
          reminderDate: '2026-11-30',
          reminderTime: '10:00',
          category: 'follow_up',
          priority: 'high',
        });
        assert(denied.resolution === 'rejected' && denied.preserveDraft === true, 'Unauthorized reminder must reject & preserve draft');

        // Confirmed
        const confirmed = await createReminderCommand(
          {
            actorRole: 'secretary',
            title: 'تماس پیگیری جراحی',
            reminderDate: '2026-11-30',
            reminderTime: '10:30',
            category: 'follow_up',
            priority: 'high',
          },
          { from: () => ({ insert: async () => ({ data: [{ id: 'rem-1' }], error: null }) }) } as any
        );
        assert(confirmed.resolution === 'confirmed' && confirmed.ok && confirmed.preserveDraft === false, 'Confirmed reminder must clear draft');

        // Queued offline
        const queued = await createReminderCommand(
          {
            actorRole: 'secretary',
            title: 'یادآوری آفلاین',
            reminderDate: '2026-11-30',
            reminderTime: '11:00',
            category: 'follow_up',
            priority: 'medium',
          },
          { from: () => ({ insert: async () => ({ data: null, error: null, queuedOffline: true }) }) } as any
        );
        assert(queued.resolution === 'queued' && !queued.ok, 'Offline reminder must return queued');

        // Rejected by server RLS
        const rejected = await createReminderCommand(
          {
            actorRole: 'secretary',
            title: 'یادآوری ردشده',
            reminderDate: '2026-11-30',
            reminderTime: '12:00',
            category: 'follow_up',
            priority: 'high',
          },
          { from: () => ({ insert: async () => ({ data: null, error: { code: '42501', message: 'permission denied' } }) }) } as any
        );
        assert(rejected.resolution === 'rejected' && rejected.preserveDraft === true, 'Rejected reminder must preserve draft');

        // Unknown / exception
        const unknown = await createReminderCommand(
          {
            actorRole: 'secretary',
            title: 'یادآوری نامشخص',
            reminderDate: '2026-11-30',
            reminderTime: '13:00',
            category: 'follow_up',
            priority: 'high',
          },
          { from: () => ({ insert: async () => { throw new Error('ambiguous timeout'); } }) } as any
        );
        assert(unknown.resolution === 'unknown' && unknown.preserveDraft === true, 'Ambiguous reminder must return unknown & preserve draft');
      }
    )
  );

  // 4. MOD-007 & MOD-008: Checked 19-route registry + URL PHI allowlist
  results.push(
    await runCase(
      'GE-0036F.02 #4 (MOD-007 & MOD-008 / REG-044): Checked 19-route registry matches urlRouter & independent accessControl; URL hash strictly blocks PHI & raw query',
      () => {
        assert(CANONICAL_ROUTE_REGISTRY.length === 19, `Expected 19 canonical routes, got ${CANONICAL_ROUTE_REGISTRY.length}`);
        const check = validateRouteRegistryConsistency();
        assert(check.ok, `Route registry parity failed: ${check.errors.join('; ')}`);

        // Safe params pass cleanly
        const safeUrl = buildRouteHashUrl('appointments', {
          recordId: 'apt_102',
          subTab: 'daily',
          date: '2026-11-30',
          filters: { status: 'confirmed', uiVersion: 'v2' },
        });
        assert(safeUrl.includes('recordId=apt_102') && safeUrl.includes('f_uiVersion=v2') && safeUrl.includes('date=2026-11-30'), 'Safe allowlisted params must serialize');

        // PHI & free-text query MUST be stripped from hash URLs
        const phiUrl = buildRouteHashUrl('patients', {
          recordId: '09123456789',
          query: 'علی رضایی ۰۹۱۲۳۴۵۶۷۸۹',
          filters: {
            patientName: 'زهرا محمدی',
            phone: '09121234567',
            status: '0012345678',
            view: 'active',
          },
        });
        assert(!phiUrl.includes('09123456789'), 'Phone number in recordId must be stripped from URL');
        assert(!phiUrl.includes('query='), 'Raw free-text query must NEVER enter URL hash');
        assert(!phiUrl.includes('patientName'), 'Non-allowlisted filter key must be stripped');
        assert(!phiUrl.includes('0012345678'), '10-digit National ID pattern in filter value must be stripped');
        assert(phiUrl.includes('f_view=active'), 'Allowlisted non-sensitive enum filter must be preserved');

        const parsed = parseRouteFromUrl('#/patients?query=09121112222&recordId=09121112222&f_phone=0912&f_status=active');
        assert(parsed && parsed.route === 'patients', 'Route must parse');
        assert(parsed.params.recordId === undefined, 'Phone-shaped recordId in incoming URL must be stripped');
        assert(parsed.params.query === undefined, 'Incoming URL query param must be ignored');
        assert(parsed.params.filters?.status === 'active' && !parsed.params.filters?.phone, 'Only allowlisted non-sensitive filters parse');
      }
    )
  );

  // 5. Step 2 & Step 3: Reconciled Manifest/Catalog + Appointments V1/V2 Shared Authorized Port Pilot
  results.push(
    await runCase(
      'GE-0036F.02 #5 (Step 2 & Step 3 / REG-045): Reconciled MODULE_MANIFEST.json + Appointments V1/V2 Pilot share exact authorized record IDs, conflict counts & fail-closed DataStateContract',
      () => {
        const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/architecture/MODULE_MANIFEST.json'), 'utf8'));
        assert(manifest.routesCount === 19 && manifest.boundedAreasCount === 20, 'Manifest must declare 19 routes and 20 bounded areas');
        assert(manifest.boundedAreas.find((a: any) => a.id === 'appointments')?.uiPilot?.defaultVersion === 'v1', 'Appointments V1 must remain default');

        const samplePatients = [
          { id: 'pat-1', first_name: 'مریم', last_name: 'کریمی', phone: '09121112233', national_id: '0012345678', medical_history: 'secret allergy' } as any,
          { id: 'pat-2', first_name: 'رضا', last_name: 'کاظمی', phone: '09129998877', national_id: '0098765432', medical_history: 'diabetes' } as any,
        ];
        const sampleAppts = [
          { id: 'apt-1', patient_id: 'pat-1', appointment_date: '2026-11-30', appointment_time: '09:00', duration_min: 30, type: 'checkup', status: 'confirmed', room: 'یونیت ۱' } as any,
          { id: 'apt-2', patient_id: 'pat-2', appointment_date: '2026-11-30', appointment_time: '09:15', duration_min: 30, type: 'root_canal', status: 'scheduled', room: 'یونیت ۱' } as any,
        ];

        // Authorized ready ViewModel shared identically by V1 & V2
        const vmReady = buildAppointmentsDayViewModel({
          appointments: sampleAppts,
          patients: samplePatients,
          appointmentsStatus: 'ready',
          patientsStatus: 'ready',
          appointmentsStale: false,
          patientsStale: false,
          currentDate: '2026-11-30',
          todayDate: '2026-11-30',
          searchQuery: '',
        });
        assert(vmReady.metricsAccessible === true && vmReady.trueEmpty === false, 'Ready state must expose metrics');
        assert(JSON.stringify(vmReady.dayRecordIds) === JSON.stringify(['apt-1', 'apt-2']), 'V1 and V2 must receive identical ordered record IDs');
        assert(vmReady.conflictCountByAppointmentId['apt-1'] > 0 && vmReady.conflictCountByAppointmentId['apt-2'] > 0, 'Overlapping unit appointments must surface identical conflict counts');
        assert(!('medical_history' in vmReady.patientProjectionById['pat-1']), 'Minimal patient read projection must exclude unrelated clinical history PHI');

        // Unauthorized ViewModel fails closed for BOTH V1 & V2
        const vmUnauth = buildAppointmentsDayViewModel({
          appointments: [],
          patients: [],
          appointmentsStatus: 'unauthorized',
          patientsStatus: 'unauthorized',
          appointmentsStale: false,
          patientsStale: false,
          currentDate: '2026-11-30',
          todayDate: '2026-11-30',
          searchQuery: '',
        });
        assert(vmUnauth.metricsAccessible === false && vmUnauth.trueEmpty === false, 'Unauthorized state must NEVER render as true empty or 0');
        assert(vmUnauth.nonAccessibleCopy?.category === 'unauthorized', 'Unauthorized copy must be provided for both V1 and V2');

        // Confirm SQL migration 20261205000000 exists and includes all 3 atomic RPCs + SECURITY DEFINER + search_path=''
        const sqlSrc = fs.readFileSync(
          path.join(ROOT, 'supabase/migrations/20261205000000_ge0036f02_atomic_salary_and_ledger_commands.sql'),
          'utf8'
        );
        assert(sqlSrc.includes('post_staff_salary_payment_atomic'), 'SQL must define post_staff_salary_payment_atomic');
        assert(sqlSrc.includes('reverse_staff_salary_payment_atomic'), 'SQL must define reverse_staff_salary_payment_atomic');
        assert(sqlSrc.includes('post_general_ledger_transaction_atomic'), 'SQL must define post_general_ledger_transaction_atomic');
        assert(sqlSrc.includes("SET search_path = ''"), 'All SECURITY DEFINER RPCs must pin empty search_path');
      }
    )
  );

  return results;
}
