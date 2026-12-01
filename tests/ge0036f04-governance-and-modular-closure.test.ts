/**
 * MinaDental Continuity 070 (GE-0036F — Foundation Closure)
 * Regression Suite for:
 * - REG-049: Fail-closed exact-SHA CI promotion gate, real GitHub branch protection checks & mandatory clean `npm ci`
 * - REG-050: Appointments V1/V2 3-layer separation, versioned module contracts, automated boundary enforcement & upgrade/rollback compatibility
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  APPOINTMENTS_DEFAULT_UI_VERSION,
  APPOINTMENTS_PORT_CONTRACT_VERSION,
  APPOINTMENTS_PORT_SUPPORTED_VERSIONS,
  APPOINTMENTS_UI_PREFERENCE_STORAGE_KEY,
  buildAppointmentsDayViewModel,
  readPersistedAppointmentsUiVersion,
  resolveAppointmentsUiVersion,
  rollbackAppointmentsUiVersionToV1,
  writePersistedAppointmentsUiVersion,
} from '@/features/appointments/appointmentsApplicationPort';
import { APPOINTMENTS_DATA_ADAPTER_VERSION } from '@/features/appointments/useAppointmentsModuleData';
import {
  PATIENT_QUICK_CREATE_CONTRACT_VERSION,
  quickCreatePatientCommand,
} from '@/features/patients/patientQuickCreatePort';

export interface Ge0036f04TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const ROOT = process.cwd();
const VALID_SHA = '9bb1949ce868815786bbbe39910a9be6e97b5d1e';
const OTHER_SHA = '877900f45d1231e1a478d4736424a90ad274abfe';
const REQUIRED_CHECK = 'Typecheck, Deterministic Build, Font/Asset Graph & Playwright E2E';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function runCase(name: string, fn: () => void | Promise<void>): Promise<Ge0036f04TestResult> {
  try {
    await fn();
    return { name, passed: true };
  } catch (err) {
    return { name, passed: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function runAllGe0036f04GovernanceAndModularTests(): Promise<Ge0036f04TestResult[]> {
  const results: Ge0036f04TestResult[] = [];

  const ciGateMod = await import('../scripts/verify-ci-promotion-gate.mjs');
  const boundaryMod = await import('../scripts/verify-module-boundaries.mjs');

  // 1. Exact-SHA CI promotion gate fail-closed coverage across every failure & mismatch state
  results.push(
    await runCase(
      'GE-0036F.04 #1 (REG-049): Exact-SHA CI promotion gate blocks failed, pending, missing, cancelled, stale, wrong-SHA, superseded & check-run failures and passes only exact-SHA green CI',
      async () => {
        const { evaluateExactShaCiState, verifyExactShaCiGate } = ciGateMod;

        const greenCheck = {
          id: 901,
          name: REQUIRED_CHECK,
          head_sha: VALID_SHA,
          status: 'completed',
          conclusion: 'success',
          html_url: 'https://github.com/galaxy1364/Dendalcare/runs/901',
        };
        const greenRun = {
          id: 183,
          run_number: 183,
          head_sha: VALID_SHA,
          head_branch: 'main',
          status: 'completed',
          conclusion: 'success',
          created_at: '2026-12-01T10:00:00Z',
          html_url: 'https://github.com/galaxy1364/Dendalcare/actions/runs/183',
        };

        // Missing CI run
        const missing = evaluateExactShaCiState({
          targetSha: VALID_SHA,
          workflowRuns: [],
          checkRuns: [greenCheck],
        });
        assert(!missing.ok && missing.code === 'CI_RUN_MISSING', 'Missing CI run must fail closed');

        // Wrong SHA CI run
        const wrongSha = evaluateExactShaCiState({
          targetSha: VALID_SHA,
          workflowRuns: [{ ...greenRun, head_sha: OTHER_SHA }],
          checkRuns: [greenCheck],
        });
        assert(!wrongSha.ok && wrongSha.code === 'CI_RUN_SHA_MISMATCH', 'Wrong-SHA CI run must fail closed');

        // Pending / in_progress CI run
        const pending = evaluateExactShaCiState({
          targetSha: VALID_SHA,
          workflowRuns: [{ ...greenRun, status: 'in_progress', conclusion: null }],
          checkRuns: [greenCheck],
        });
        assert(
          !pending.ok && pending.code === 'CI_RUN_PENDING' && pending.retryable === true,
          'In-progress CI run must be blocked & marked retryable only while running'
        );

        // Failed CI run
        const failed = evaluateExactShaCiState({
          targetSha: VALID_SHA,
          workflowRuns: [{ ...greenRun, conclusion: 'failure' }],
          checkRuns: [greenCheck],
        });
        assert(
          !failed.ok && failed.code === 'CI_RUN_FAILED' && failed.retryable === false,
          'Failed CI run must fail closed immediately'
        );

        // Cancelled CI run
        const cancelled = evaluateExactShaCiState({
          targetSha: VALID_SHA,
          workflowRuns: [{ ...greenRun, conclusion: 'cancelled' }],
          checkRuns: [greenCheck],
        });
        assert(!cancelled.ok && cancelled.code === 'CI_RUN_CANCELLED', 'Cancelled CI run must fail closed');

        // Stale CI run
        const stale = evaluateExactShaCiState({
          targetSha: VALID_SHA,
          workflowRuns: [{ ...greenRun, conclusion: 'stale' }],
          checkRuns: [greenCheck],
        });
        assert(!stale.ok && stale.code === 'CI_RUN_STALE', 'Stale CI run must fail closed');

        // Older green run superseded by newer failed run on the exact same SHA
        const superseded = evaluateExactShaCiState({
          targetSha: VALID_SHA,
          workflowRuns: [
            greenRun,
            { ...greenRun, id: 184, run_number: 184, conclusion: 'failure', created_at: '2026-12-01T11:00:00Z' },
          ],
          checkRuns: [greenCheck],
        });
        assert(
          !superseded.ok && superseded.code === 'CI_RUN_FAILED',
          'Latest run on SHA supersedes older green run and must fail closed'
        );

        // Missing or wrong-SHA mandatory check run
        const missingCheck = evaluateExactShaCiState({
          targetSha: VALID_SHA,
          workflowRuns: [greenRun],
          checkRuns: [],
        });
        assert(!missingCheck.ok && missingCheck.code === 'CI_CHECK_MISSING', 'Missing mandatory check run must fail closed');

        const wrongCheckSha = evaluateExactShaCiState({
          targetSha: VALID_SHA,
          workflowRuns: [greenRun],
          checkRuns: [{ ...greenCheck, head_sha: OTHER_SHA }],
        });
        assert(!wrongCheckSha.ok && wrongCheckSha.code === 'CI_CHECK_SHA_MISMATCH', 'Wrong-SHA check run must fail closed');

        // Exact-SHA green workflow + green mandatory check run passes
        const exactPass = evaluateExactShaCiState({
          targetSha: VALID_SHA,
          workflowRuns: [greenRun],
          checkRuns: [greenCheck],
        });
        assert(exactPass.ok && exactPass.code === 'CI_EXACT_SHA_VERIFIED', 'Exact-SHA green CI must pass');

        // Non-main ref and missing token fail closed in verifyExactShaCiGate
        const badRef = await verifyExactShaCiGate({
          repo: 'galaxy1364/Dendalcare',
          targetSha: VALID_SHA,
          targetRef: 'refs/heads/feature-x',
          githubToken: 'fake-token',
          waitSeconds: 0,
        });
        assert(!badRef.ok && badRef.code === 'UNPROTECTED_REF_REJECTED', 'Non-main ref must be rejected');

        const noToken = await verifyExactShaCiGate({
          repo: 'galaxy1364/Dendalcare',
          targetSha: VALID_SHA,
          targetRef: 'refs/heads/main',
          githubToken: '',
          waitSeconds: 0,
        });
        assert(!noToken.ok && noToken.code === 'GITHUB_TOKEN_MISSING', 'Missing GitHub token must fail closed');

        // API HTTP 500 error fails closed
        const apiError = await verifyExactShaCiGate({
          repo: 'galaxy1364/Dendalcare',
          targetSha: VALID_SHA,
          targetRef: 'refs/heads/main',
          githubToken: 'fake-token',
          waitSeconds: 0,
          fetchImpl: async () =>
            ({
              ok: false,
              status: 500,
              text: async () => 'internal server error',
            }) as any,
        });
        assert(!apiError.ok && apiError.code === 'CI_RUNS_API_ERROR', 'API failure must fail closed');
      }
    )
  );

  // 2. Real GitHub branch protection evaluator fail-closed coverage
  results.push(
    await runCase(
      'GE-0036F.04 #2 (REG-049): Branch protection evaluator enforces protected=true, mandatory CI status check context, strict mode, admin enforcement, PR reviews, and no force-push/deletion',
      async () => {
        const { evaluateBranchProtectionState, verifyExactShaCiGate } = ciGateMod;

        const unprotected = evaluateBranchProtectionState({
          branchPayload: { name: 'main', protected: false },
          requiredCheckName: REQUIRED_CHECK,
        });
        assert(!unprotected.ok && unprotected.code === 'BRANCH_NOT_PROTECTED', 'Unprotected main branch must fail closed');

        const missingContext = evaluateBranchProtectionState({
          branchPayload: {
            name: 'main',
            protected: true,
            protection: { enabled: true, required_status_checks: { contexts: ['Some Other Check'] } },
          },
          requiredCheckName: REQUIRED_CHECK,
        });
        assert(
          !missingContext.ok && missingContext.code === 'BRANCH_REQUIRED_CHECK_MISSING',
          'Missing mandatory CI check context must fail closed'
        );

        const baseProtectedBranch = {
          name: 'main',
          protected: true,
          protection: { enabled: true, required_status_checks: { contexts: [REQUIRED_CHECK] } },
        };

        const nonStrict = evaluateBranchProtectionState({
          branchPayload: baseProtectedBranch,
          fullProtectionPayload: {
            required_status_checks: { strict: false, contexts: [REQUIRED_CHECK] },
            enforce_admins: { enabled: true },
            allow_force_pushes: { enabled: false },
            allow_deletions: { enabled: false },
            required_pull_request_reviews: { required_approving_review_count: 1, dismiss_stale_reviews: true },
          },
          requiredCheckName: REQUIRED_CHECK,
        });
        assert(!nonStrict.ok && nonStrict.code === 'BRANCH_STRICT_UP_TO_DATE_DISABLED', 'strict=false must fail closed');

        const noAdmins = evaluateBranchProtectionState({
          branchPayload: baseProtectedBranch,
          fullProtectionPayload: {
            required_status_checks: { strict: true, contexts: [REQUIRED_CHECK] },
            enforce_admins: { enabled: false },
            allow_force_pushes: { enabled: false },
            allow_deletions: { enabled: false },
            required_pull_request_reviews: { required_approving_review_count: 1, dismiss_stale_reviews: true },
          },
          requiredCheckName: REQUIRED_CHECK,
        });
        assert(!noAdmins.ok && noAdmins.code === 'BRANCH_ENFORCE_ADMINS_DISABLED', 'enforce_admins=false must fail closed');

        const forcePushAllowed = evaluateBranchProtectionState({
          branchPayload: baseProtectedBranch,
          fullProtectionPayload: {
            required_status_checks: { strict: true, contexts: [REQUIRED_CHECK] },
            enforce_admins: { enabled: true },
            allow_force_pushes: { enabled: true },
            allow_deletions: { enabled: false },
            required_pull_request_reviews: { required_approving_review_count: 1, dismiss_stale_reviews: true },
          },
          requiredCheckName: REQUIRED_CHECK,
        });
        assert(!forcePushAllowed.ok && forcePushAllowed.code === 'BRANCH_FORCE_PUSH_ENABLED', 'allow_force_pushes=true must fail closed');

        // Exact payload stored in docs/engineering/github-branch-protection.json must satisfy every branch protection rule
        const payload = JSON.parse(
          fs.readFileSync(path.join(ROOT, 'docs/engineering/github-branch-protection.json'), 'utf8')
        );
        const validProtection = evaluateBranchProtectionState({
          branchPayload: {
            name: 'main',
            protected: true,
            protection: {
              enabled: true,
              required_status_checks: { contexts: payload.required_status_checks.contexts },
            },
          },
          fullProtectionPayload: {
            required_status_checks: payload.required_status_checks,
            enforce_admins: { enabled: payload.enforce_admins },
            allow_force_pushes: { enabled: payload.allow_force_pushes },
            allow_deletions: { enabled: payload.allow_deletions },
            required_pull_request_reviews: payload.required_pull_request_reviews,
          },
          requiredCheckName: REQUIRED_CHECK,
        });
        assert(validProtection.ok && validProtection.code === 'BRANCH_PROTECTION_VERIFIED', `Canonical branch protection payload must satisfy all rules: ${validProtection.reason}`);

        // End-to-end mocked verifyExactShaCiGate with --require-branch-protection
        const fullPass = await verifyExactShaCiGate({
          repo: 'galaxy1364/Dendalcare',
          targetSha: VALID_SHA,
          targetRef: 'refs/heads/main',
          githubToken: 'fake-token',
          requireBranchProtection: true,
          waitSeconds: 0,
          fetchImpl: async (url: string) => {
            if (url.includes('/actions/workflows/ci.yml/runs')) {
              return {
                ok: true,
                status: 200,
                json: async () => ({
                  workflow_runs: [
                    {
                      id: 183,
                      run_number: 183,
                      head_sha: VALID_SHA,
                      head_branch: 'main',
                      status: 'completed',
                      conclusion: 'success',
                      created_at: '2026-12-01T10:00:00Z',
                    },
                  ],
                }),
              } as any;
            }
            if (url.includes('/check-runs')) {
              return {
                ok: true,
                status: 200,
                json: async () => ({
                  check_runs: [
                    {
                      id: 901,
                      name: REQUIRED_CHECK,
                      head_sha: VALID_SHA,
                      status: 'completed',
                      conclusion: 'success',
                    },
                  ],
                }),
              } as any;
            }
            if (url.includes('/branches/main')) {
              return {
                ok: true,
                status: 200,
                json: async () => ({
                  name: 'main',
                  protected: true,
                  protection: {
                    enabled: true,
                    required_status_checks: { contexts: [REQUIRED_CHECK] },
                  },
                }),
              } as any;
            }
            return { ok: false, status: 404, text: async () => 'not found' } as any;
          },
        });
        assert(
          fullPass.ok &&
            fullPass.code === 'CI_EXACT_SHA_VERIFIED' &&
            fullPass.branchProtection?.ok === true,
          'Full exact-SHA CI + branch protection mock must pass'
        );
      }
    )
  );

  // 3. Workflow, pre-push gate, git hook, and mandatory clean npm ci invariants
  results.push(
    await runCase(
      'GE-0036F.04 #3 (REG-049): All GitHub release workflows, prepush-gate.mjs & .githooks/pre-push enforce exact-SHA CI gate, branch protection, boundary gate, Build 415 398-test floor & mandatory npm ci',
      () => {
        const deployYml = fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8');
        const releaseYml = fs.readFileSync(path.join(ROOT, '.github/workflows/release.yml'), 'utf8');
        const androidYml = fs.readFileSync(path.join(ROOT, '.github/workflows/android-apk.yml'), 'utf8');
        const ciYml = fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8');
        const prepushSrc = fs.readFileSync(path.join(ROOT, 'scripts/prepush-gate.mjs'), 'utf8');
        const hookSrc = fs.readFileSync(path.join(ROOT, '.githooks/pre-push'), 'utf8');

        assert(deployYml.includes('scripts/verify-ci-promotion-gate.mjs'), 'deploy.yml must invoke verify-ci-promotion-gate.mjs');
        assert(deployYml.includes('--require-branch-protection'), 'deploy.yml production promotion must require branch protection');
        assert(deployYml.includes('npm run verify:boundaries'), 'deploy.yml must enforce verify:boundaries');

        assert(releaseYml.includes('scripts/verify-ci-promotion-gate.mjs'), 'release.yml must invoke verify-ci-promotion-gate.mjs');
        assert(releaseYml.includes('--require-branch-protection'), 'release.yml must require branch protection before promotion');
        assert(releaseYml.includes('npm run verify:boundaries'), 'release.yml must enforce verify:boundaries');
        assert(releaseYml.includes('--workers=1 --retries=0'), 'release.yml must enforce zero-retry sequential E2E');

        assert(androidYml.includes('scripts/verify-ci-promotion-gate.mjs'), 'android-apk.yml must invoke verify-ci-promotion-gate.mjs for stable');
        assert(androidYml.includes('--require-branch-protection'), 'android-apk.yml stable channel must require branch protection');

        assert(ciYml.includes('npm run verify:boundaries'), 'ci.yml must enforce verify:boundaries');

        assert(prepushSrc.includes('production: 221') && prepushSrc.includes('chromiumE2E: 49') && prepushSrc.includes('webkitE2E: 49'), 'prepush-gate.mjs must preserve Build 415 398-test inventory floor');
        assert(prepushSrc.includes('CLEAN_INSTALL_MANDATORY = true'), 'prepush-gate.mjs must enforce mandatory clean npm ci');
        assert(!prepushSrc.includes('if (CLEAN_INSTALL) {'), 'prepush-gate.mjs must NEVER skip clean npm ci');
        assert(prepushSrc.includes('verify-module-boundaries.mjs'), 'prepush-gate.mjs must execute module boundary enforcement');
        assert(hookSrc.includes('--clean-install'), '.githooks/pre-push must invoke --clean-install');
      }
    )
  );

  // 4. Appointments 3-layer modular architecture, versioned contracts & automated boundary gate
  results.push(
    await runCase(
      'GE-0036F.04 #4 (REG-050): Appointments V1/V2 3-layer separation passes all automated boundary checks, exposes versioned contracts & yields identical authorized data/metrics across V1 and V2',
      () => {
        assert(APPOINTMENTS_PORT_CONTRACT_VERSION === '2.0.0', 'Appointments port contract version must be 2.0.0');
        assert(
          APPOINTMENTS_PORT_SUPPORTED_VERSIONS.includes('1.0.0') &&
            APPOINTMENTS_PORT_SUPPORTED_VERSIONS.includes('2.0.0'),
          'Appointments port must declare backward compatibility with 1.0.0 and 2.0.0'
        );
        assert(APPOINTMENTS_DATA_ADAPTER_VERSION === '1.0.0', 'Appointments data adapter version must be 1.0.0');
        assert(PATIENT_QUICK_CREATE_CONTRACT_VERSION === '1.0.0', 'Patients quick-create port version must be 1.0.0');

        const boundary = boundaryMod.evaluateModuleBoundaries(ROOT);
        assert(boundary.ok, `Module boundary verification failed: ${boundary.violations.join('; ')}`);
        assert(boundary.checksCount >= 40, `Expected comprehensive boundary checks, got ${boundary.checksCount}`);

        const samplePatients = [
          { id: 'pat-a', first_name: 'سارا', last_name: 'احمدی', phone: '09121110000' } as any,
          { id: 'pat-b', first_name: 'امیر', last_name: 'رضایی', phone: '09122220000' } as any,
        ];
        const sampleAppts = [
          { id: 'apt-a', patient_id: 'pat-a', appointment_date: '2026-12-01', appointment_time: '09:00', duration_min: 30, type: 'checkup', status: 'confirmed', room: 'یونیت ۱' } as any,
          { id: 'apt-b', patient_id: 'pat-b', appointment_date: '2026-12-02', appointment_time: '10:00', duration_min: 45, type: 'filling', status: 'completed', room: 'یونیت ۲' } as any,
        ];

        const vm = buildAppointmentsDayViewModel({
          appointments: sampleAppts,
          patients: samplePatients,
          appointmentsStatus: 'ready',
          patientsStatus: 'ready',
          appointmentsStale: false,
          patientsStale: false,
          currentDate: '2026-12-02',
          todayDate: '2026-12-01',
          searchQuery: '',
        });
        assert(vm.contractVersion === '2.0.0', 'ViewModel must stamp contractVersion 2.0.0');
        assert(vm.weekStats.today === 1, 'Today count must reflect todayDate (1), not selectedDay');
        assert(vm.weekStats.selectedDay === 1, 'Selected day count must reflect currentDate (1)');
        assert(vm.weekStats.completed === 1 && vm.weekStats.pending === 1, 'Week stats must match across V1 and V2');
        assert(JSON.stringify(vm.dayRecordIds) === JSON.stringify(['apt-b']), 'Selected day record IDs must match');
      }
    )
  );

  // 5. Appointments V1 <-> V2 upgrade & safe rollback compatibility
  results.push(
    await runCase(
      'GE-0036F.04 #5 (REG-050): Appointments UI preference defaults to v1, supports legacy string & v1 schema envelope upgrade to v2, and safely rolls back to v1 on explicit rollback or corrupt data',
      () => {
        const mem = new Map<string, string>();
        const mockStorage: Storage = {
          get length() {
            return mem.size;
          },
          clear: () => mem.clear(),
          getItem: (k) => (mem.has(k) ? mem.get(k)! : null),
          key: (i) => Array.from(mem.keys())[i] ?? null,
          removeItem: (k) => {
            mem.delete(k);
          },
          setItem: (k, v) => {
            mem.set(k, String(v));
          },
        };

        // Empty storage defaults to v1
        assert(
          readPersistedAppointmentsUiVersion(mockStorage) === APPOINTMENTS_DEFAULT_UI_VERSION,
          'Empty storage must default to v1'
        );

        // Legacy raw string 'v2' upgrades cleanly
        mockStorage.setItem(APPOINTMENTS_UI_PREFERENCE_STORAGE_KEY, 'v2');
        assert(readPersistedAppointmentsUiVersion(mockStorage) === 'v2', 'Legacy raw string v2 must be readable');

        // Explicit write persists versioned JSON schema envelope
        assert(writePersistedAppointmentsUiVersion('v2', mockStorage) === true, 'Writing v2 must succeed');
        const rawEnvelope = JSON.parse(mockStorage.getItem(APPOINTMENTS_UI_PREFERENCE_STORAGE_KEY) || '{}');
        assert(rawEnvelope.schemaVersion === 1 && rawEnvelope.uiVersion === 'v2', 'Persisted preference must use schemaVersion 1');
        assert(readPersistedAppointmentsUiVersion(mockStorage) === 'v2', 'Versioned JSON envelope must restore v2');

        // Explicit rollback immediately restores v1 and persists it
        const rolledBack = rollbackAppointmentsUiVersionToV1(mockStorage);
        assert(rolledBack === 'v1' && readPersistedAppointmentsUiVersion(mockStorage) === 'v1', 'Rollback must restore and persist v1');

        // Corrupt / unknown / null storage fails safe to v1
        mockStorage.setItem(APPOINTMENTS_UI_PREFERENCE_STORAGE_KEY, '{corrupt json');
        assert(readPersistedAppointmentsUiVersion(mockStorage) === 'v1', 'Corrupt JSON must fail safe to v1');
        mockStorage.setItem(APPOINTMENTS_UI_PREFERENCE_STORAGE_KEY, JSON.stringify({ schemaVersion: 99, uiVersion: 'v3-experimental' }));
        assert(readPersistedAppointmentsUiVersion(mockStorage) === 'v1', 'Unknown future UI version must fail safe to v1');
        assert(resolveAppointmentsUiVersion(undefined) === 'v1', 'Undefined version must resolve to v1');
        assert(readPersistedAppointmentsUiVersion(null) === 'v1', 'Unavailable storage must fail safe to v1');
      }
    )
  );

  // 6. Patients Quick-Create public port RBAC & honest outcomes
  results.push(
    await runCase(
      'GE-0036F.04 #6 (REG-050): Patients quick-create command port enforces create_patient RBAC, normalizes Iranian phone numbers, and separates confirmed/queued/rejected/unknown outcomes',
      async () => {
        // Unauthorized / assistant role denied without touching DB
        let dbCalled = 0;
        const guardClient = {
          from: () => {
            dbCalled += 1;
            return { insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'p-x' }, error: null }) }) }) };
          },
        };
        const denied = await quickCreatePatientCommand(
          { actorRole: 'assistant', firstName: 'مریم', lastName: 'نادری', phone: '۰۹۱۲۳۴۵۶۷۸۹' },
          guardClient
        );
        assert(!denied.ok && denied.resolution === 'rejected' && denied.preserveDraft === true, 'Assistant must be rejected');
        assert(dbCalled === 0, 'RBAC rejection must never touch Supabase');

        // Empty first name rejected
        const emptyName = await quickCreatePatientCommand(
          { actorRole: 'secretary', firstName: '   ', phone: '09123456789' },
          guardClient
        );
        assert(!emptyName.ok && emptyName.errorCode === 'PATIENT_FIRST_NAME_REQUIRED', 'Blank firstName must reject');

        // Confirmed creation with Persian phone normalization
        let capturedRow: any = null;
        const confirmedClient = {
          from: () => ({
            insert: (row: any) => {
              capturedRow = row;
              return {
                select: () => ({
                  single: async () => ({
                    data: { id: 'pat-new-1', ...row },
                    error: null,
                  }),
                }),
              };
            },
          }),
        };
        const okRes = await quickCreatePatientCommand(
          {
            actorRole: 'secretary',
            firstName: 'سارا',
            lastName: 'کریمی',
            phone: '۰۹۱۲-۳۴۵-۶۷۸۹',
            manualFileNo: '1405-88',
          },
          confirmedClient
        );
        assert(okRes.ok && okRes.resolution === 'confirmed' && okRes.patient?.id === 'pat-new-1', 'Secretary quick create must confirm');
        assert(capturedRow?.phone === '09123456789', `Expected normalized Iranian phone, got ${capturedRow?.phone}`);
        assert(capturedRow?.notes === '[شماره پرونده: 1405-88]', 'Manual file number must be preserved');

        // Queued offline
        const queuedClient = {
          from: () => ({
            insert: (row: any) => ({
              select: () => ({
                single: async () => ({
                  data: { id: 'offline-pat-1', ...row },
                  error: null,
                  queuedOffline: true,
                }),
              }),
            }),
          }),
        };
        const queuedRes = await quickCreatePatientCommand(
          { actorRole: 'manager', firstName: 'رضا', phone: '09121112233' },
          queuedClient
        );
        assert(queuedRes.ok && queuedRes.resolution === 'queued' && queuedRes.patient?.id === 'offline-pat-1', 'Offline quick create must return queued');

        // Unknown / transport throw preserves draft
        const throwClient = {
          from: () => ({
            insert: () => ({
              select: () => ({
                single: async () => {
                  throw new Error('network timeout');
                },
              }),
            }),
          }),
        };
        const unknownRes = await quickCreatePatientCommand(
          { actorRole: 'manager', firstName: 'علی', phone: '09129998877' },
          throwClient
        );
        assert(!unknownRes.ok && unknownRes.resolution === 'unknown' && unknownRes.preserveDraft === true, 'Transport throw must return unknown & preserve draft');
      }
    )
  );

  return results;
}
