# MINADENTAL — RELEASE INCIDENTS & PERMANENT RECOVERY LEDGER (`RELEASE_INCIDENTS.md`)

> **Version:** `054` (`Build 401 Verified Live — 2026-11-29`)  
> **Canonical Repository:** `https://github.com/galaxy1364/Dendalcare`  
> **Policy:** Every release pipeline failure, root cause, and permanent structural fix is recorded here so no historical deployment failure is ever repeated.

---

## 1. Chronological Release Sequence Ledger (`Build 306` .. `Build 401`)

| Build / Sequence | Commit SHA / Run | Status | Summary & Engineering Outcome |
|---|---|---|---|
| **Build 306 – 307** | `a4643e24495f841b709b211714166e579a327a99` (Run `45985649628`) | **VERIFIED HISTORICAL ARCHIVE** | Initial unified Web (`v4.18.0-5b59380970`) + production-signed Android APK (`android-v4.18.0-306`, `android-v4.18.0-307`) with `apksigner` v2 verification and immutable tag archiving (`GE-0010` .. `GE-0014`). |
| **Build 308** | `ecd58331af5d6d5f0264169afa9f475172c1189e` (CI `46060204220`) | **VERIFIED HISTORICAL ARCHIVE** | Stabilized clinical draft vault and multi-tenant RBAC baseline prior to `GE-0034`. |
| **Build 397** | Pre-`GE-0035` live remote baseline | **VERIFIED HISTORICAL ARCHIVE** | Last synchronized remote Web + Android publication prior to `GE-0035` adaptive shell release sequence allocations. |
| **Build 399** | `a1f72f6f4e376809000ea56e7254dc36f388ae8d` (Deploy #89, Run `46305638495`, Job `141480215498`) | **FAILED AT TEST GATE (`V8-12`) — SUPERSEDED** | Sequence `#399` allocated above remote `#397`; CI passed `338/338`, but `deploy.yml` failed at `V8-12` (`181/182`) because the second `computeMonotonicSequence()` call in `tests/v8-release-assurance.test.ts` omitted `inspectLocalRepo: true`. Fixed in commit `37fbe2da7f774cbf1f2da786aca6b995ffb94604`. |
| **Build 400** | `37fbe2da7f774cbf1f2da786aca6b995ffb94604` (Deploy #90, Run `46307421675`) | **ANDROID PUBLISHED; WEB PAGES FAILED ON ARTIFACT COLLISION — SUPERSEDED BY 401** | Signed Android APK `#400` published, but GitHub Pages job failed on attempt 1 with `No artifacts named github-pages` (metadata propagation delay) and failed on retry attempt 2 with `Multiple artifacts named github-pages. Artifact count is 2` because retrying the combined job re-ran `actions/upload-pages-artifact@v3` with default name `github-pages`. |
| **Build 401 (CURRENT LIVE)** | `d26b0ee58efd24d7ae80b86770d9fd9494a51100` (Run `46310549423`) | **VERIFIED LIVE (WEB + SIGNED ANDROID SYNCHRONIZED)** | Release ID `v4.18.0-5f5d510e81`; all 5 jobs succeeded (`141495726742`, `141497265757`, `141497948251`, `141498146596`, `141498245869`); `341/341` tests PASS (`68` standalone + `185` production + `44` Chromium + `44` WebKit); live remote HTTP/MIME/SHA-256 health gate PASS (`45` verified assets at `2026-11-29T21:18:32.484Z`); APK SHA-256 `da7335539d45d5e5805c077e01ba7ec2fb10f993bbfc2f9b46506e156fb2baca` signed with official cert `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`. |

---

## 2. Detailed Incident Post-Mortems & Permanent Safeguards

### INC-001 — Legacy Android SDK `tools` Package Failure (Deploy #85)
- **Evidence:** Run `46260785006`, Job `141340984839` (Base commit `04ab22daa46053338e318c4dfdb240cd71edd9cf`).
- **Exact Failure:** `Warning: Failed to find package 'tools'` during `android-actions/setup-android@v3`.
- **Root Cause:** Deprecated `tools` SDK package requested in workflow setup instead of modern `platform-tools` alongside explicit `platforms;android-36.1` and `build-tools;36.0.0`.
- **Permanent Fix:** Replaced all 4 occurrences in `.github/workflows/deploy.yml` and `.github/workflows/android-apk.yml` with `packages: 'platform-tools'` and explicit `sdkmanager` installation of `platforms;android-36.1` and `build-tools;36.0.0` without `|| true` or `continue-on-error`.
- **Regression Gate:** `REG-004`.

### INC-002 — Monotonic Allocator Source Asymmetry in `V8-12` (Deploy #89 / Build 399)
- **Evidence:** Run `46305638495`, Job `141480215498` (Base commit `a1f72f6f4e376809000ea56e7254dc36f388ae8d`).
- **Exact Failure:** `V8-12 — AssertionError: Missing expected rejection` (`181/182` production tests).
- **Root Cause:** In `tests/v8-release-assurance.test.ts`, the first `computeMonotonicSequence()` call included `inspectLocalRepo: true`, raising `effectiveFloor` to the stamped CI sequence (`399`), whereas the second call inside `assert.rejects` omitted `inspectLocalRepo: true`, leaving its internal floor at `313` so `overrideInput: "399"` did not reject.
- **Permanent Fix:** Added `inspectLocalRepo: true` to the second invocation so both allocator calls inspect identical authoritative sources under both baseline `#310` and allocated CI sequences `>= #399`.
- **Regression Gate:** `REG-002` (`V8-12`).

### INC-003 — GitHub Pages Missing Artifact & Retry Duplicate Collision (Deploy #90 / Build 400)
- **Evidence:** Run `46307421675` (Commit `37fbe2da7f774cbf1f2da786aca6b995ffb94604`).
- **Exact Failure:**
  - Attempt 1: `No artifacts named github-pages`
  - Attempt 2 (Retry): `Multiple artifacts named github-pages. Artifact count is 2.`
- **Root Cause:**
  1. `actions/upload-pages-artifact@v3` and `actions/deploy-pages@v4` were coupled inside the same job (`deploy_pages_and_verify_live`) using the default static artifact name `github-pages`.
  2. When GitHub's artifact metadata service experienced a brief propagation delay on Attempt 1, `deploy-pages@v4` failed immediately.
  3. Re-running the failed job executed `upload-pages-artifact@v3` a second time under the same run, creating a second `github-pages` artifact and causing `deploy-pages@v4` to abort with `Artifact count is 2`.
- **Permanent Fix (Verified Live in Build 401, Run `46310549423`):**
  1. Split artifact upload into upstream job `prepare_pages_artifact` (`deploy.yml`) and `prepare-pages-artifact` (`release.yml`).
  2. Assigned unique artifact name `minadental-pages-<seq>-<run_id>-<run_attempt>` via `buildUniquePagesArtifactName()` and passed it via job outputs to `actions/deploy-pages@v4` (`artifact_name:`).
  3. Removed `upload-pages-artifact@v3` from the deployment job so retrying deployment never uploads a second artifact.
  4. Added `--verify-pages-preflight` (`verifyCandidateNotSuperseded` + `waitForUniquePagesArtifact`) before Attempt 1 and before bounded Attempt 2 (`deploy_attempt_2` fails closed with no `continue-on-error`).
  5. Gated `COMPLETED` status (`--record-completion pages-release-completion.json`) strictly after live `--verify-remote` passes.
- **Regression Gate:** `REG-003` (`V8-16`, `V8-17`, `V8-18`).

### INC-004 — Pre-Push Typecheck Bypass: `TS2300` & `TS2322` Failure (CI `#178` / Deploy `#100`)
- **Evidence:** Commit `fdc678134dc0edda6b018ba3f023c2684594b78b`, CI Run `46519681016` (FAILED), Deploy Run `46519680988` (FAILED).
- **Exact Failure:** `TS2300` duplicate bindings and `TS2322` `EffectiveClinicRole` (`unauthorized`) role mismatch across `AppointmentForm.tsx`, `Appointments.tsx`, `Messages.tsx`, `Patients.tsx`, and `DashboardPage.tsx`.
- **Root Cause:** Unverified changes were pushed directly to `main` (`protected=false`) without executing a fail-closed local pre-push typecheck & PR gate.
- **Permanent Fix:** Structurally removed duplicate imports and preserved strict fail-closed `EffectiveClinicRole` typing without privilege-widening casts; instituted canonical fail-closed `npm run gate:prepush` (`REG-PREPUSH-001`) and owner-ready GitHub Branch Protection policy (`GITHUB_BRANCH_PROTECTION_POLICY.md`).
- **Regression Gate:** `REG-046` (`REG-PREPUSH-001`).

### INC-005 — `NavigationStack` `popstate`/`hashchange` Race & WebKit Instability (CI `#179` / Deploy `#101`)
- **Evidence:** Commit `967bbaef8cd96e97a7c0eaae005747015e5f1c99`, CI Run `46529060892` (FAILED: `84 passed, 2 failed, 2 flaky`), Deploy Run `46529060975` (FAILED: `86 passed, 2 failed`; downstream signing/promotion/Pages jobs skipped). Last stable release remains **Build 409** (`v4.18.0-b8b2941efd`, source `db80132a55dbcfb3277d7d944e0fa8dafe17bd8f`, workflow `46511194692` SUCCESS, APK SHA-256 `1dbcedd7bec6916943a885f43a145048d7d5eb329c8d2671ce9cc56f69171b98`).
- **Exact Failure:** `V12 membership-only auth fails closed when app_metadata exists without active clinic_membership` timed out waiting for `دسترسی نقش فعلی به بخش «finance» محدود شده است.` on both Chromium and WebKit (including retries), alongside a CI WebKit crash.
- **Root Cause:**
  1. `NavigationStack.tsx` bound `popstate`/`hashchange` inside `useEffect(..., [userRole, activeParams])` with a closure-local `50ms` `lastReplacedHash` timer guard. When `popstate` triggered `setActiveParams({})` (new object reference), React tore down and re-registered the effect — wiping `lastReplacedHash` before the browser's queued `hashchange` event fired, which then saw `#/` and executed `setDeniedRouteNotice(null)`.
  2. Initial unauthorized routes (`#/finance` on boot) silently fell back to `dashboard` without setting `deniedRouteNotice`.
  3. `navigate()` persisted raw `cleanParams` (including `query` PHI) into `window.history.state`.
- **Permanent Fix:**
  1. Extracted pure, deterministic, zero-timer `src/navigation/navigationTransitionEngine.ts` + single-mount `[]` listener + synchronous refs in `NavigationStack.tsx` so `deniedRouteNotice` survives unauthorized initial routes, both `popstate`/`hashchange` orders, duplicate events, Back/Forward, StrictMode, and role revocation until explicit dismissal or distinct authorized navigation.
  2. Hardened `urlRouter.ts` (`ROUTE_URL_PARAM_POLICY` + `sanitizeHistoryRouteState()`), `volatileNavigationStore.ts`, `DeepLinkHandler.ts`, and `src/main.tsx` so zero PHI enters URL hashes or `window.history.state`.
  3. Implemented canonical fail-closed `scripts/prepush-gate.mjs` (`npm run gate:prepush`), zero-retry `--workers=1 --retries=0` CI E2E, and targeted regression tests (`tests/ge0036f03-navigation-race-and-phi.test.ts` + `tests/e2e/navigation-race-and-phi.spec.ts`).
- **Regression Gate:** `REG-046` (`REG-PREPUSH-001`) & `REG-047`.

### INC-006 — Initial Finance Route Fixture Mismatch, WebKit 9-Viewport Resource Exhaustion & Deploy Retry Drift (CI `#180` / Deploy `#102`)
- **Evidence:** Commit `6e6fb900fb3872088f92a722a073309f3b23d76f`, CI Run `46623272414` (`#180`, FAILED: `93/96` E2E — 3 FAILED), Deploy Run `46623272148` (`#102`, FAILED: `94/96` E2E — 2 FAILED; downstream signing/promotion/Pages jobs skipped). Stable published baseline remains **Build 409**.
- **Exact Failures:**
  1. `tests/e2e/navigation-race-and-phi.spec.ts:22` failed on both Chromium and WebKit waiting for `deniedRouteNotice` on `/#/finance?query=09123456789`.
  2. `tests/e2e/ge0035-adaptive-shell.spec.ts:306` triggered a WebKit `Page crashed` during the 9-viewport reload loop (masked on Deploy `#102` because `deploy.yml` invoked `npm run test:e2e` without `--retries=0` while `playwright.config.ts` still had `retries: process.env.CI ? 1 : 0`).
- **Root Causes:**
  1. Unauthenticated clean browser boot defaults `getActiveClinicUser()` to `DEFAULT_CLINIC_USERS[0]` (`manager`), so `resolveStrictMembershipRole` legitimately authorized `#/finance` when the test did not establish an explicit restricted role (`assistant`) or server-verified `unauthorized` membership fixture. Additionally, `resolveHistoryNavigationEvent` needed explicit duplicate-echo detection BEFORE `!authorized` so paired `hashchange` to `#/` never overwrote `deniedRouteNotice='finance'` with `'dashboard'` for `'unauthorized'` users.
  2. `src/lib/dataVault.ts` (`openVaultDb`) opened a brand-new unpooled, unclosed `IDBDatabase` connection on every table mirror call (`10+` handles/load × 9 reloads = `90+` leaked handles); `cloudSyncEngine.ts` opened an unauthenticated remote Supabase Realtime WebSocket + unclosed `BroadcastChannel`; `clinicalDraftVault.ts` and `UpdateCoordinator` left `BroadcastChannel`/timers open across `pagehide`; `QBankTile` triggered synchronous `ResizeObserver` state updates without rAF coalescing; and `ge0035-adaptive-shell.spec.ts:306` waited on `networkidle` across 9 consecutive reloads.
  3. `playwright.config.ts` (`retries: process.env.CI ? 1 : 0`) and `deploy.yml` (`npm run test:e2e`) drifted from `ci.yml` (`--workers=1 --retries=0`), and `scripts/prepush-gate.mjs` still exposed `--allow-sandbox-blocked-report`.
- **Permanent Fix:**
  1. Completed deterministic zero-timer `navigationTransitionEngine.ts` + `NavigationStack.tsx` (including unauthorized duplicate-echo preservation, initial `OmniRoute` sync, and `popstate`-scoped overlay Back interception) and expanded `navigation-race-and-phi.spec.ts` to verify BOTH explicit restricted `assistant` boot AND live membership-only auth hydration revocation + overlay Back.
  2. Pooled `dataVault.ts` to one `IDBDatabase` closed on `pagehide`, gated `cloudSyncEngine.ts` remote Realtime behind `getRuntimeAuthStatus() === 'authenticated'` with `pagehide` teardown, closed `clinicalDraftVault.ts` and `UpdateCoordinator` `BroadcastChannel`/timers on `pagehide`, rAF-coalesced `QBankTile` `ResizeObserver`, and instrumented all 9 viewports in `ge0035-adaptive-shell.spec.ts` with `crash`/`pageerror`/DOM/memory diagnostics.
  3. Synchronized `playwright.config.ts` (`workers: 1, retries: 0`), `ci.yml`, `deploy.yml`, and bypass-free `scripts/prepush-gate.mjs` (full un-truncated raw logs + fail-closed minimum inventory enforcement + non-zero exit on any failure or blocked browser).
- **Regression Gate:** `REG-046`, `REG-047`, `REG-PREPUSH-001 #1..#6`.

### INC-007 — Partial-`window` `TypeError: window.addEventListener is not a function` & Unhandled Async Purge Rejection (CI `#181` / Deploy `#103`)
- **Evidence:** Commit `7bdd052c2bd00aeaab880bfc90acc1de6062eb48`, CI Run `46701365258` (`#181`, FAILED), Deploy Run `46701365213` (`#103`, FAILED). Stable published baseline remains **Build 409** (`v4.18.0-b8b2941efd`, source `db80132a55dbcfb3277d7d944e0fa8dafe17bd8f`).
- **Exact Failure:** `TypeError: window.addEventListener is not a function` along call chain `ensureVaultBroadcastChannel -> broadcastVaultEvent -> purgeAllProtectedClinicalDrafts -> setActiveBranchId -> getVerifiedSupabaseSession`, crashing `npm test` via unhandled promise rejection.
- **Root Cause:**
  1. `ensureVaultBroadcastChannel()` in `clinicalDraftVault.ts` checked only `typeof window !== 'undefined'` before calling `window.addEventListener('pagehide', closeVaultBroadcastChannel)`. In Node 20+ test environments where `BroadcastChannel` exists globally and a test injects a minimal `globalThis.window = { localStorage }` stub without `addEventListener`, calling `window.addEventListener(...)` threw synchronously inside the `async` purge function.
  2. `setActiveBranchId()` and `setRuntimeAuthSnapshot()` in `authService.ts` invoked `void purgeAllProtectedClinicalDrafts(...)` without catching rejections or recording purge failure status, turning any async purge failure into an unhandled rejection or silent failure.
- **Permanent Fix (`P0 INCIDENT RECOVERY 004`):**
  1. Introduced capability-based runtime detection module `src/platform/browserCapabilities.ts` (`getSafeWindow`, `hasWindowAddEventListener`, `hasWindowRemoveEventListener`, `hasWindowDispatchEvent`, `hasBroadcastChannelCapability`, `hasIndexedDbCapability`, `hasCacheStorageCapability`, `safeGetLocalStorage`, `safeAddWindowListener`, `safeRemoveWindowListener`, `safeDispatchWindowEvent`, `createSafeBroadcastChannel`) and wired it across `clinicalDraftVault.ts`, `authService.ts`, `dataVault.ts`, `cloudSyncEngine.ts`, `volatileNavigationStore.ts`, `DeepLinkHandler.ts`, `NavigationStack.tsx`, and `services/updates/coordinator.ts`.
  2. Added fail-closed `trackSecurityCriticalPurge(...)`, `getLastSecurityPurgeStatus()`, and `getPendingSecurityPurgePromise()` in `authService.ts` plus fail-closed `try/catch` sentinel + broadcast handling in `purgeAllProtectedClinicalDrafts` so purge failures never escape as unhandled rejections, never falsely report success, persist the pending-purge sentinel, and emit `minadental-security-purge-failed`.
  3. Added 8 permanent regression tests in `tests/p0-incident004-runtime-capability-and-purge.test.ts` (`INC004-01..08`) covering missing `window`, partial `window` (`{ localStorage }`), unavailable/throwing `BroadcastChannel`, auth/branch switching, rejected async purge & IndexedDB clear failure, cross-tab revocation, protected draft recovery, and global fixture cleanup.
- **Regression Gate:** `REG-048` (`INC004-01..08`, wired into `npm test` and `npm run gate:prepush`).

### Verified Recovery Closure — Build `415` (`Continuity 069 — 2026-12-01`)
- **Published Baseline:** Version `4.18.0` · **Build `415`** (`releaseSequence: 415`, `versionCode: 415`) · Release ID `v4.18.0-8d2adfeac7` · Commit HEAD `9bb1949ce868815786bbbe39910a9be6e97b5d1e`.
- **Dual Workflow Proof:** **CI `#183`: SUCCESS** and **Deploy `#105`: SUCCESS** — **`398/398 PASS` in BOTH workflows** (`11` Catalog + `68` Standalone + `221` Production + `49` Chromium + `49` WebKit; `workers=1`, `retries=0`), formally closing `INC-004`, `INC-005`, `INC-006`, and `INC-007` while preserving Builds `306`..`409` in historical archives.
- **Release Verification:** Official Android signing verified (`com.aistudio.auditpro.kxmfzq`, `my-upload-key.jks` alias `upload`, pinned cert SHA-256 `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`); `47` remote web assets SHA-256 verified.
- **Permanent Post-Incident Contract:** Every future Push MUST execute `npm run gate:prepush -- --clean-install` on the exact final source snapshot, preserving all `398` existing test identities + every newly added regression test (`ZERO` failures, flakes, crashes, unauthorized skips, test bypass, feature loss, or data loss), followed by independent ChatGPT approval. Active next phase: **`GE-0036F — FOUNDATION CLOSURE`**.


