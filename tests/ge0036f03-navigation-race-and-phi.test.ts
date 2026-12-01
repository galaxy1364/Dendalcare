/**
 * MinaDental REG-PREPUSH-001 (REG-046 & REG-047)
 * Targeted Deterministic Regression Tests for:
 * 1. NavigationStack popstate/hashchange race elimination (zero timers, both orders, duplicate events, initial denied route, role revocation)
 * 2. Complete URL + window.history.state PHI protection & strict per-route allowlists
 * 3. Scoped volatile navigation store + DeepLinkHandler tenant/branch/user/logout purge
 * 4. Canonical fail-closed Pre-Push Quality Gate & GitHub enforcement artifacts
 * 5. Permanent engineering memory registration across all 9 canonical governance files
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  buildRouteHashUrl,
  hasUnsanitizedHistoryState,
  parseRouteFromUrl,
  sanitizeHistoryParamsForRoute,
  sanitizeHistoryRouteState,
} from '@/navigation/urlRouter';
import {
  resolveHistoryNavigationEvent,
  resolveInitialNavigationState,
  resolveRoleRevocation,
} from '@/navigation/navigationTransitionEngine';
import {
  clearAllVolatileNavigationState,
  consumeTransientNavPayload,
  getTransientNavPayloadCount,
  peekTransientNavPayload,
  saveTransientNavPayload,
} from '@/navigation/volatileNavigationStore';
import {
  clearPendingDeepLink,
  consumePendingDeepLink,
  dispatchDeepLink,
} from '@/navigation/DeepLinkHandler';
import { configureClinicalDraftSessionScopeResolver } from '@/design-system/primitives/FormEngine';

export interface Ge0036f03TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const ROOT = process.cwd();

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function runCase(name: string, fn: () => void | Promise<void>): Promise<Ge0036f03TestResult> {
  try {
    await fn();
    return { name, passed: true };
  } catch (err) {
    return { name, passed: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function runAllGe0036f03NavigationAndPrePushTests(): Promise<Ge0036f03TestResult[]> {
  const results: Ge0036f03TestResult[] = [];

  // 1. NavigationStack deterministic transition engine — zero timers, both event orders, duplicates, initial denied route, role revocation
  results.push(
    await runCase(
      'REG-PREPUSH-001 #1 (REG-046): Deterministic navigation engine preserves deniedRouteNotice across initial denied route, popstate/hashchange in BOTH orders, duplicate events & role revocation with ZERO timers',
      () => {
        // 1A. Unauthorized initial route on boot
        const initDenied = resolveInitialNavigationState({
          userRole: 'unauthorized',
          rawBrowserUrlHash: '#/finance?subTab=checks',
          rawBrowserHistoryState: { minadental: true, route: 'finance', params: { query: '09123456789' }, depth: 2 },
          restoredRoute: 'finance',
        });
        assert(initDenied.snapshot.activeRoute === 'dashboard', 'Unauthorized initial route must fail closed to dashboard');
        assert(initDenied.snapshot.deniedRouteNotice === 'finance', 'Unauthorized initial route must set deniedRouteNotice=finance');
        assert(initDenied.shouldDispatchDeepLink === false, 'Unauthorized initial route must NEVER dispatch deep-link');
        assert(initDenied.shouldReplaceHistory === true, 'Unauthorized initial route must scrub URL & history.state');
        assert(initDenied.trace.authorized === false && initDenied.trace.transitionKind === 'denied_redirect', 'Trace must record denied_redirect without PHI');

        // 1B. Order A: popstate FIRST -> then hashchange -> then 3 duplicate hashchange/popstate events
        const baseSnap = {
          activeRoute: 'dashboard' as const,
          activeParams: {},
          committedHash: '#/',
          deniedRouteNotice: null,
          depth: 0,
        };
        const afterPop = resolveHistoryNavigationEvent({
          eventType: 'popstate',
          userRole: 'unauthorized',
          current: baseSnap,
          rawHistoryState: { minadental: true, route: 'dashboard', params: {}, depth: 0 },
          rawUrlHash: '#/finance',
        });
        assert(afterPop.wasUnauthorized && afterPop.snapshot.activeRoute === 'dashboard', 'popstate on #/finance must redirect unauthorized user to dashboard');
        assert(afterPop.snapshot.deniedRouteNotice === 'finance', 'popstate on #/finance must set deniedRouteNotice=finance');
        assert(afterPop.shouldReplaceHistory === true && afterPop.snapshot.committedHash === '#/', 'popstate must replace hash back to #/');

        const afterPairedHash = resolveHistoryNavigationEvent({
          eventType: 'hashchange',
          userRole: 'unauthorized',
          current: afterPop.snapshot,
          rawUrlHash: '#/',
        });
        assert(afterPairedHash.wasDuplicateEcho === true, 'Paired hashchange after replaceState must be classified as duplicate echo');
        assert(afterPairedHash.snapshot.deniedRouteNotice === 'finance', 'CRITICAL: paired hashchange MUST NOT clear deniedRouteNotice!');

        // 3 additional duplicate events (simulate browser quirks or delayed re-dispatch)
        let runningSnap = afterPairedHash.snapshot;
        for (let i = 0; i < 3; i += 1) {
          const dup = resolveHistoryNavigationEvent({
            eventType: i % 2 === 0 ? 'hashchange' : 'popstate',
            userRole: 'unauthorized',
            current: runningSnap,
            rawHistoryState: { minadental: true, route: 'dashboard', params: {}, depth: 0 },
            rawUrlHash: '#/',
          });
          runningSnap = dup.snapshot;
          assert(runningSnap.deniedRouteNotice === 'finance', `Duplicate event #${i + 1} must preserve deniedRouteNotice`);
        }

        // 1C. Order B: hashchange FIRST -> then popstate
        const afterHashFirst = resolveHistoryNavigationEvent({
          eventType: 'hashchange',
          userRole: 'assistant',
          current: baseSnap,
          rawUrlHash: '#/finance',
        });
        assert(afterHashFirst.snapshot.deniedRouteNotice === 'finance', 'hashchange-first on #/finance must set deniedRouteNotice=finance');
        const afterPopSecond = resolveHistoryNavigationEvent({
          eventType: 'popstate',
          userRole: 'assistant',
          current: afterHashFirst.snapshot,
          rawHistoryState: { minadental: true, route: 'dashboard', params: {}, depth: 0 },
          rawUrlHash: '#/',
        });
        assert(afterPopSecond.snapshot.deniedRouteNotice === 'finance', 'popstate-second after hashchange redirect MUST preserve deniedRouteNotice!');

        // 1D. Distinct authorized navigation clears deniedRouteNotice cleanly
        const distinctAuth = resolveHistoryNavigationEvent({
          eventType: 'hashchange',
          userRole: 'assistant',
          current: afterPopSecond.snapshot,
          rawUrlHash: '#/appointments',
        });
        assert(distinctAuth.snapshot.activeRoute === 'appointments', 'Authorized assistant can navigate to appointments');
        assert(distinctAuth.snapshot.deniedRouteNotice === null, 'Distinct authorized navigation must clear deniedRouteNotice');

        // 1E. Browser Back to a route whose access was revoked fails closed
        const backToRevoked = resolveHistoryNavigationEvent({
          eventType: 'popstate',
          userRole: 'assistant',
          current: distinctAuth.snapshot,
          rawHistoryState: { minadental: true, route: 'reports', params: {}, depth: 1 },
          rawUrlHash: '#/reports',
        });
        assert(backToRevoked.wasUnauthorized && backToRevoked.snapshot.activeRoute === 'dashboard', 'Back to revoked route must redirect to dashboard');
        assert(backToRevoked.snapshot.deniedRouteNotice === 'reports', 'Back to revoked route must show deniedRouteNotice=reports');

        // 1F. Role revocation while sitting on protected route
        const revoked = resolveRoleRevocation({
          userRole: 'unauthorized',
          current: {
            activeRoute: 'finance',
            activeParams: { subTab: 'checks' },
            committedHash: '#/finance?subTab=checks',
            deniedRouteNotice: null,
            depth: 2,
          },
        });
        assert(revoked.revoked === true && revoked.snapshot.activeRoute === 'dashboard', 'Role revocation must immediately leave finance');
        assert(revoked.snapshot.deniedRouteNotice === 'finance' && revoked.snapshot.committedHash === '#/', 'Role revocation must set deniedRouteNotice and sanitize hash');

        // 1G. Source invariant: ZERO setTimeout timer hacks and stable [] effect dependency in NavigationStack.tsx
        const navSrc = fs.readFileSync(path.join(ROOT, 'src/navigation/NavigationStack.tsx'), 'utf8');
        const engSrc = fs.readFileSync(path.join(ROOT, 'src/navigation/navigationTransitionEngine.ts'), 'utf8');
        assert(!navSrc.includes('setTimeout'), 'NavigationStack.tsx MUST NOT rely on arbitrary setTimeout timers');
        assert(!engSrc.includes('setTimeout'), 'navigationTransitionEngine.ts MUST NOT use timers');
        assert(!navSrc.includes('}, [userRole, activeParams])'), 'popstate/hashchange useEffect MUST NOT re-register on [userRole, activeParams]');
      }
    )
  );

  // 2. Complete URL + history.state PHI protection & strict per-route allowlists
  results.push(
    await runCase(
      'REG-PREPUSH-001 #2 (REG-047): Strict per-route allowlists sanitize BOTH URL hashes AND window.history.state against PHI, raw queries, Persian phones, National IDs & unallowlisted enum values',
      () => {
        // Disallowed subTab on finance vs allowed subTab
        const finParams = sanitizeHistoryParamsForRoute('finance', {
          subTab: 'checks',
          recordId: 'chk_42',
          query: 'علی رضایی 09123456789',
          filters: { status: 'overdue', injected: 'secret', view: 'not_allowed_enum' },
        } as any);
        assert(finParams.subTab === 'checks' && finParams.recordId === 'chk_42', 'Allowed finance subTab & opaque recordId must pass');
        assert(!('query' in finParams), 'query MUST NEVER survive sanitizeHistoryParamsForRoute');
        assert(finParams.filters?.status === 'overdue', 'Allowed enum value must pass');
        assert(!finParams.filters?.injected && !finParams.filters?.view, 'Unallowlisted keys and enum values must be stripped');

        // Cross-route subTab rejection (`checks` is NOT valid on `patients`)
        const crossRoute = sanitizeHistoryParamsForRoute('patients', {
          subTab: 'checks',
          recordId: '۰۹۱۲۳۴۵۶۷۸۹',
          date: '2026-12-01',
        });
        assert(crossRoute.subTab === undefined, 'Finance subTab must be rejected on patients route');
        assert(crossRoute.recordId === undefined, 'Persian-digit phone number must be rejected as recordId');
        assert(crossRoute.date === undefined, 'date must be rejected on non-date route patients');

        // Tampered history.state ingress validation
        const dirtyRawState = {
          minadental: true,
          route: 'patients',
          params: {
            query: 'زهرا محمدی 0012345678',
            recordId: 'pat_99',
            filters: { status: 'active', phone: '09121112222' },
          },
          depth: 3,
        };
        assert(hasUnsanitizedHistoryState(dirtyRawState) === true, 'Dirty history.state with query/phone must be flagged');
        const cleanedState = sanitizeHistoryRouteState(dirtyRawState);
        assert(cleanedState !== null && cleanedState.route === 'patients', 'Valid route envelope must sanitize');
        assert(!('query' in cleanedState.params), 'history.state sanitizer must strip query');
        assert(cleanedState.params.recordId === 'pat_99' && cleanedState.params.filters?.status === 'active' && !cleanedState.params.filters?.phone, 'history.state sanitizer must preserve only allowlisted params');

        // Reject arbitrary non-allowlisted strings in URL parse
        const parsed = parseRouteFromUrl('#/finance?subTab=arbitrary_text&f_status=patient_ali&f_tab=checks&query=secret');
        assert(parsed && parsed.route === 'finance', 'Route parses');
        assert(parsed.params.subTab === undefined, 'Unallowlisted subTab must be rejected');
        assert(parsed.params.filters?.status === undefined, 'Non-enum filter value must be rejected');
        assert(parsed.params.filters?.tab === 'checks', 'Allowlisted enum value must pass');

        // Verify NavigationStack.tsx & main.tsx never pass raw cleanParams or unsanitized history.state to pushState/replaceState
        const navSrc = fs.readFileSync(path.join(ROOT, 'src/navigation/NavigationStack.tsx'), 'utf8');
        const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.tsx'), 'utf8');
        assert(!navSrc.includes('params: cleanParams'), 'NavigationStack must NEVER persist raw cleanParams into history.state');
        assert(navSrc.includes('sanitizeHistoryParamsForRoute'), 'NavigationStack must sanitize all history params');
        assert(mainSrc.includes('sanitizeHistoryRouteState'), 'src/main.tsx must sanitize history.state on boot replaceState');

        // Verify buildRouteHashUrl preserves allowed finance deep-link without PHI
        const cleanUrl = buildRouteHashUrl('finance', { subTab: 'checks', recordId: 'chk_99', query: 'نام بیمار' } as any);
        assert(cleanUrl === '#/finance?recordId=chk_99&subTab=checks', `Expected strictly sanitized URL, got ${cleanUrl}`);
      }
    )
  );

  // 3. Scoped volatile RAM store & DeepLinkHandler cross-tenant/branch/user isolation + purge
  results.push(
    await runCase(
      'REG-PREPUSH-001 #3 (REG-047): Scoped volatile navigation store & DeepLinkHandler isolate transient queries per tenant/branch/user and fail closed on switch/logout',
      () => {
        clearAllVolatileNavigationState();
        let activeScope = { tenantId: 'tenant-A', branchId: 'branch-1', userId: 'user-1' };
        configureClinicalDraftSessionScopeResolver(() => activeScope);
        try {
          saveTransientNavPayload('finance', { query: 'کد رهگیری تست' });
          dispatchDeepLink({ section: 'finance', subTab: 'checks', query: 'کد رهگیری تست' });
          assert(peekTransientNavPayload('finance')?.query === 'کد رهگیری تست', 'Active scope must read its own volatile query');

          // Switch branch -> previous branch payload MUST NOT be readable!
          activeScope = { tenantId: 'tenant-A', branchId: 'branch-2', userId: 'user-1' };
          assert(peekTransientNavPayload('finance') === null, 'Different branch MUST NOT read previous branch volatile nav payload');
          assert(consumePendingDeepLink('finance') === null, 'Different branch MUST NOT consume previous branch pending deep link');

          // Switch back & explicitly purge on logout
          activeScope = { tenantId: 'tenant-A', branchId: 'branch-1', userId: 'user-1' };
          saveTransientNavPayload('patients', { query: 'جستجوی موقت' });
          clearAllVolatileNavigationState();
          clearPendingDeepLink();
          assert(getTransientNavPayloadCount() === 0, 'Full volatile purge must empty transient navigation payload store');
          assert(consumeTransientNavPayload('patients') === null, 'Purged payload must not be recoverable');
        } finally {
          configureClinicalDraftSessionScopeResolver(null);
        }
      }
    )
  );

  // 4. Permanent local pre-push gate & GitHub enforcement policy artifacts
  results.push(
    await runCase(
      'REG-PREPUSH-001 #4: Canonical fail-closed scripts/prepush-gate.mjs, .githooks/pre-push, package.json gate:prepush & GITHUB_BRANCH_PROTECTION_POLICY.md exist without bypasses',
      () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
        assert(pkg.scripts?.['gate:prepush'] === 'node scripts/prepush-gate.mjs', 'package.json must expose canonical gate:prepush script');
        assert(pkg.scripts?.['verify:hygiene'] === 'node scripts/verify-repo-hygiene.mjs', 'package.json must expose verify:hygiene script');

        const gateSrc = fs.readFileSync(path.join(ROOT, 'scripts/prepush-gate.mjs'), 'utf8');
        assert(gateSrc.includes('--retries=0') && gateSrc.includes('--workers=1'), 'prepush-gate.mjs must enforce zero-retry single-worker browser acceptance');
        assert(gateSrc.includes('npm audit --omit=dev --audit-level=high'), 'prepush-gate.mjs must run fail-closed production audit');
        assert(gateSrc.includes('verify-repo-hygiene.mjs'), 'prepush-gate.mjs must enforce repository hygiene');
        assert(gateSrc.includes('validate_catalog.test.cjs'), 'prepush-gate.mjs must validate module catalog');
        assert(gateSrc.includes('ci-release-gate.mjs') && gateSrc.includes('--compare'), 'prepush-gate.mjs must verify double-build determinism');
        assert(!gateSrc.includes('|| true'), 'prepush-gate.mjs MUST NEVER bypass checks with || true');

        const hookSrc = fs.readFileSync(path.join(ROOT, '.githooks/pre-push'), 'utf8');
        assert(hookSrc.includes('npm run gate:prepush'), '.githooks/pre-push must invoke canonical gate:prepush');

        const ghPolicy = fs.readFileSync(path.join(ROOT, 'docs/engineering/GITHUB_BRANCH_PROTECTION_POLICY.md'), 'utf8');
        assert(ghPolicy.includes('required_pull_request_reviews') && ghPolicy.includes('candidate-signing') && ghPolicy.includes('production-release'), 'GitHub branch protection policy must document PR review & protected release environments');
      }
    )
  );

  // 5. All 9 permanent engineering memory files register REG-PREPUSH-001 while preserving Build 409 & REG-001..REG-045
  results.push(
    await runCase(
      'REG-PREPUSH-001 #5: All 9 permanent engineering memory documents register REG-PREPUSH-001 / Build 409 recovery protocol while preserving historical baseline',
      () => {
        const requiredDocs = [
          'AGENTS.md',
          'GEMINI.md',
          'docs/engineering/MASTER_PROTOCOL.md',
          'docs/engineering/ENGINEERING_MEMORY.md',
          'docs/engineering/QUALITY_GATES.md',
          'docs/engineering/REGRESSION_REGISTRY.md',
          'RELEASE_CHECKLIST.md',
          'docs/engineering/RELEASE_INCIDENTS.md',
          'docs/engineering/SESSION_CONTINUITY.md',
        ];
        for (const rel of requiredDocs) {
          const full = path.join(ROOT, rel);
          assert(fs.existsSync(full), `Missing mandatory engineering memory document: ${rel}`);
          const content = fs.readFileSync(full, 'utf8');
          assert(
            content.includes('REG-PREPUSH-001') || content.includes('REG-046'),
            `${rel} must register permanent pre-push gate protocol (REG-PREPUSH-001 / REG-046)`
          );
        }
        const regSrc = fs.readFileSync(path.join(ROOT, 'docs/engineering/REGRESSION_REGISTRY.md'), 'utf8');
        assert(regSrc.includes('REG-001') && regSrc.includes('REG-045') && regSrc.includes('REG-046') && regSrc.includes('REG-047'), 'REGRESSION_REGISTRY.md must preserve REG-001..REG-045 and register REG-046 & REG-047');
        const incSrc = fs.readFileSync(path.join(ROOT, 'docs/engineering/RELEASE_INCIDENTS.md'), 'utf8');
        assert(incSrc.includes('Build 409') && incSrc.includes('INC-004') && incSrc.includes('INC-005') && incSrc.includes('INC-006'), 'RELEASE_INCIDENTS.md must record Build 409, INC-004, INC-005, and INC-006');
      }
    )
  );

  // 6. Strict fail-closed CI/Deploy/Playwright synchronization + WebKit pagehide resource teardown invariants
  results.push(
    await runCase(
      'REG-PREPUSH-001 #6 (INC-006): Synchronized zero-retry Playwright/CI/Deploy gates, bypass-free prepush-gate.mjs & WebKit pagehide resource teardown verified',
      () => {
        const pwCfg = fs.readFileSync(path.join(ROOT, 'playwright.config.ts'), 'utf8');
        assert(pwCfg.includes('retries: 0') && pwCfg.includes('workers: 1'), 'playwright.config.ts must enforce workers: 1 and retries: 0 unconditionally');
        assert(!pwCfg.includes('process.env.CI ? 1'), 'playwright.config.ts MUST NOT enable retries in CI');

        const ciYml = fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8');
        const deployYml = fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8');
        for (const [name, yml] of [['ci.yml', ciYml], ['deploy.yml', deployYml]] as const) {
          assert(yml.includes('npm run verify:hygiene'), `${name} must run verify:hygiene`);
          assert(yml.includes('npm run verify:catalog'), `${name} must run verify:catalog`);
          assert(yml.includes('ci-release-gate.mjs --compare'), `${name} must enforce deterministic double-build comparison`);
          assert(yml.includes('--workers=1 --retries=0'), `${name} must run Playwright with --workers=1 --retries=0`);
        }

        const gateSrc = fs.readFileSync(path.join(ROOT, 'scripts/prepush-gate.mjs'), 'utf8');
        assert(!gateSrc.includes('--allow-sandbox-blocked-report'), 'prepush-gate.mjs MUST NOT expose report-only bypass flags');
        assert(gateSrc.includes('writeRawLog') && gateSrc.includes('MIN_INVENTORY'), 'prepush-gate.mjs must persist full raw logs and enforce minimum inventory counts fail-closed');

        const dataVaultSrc = fs.readFileSync(path.join(ROOT, 'src/lib/dataVault.ts'), 'utf8');
        const cloudSyncSrc = fs.readFileSync(path.join(ROOT, 'src/lib/cloudSyncEngine.ts'), 'utf8');
        const draftVaultSrc = fs.readFileSync(path.join(ROOT, 'src/services/security/clinicalDraftVault.ts'), 'utf8');
        const coordSrc = fs.readFileSync(path.join(ROOT, 'src/services/updates/coordinator.ts'), 'utf8');
        assert(dataVaultSrc.includes('closeVaultDbConnection') && dataVaultSrc.includes("'pagehide'"), 'dataVault.ts must pool IndexedDB connection and close on pagehide');
        assert(cloudSyncSrc.includes('teardownGlobalCloudSync') && cloudSyncSrc.includes("getRuntimeAuthStatus() === 'authenticated'"), 'cloudSyncEngine.ts must gate remote realtime behind auth and tear down on pagehide');
        assert(draftVaultSrc.includes('closeVaultBroadcastChannel') && draftVaultSrc.includes("'pagehide'"), 'clinicalDraftVault.ts must close BroadcastChannel on pagehide');
        assert(coordSrc.includes('this.broadcastChannel.close()'), 'UpdateCoordinator must close BroadcastChannel on pagehide');
      }
    )
  );

  return results;
}

