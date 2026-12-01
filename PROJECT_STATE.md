# MINADENTAL / DENDALCARE — PROJECT STATE

> **Last Updated:** 2026-11-28 (`GE-0034 — Final Release Hardening / Release Candidate #309`)
> **Governance Standard:** Global Engineering Constitution v1.0 + `AGENTS.md` + `GEMINI.md` + `GE-0029` .. `GE-0034`
> **Canonical Source of Truth:** GitHub `galaxy1364/Dendalcare` (Coordination: Issue #4)

---

## 1. Environment & Source Parity Truth (Verified vs. Blocked / Not Run)

| Dimension | Canonical GitHub (Verified Baseline) | Current AI Studio Sandbox (Locally Verified RC) | Status |
|---|---|---|---|
| Repository / Branch | `galaxy1364/Dendalcare` · `feat/ge0019-adaptive-shell` (PR #17) | Local isolated snapshot (no `.git`, no remote push access) | **NOT RUN REMOTELY** |
| Verified Commit HEAD | `ecd58331af5d6d5f0264169afa9f475172c1189e` | No local `.git` metadata (GE-0034 change list + identity recorded in `artifacts-ge0034/build-and-diff-identity.txt`) | **RECONCILIATION REQUIRED BY CHATGPT** |
| Release & Build Sequence | `v4.18.0` — Official Build `308` (CI `46060204220` SUCCESS) | `v4.18.0` — Release Candidate `#309` (`buildId: v4.18.0-2cf227d18d`, `androidVersionCode: 309 > 308`) | **MONOTONIC RC `#309` — NO PUSH / NO DEPLOY UNTIL APPROVED** |
| Android Signing Configs & Release APK | Original `release` (`my-upload-key.jks`, alias `upload`) & `debugConfig` | `signingConfigs` & `buildTypes` **100% UNTOUCHED**; `:app:compileReleaseKotlin` + `:app:processReleaseResources` + `:app:lintVitalRelease` **PASS (EXIT 0)**; `:app:assembleRelease` **FAILS CLOSED** on missing private `my-upload-key.jks` (`debug.keystore` NOT substituted); `verify-apk-artifact.mjs --forbid-debug-signing` rejects `DentalCare.apk` | **COMPILE & FAIL-CLOSED GATE: PASS; SIGNED RELEASE APK: BLOCKED / NOT RUN IN SANDBOX** |
| Database & Supabase Auth Verification | Supabase `npzcweiphmyhtzxxnlov` (development — **ZERO writes performed**) | (1) **Real PostgreSQL 15.20 + pgTAP 1.2.0** (Local `auth.*` JWT shim): Clean `115/115` + Concurrency `4/4` + V12 Upgrade `115/115` (**PASS**); (2) **Live Read-Only GoTrue Probe** (`/auth/v1/health 200`, `/auth/v1/settings 200`, `jwks.json 200`, anon `patients 401/42501`, forged JWT `403/bad_jwt`, ZERO writes -> **PASS**); (3) **Authenticated Isolated Supabase Auth E2E**: **`NOT RUN`** (no Docker / GoTrue / isolated Supabase Auth project in sandbox). | **LOCAL PG15 + READ-ONLY LIVE PROBE: PASS; ISOLATED AUTH E2E: NOT RUN** |

---

## 2. Architecture-First Execution Status

| Phase | Scope | Sandbox Status | Canonical GitHub PR #17 Status |
|---|---|---|---|
| **P0 — GE-0034 Final Release Hardening (RC `#309`)** | All 5 GE-0034 directives completed while preserving 100% of GE-0033 fixes: (1) **Clinical Draft Vault**: simultaneous IndexedDB + LocalStorage failure hardening via zero-PHI multi-channel pending-purge fence (`document.cookie` `SameSite=Strict`, Web `CacheStorage`, `sessionStorage`), IDB revoked key tombstone, cryptographic `opaqueSessionId` AAD binding (fail-closed across reopen even under total storage apocalypse -> `PURGE_SENTINEL_STORAGE_FAILED`), synchronous pre-await save fencing, and real cross-tab `BroadcastChannel` + `storage` event revocation (`FormEngine` listener); (2) **CI/CD Hardening**: removed `npm audit ... \|\| true` bypass and `playwright install ... \|\| true` in `deploy.yml`, added fail-closed `npm audit` + `sync:version:check` to `ci.yml`, eliminated ALL Debug APK fallback from `deploy.yml`, defaulted `android-apk.yml` to `stable` with `--prerelease` isolation for `debug-preview`, enforced `refs/heads/main` branch guard + `production-release` / `production` / `github-pages` approval environments across all release workflows, documented repo branch protection rules in `docs/architecture/CI-CD-BRANCH-PROTECTION-AND-RELEASE-APPROVAL.md`; (3) **Full Cross-Browser Regression**: `40/40` Chromium (`--workers=1`) + `40/40` WebKit (`--workers=1`) = **`80/80` PASS** with `80` verified trace ZIPs including real 3-tab Test #8; (4) **Android `#309` Release Readiness**: compiled Release Kotlin/resources/lintVital (`EXIT 0`), verified fail-closed `:app:assembleRelease` & `--forbid-debug-signing`, honestly reported Signed Release APK with `my-upload-key.jks` as `BLOCKED / NOT RUN IN SANDBOX`; (5) **GE-0033 Preservation**: `115/115` clean + `4/4` concurrency + `115/115` V12 upgrade PG15 & `231/231` Node tests PASS. | **READY FOR INDEPENDENT AUDIT (WITH EXPLICIT SANDBOX `NOT RUN` / `BLOCKED` GATES)** | **NOT RUN (NO PUSH / NO MERGE / NO DEPLOY)** |
| **P1 — Single-Source Design System & Adaptive Shell** | Secondary feature view inline hex migration & True Dark Mode parity | **STOPPED AT PHASE GATE (NO P1 STARTED)** | **BLOCKED UNTIL APPROVED** |

---

## 3. Verified Execution Ledger (`PASS` / `BLOCKED` / `NOT RUN`)

| Check | Result | Measured Evidence |
|---|---|---|
| `npm run sync:version:check` | **PASS** | `version=4.18.0 \| sequence=#309` (`artifacts-ge0034/raw-logs/sync-version-check.log`) |
| `npm audit --omit=dev --audit-level=high` | **PASS (`0 vulnerabilities`)** | Zero high/critical production vulnerabilities (`artifacts-ge0034/raw-logs/npm-audit.log`) |
| `npm run typecheck` | **PASS (`0 errors`)** | `tsc --noEmit -p tsconfig.app.json` (`artifacts-ge0034/raw-logs/typecheck.log`) |
| `npm run build` & `npm run verify:assets` | **PASS** | Deterministic RC `#309` (`v4.18.0-2cf227d18d`) across 5/5 targets (`vite-build.log`, `verify-assets.log`) |
| `npm test` (`58` standalone + `173` production-import) | **PASS (`231/231`)** | `0` failed, incl. `P0-GE0033 #19`, `P0-GE0034 #20`, `P0-GE0034 #21` (`node-unit-tests.log`) |
| Full Playwright Chromium (`--workers=1`) | **PASS (`40/40`)** | All 3 spec files incl. 3-tab Test #8 + `40` valid trace ZIPs (`playwright-chromium-full.log`, `playwright-chromium-tail-39-40.log`) |
| Full Playwright WebKit (`--workers=1`) | **PASS (`40/40`)** | All 3 spec files incl. 3-tab Test #8 + `40` valid trace ZIPs + memory profile (`playwright-webkit-part1-stabilization-p0.log`, `playwright-webkit-part2-release-gate.log`, `webkit-memory-profile.log`) |
| Real PostgreSQL 15.20 Clean + Concurrency + V12 Upgrade (`auth.*` JWT shim) | **PASS (`115/115` + `4/4` + `115/115`)** | Preserves all GE-0033 V14 v2 SHA-256 + V12 upgrade checks (`pg15-verification.log`) |
| Live Supabase Auth Read-Only Probe (ZERO writes) | **PASS** | GoTrue `v2.199.0` health/settings/ES256 JWKS `200`; anon `patients` `401/42501`; forged JWT `403/bad_jwt` (`supabase-auth-readonly-probe.log`) |
| Authenticated Isolated Supabase Auth E2E (Sign-In/Refresh/Logout/Revoke) | **NOT RUN** | No Docker, `supabase` CLI, `gotrue` binary, or isolated Auth project in sandbox; zero writes enforced on `npzcweiphmyhtzxxnlov` |
| Android Release `#309` Compile Readiness & `--forbid-debug-signing` Gate | **PASS** | `:app:compileReleaseKotlin`, `:app:processReleaseResources`, `:app:lintVitalRelease` EXIT `0`; `:app:assembleRelease` fails closed on missing `my-upload-key.jks`; `--forbid-debug-signing` rejects `DentalCare.apk` (`android-release-readiness.log`, `apk-forbid-debug-gate.log`) |
| Signed Stable Android Release APK (`my-upload-key.jks`, alias `upload`) | **BLOCKED / NOT RUN IN SANDBOX** | Private upload keystore & secrets (`ANDROID_KEYSTORE_BASE64`, `STORE_PASSWORD`, `KEY_PASSWORD`) are NOT present in sandbox; NEVER substituted with `debug.keystore` |
| GitHub Repo Settings (Branch Protection & Environment Reviewers UI/API) | **NOT RUN IN SANDBOX** | Workflow guards enforced in code (`P0-GE0034 #21`); GitHub repo settings documented for Owner in `docs/architecture/CI-CD-BRANCH-PROTECTION-AND-RELEASE-APPROVAL.md` |
| Physical Device Install / Upgrade (`308 -> 309`) / Data Preservation / Rollback | **NOT RUN IN SANDBOX** | Requires Official Upload-Keystore Signed Release APK `#309` + physical device / ADB (unavailable in sandbox) |
| Remote Git Push / Merge / Deploy / Release | **NOT RUN** | Strictly prohibited (`NO PUSH — NO MERGE — NO DEPLOY — NO RELEASE UNTIL APPROVED`) |

---

## 4. Mandatory Monotonic Build & Live Upgrade Policy (`v4.18.0` / Candidate `#310`)

- **Authoritative Concurrency & 6-Source Floor:** `deploy.yml`, `android-apk.yml`, and `release.yml` share one concurrency lock (`group: "minadental-monotonic-release"`, `cancel-in-progress: false`). `scripts/ci-release-gate.mjs --compute-sequence` inspects Web `release-pointer.json`, Android `android-release-pointer.json`, `apk-release.json`, GitHub Releases & `android-v*` tags, non-expired Candidate artifacts (`minadental-candidate-android-apk-*`, `minadental-web-dist-*`), local repo (`public/version.json`, `app/build.gradle.kts`), and `MINA_INSTALLED_DEVICE_SEQUENCE`. Local candidate baseline synced `#309 -> #310` via `scripts/sync-version.mjs --sequence 310`.
- **Android Native Host & Runtime Sync:** `DentalCareWebView.kt` dispatches `minadental:native-resume` on `Lifecycle.Event.ON_RESUME` and adds Play-compliant `DownloadListener` / external HTTPS release handoff (zero `REQUEST_INSTALL_PACKAGES`). `UpdateCoordinator` listens to `minadental:native-resume` & `pageshow`; `SettingsSection.tsx` and `ShellUpdateBanner.tsx` separate installed native binary from available downloadable signed APK (`fetchPublishedApkMetadata()` / `downloadApkSafely()`).
- **Verified Local Evidence (`#310`, `v4.18.0-887ffd13df`):** `npm run sync:version:check` PASS (`#310`), `npm audit --omit=dev --audit-level=high` (`0 vulnerabilities`), `npm run typecheck` (`0 errors`), `npm run build` & `npm run verify:assets` (`51/51` HTTP 200 across `5` targets, `45` SHA-256 assets), `ci-release-gate.mjs --verify-local dist --verify-parity` PASS, `npm test` (`68/68` standalone + `182/182` production-import = `250/250` incl. `V8-12..V8-15`), Playwright Chromium E2E (`44/44` PASS), and `gradle :app:compileReleaseKotlin :app:processReleaseResources` (`BUILD SUCCESSFUL`).
- **DoD Truth Table (`BLOCKED / NOT RUN`):** **Signed Release APK `#310` (`my-upload-key.jks`, pinned cert `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`), Full WebKit E2E on `ubuntu-24.04`, live GitHub Pages `--verify-remote`, and physical Android device in-place upgrade + data preservation remain `BLOCKED / NOT RUN IN SANDBOX`.**

---

## 5. Continuity 069 — Verified Published Baseline: Build `415` & `GE-0036F — FOUNDATION CLOSURE` (`2026-12-01`)

| Dimension | Verified Canonical Value |
|---|---|
| **Published Version & Build** | `4.18.0` — **Build `415`** (`releaseSequence: 415`, `versionCode: 415`) |
| **Release ID & Commit HEAD** | `v4.18.0-8d2adfeac7` · `9bb1949ce868815786bbbe39910a9be6e97b5d1e` |
| **CI `#183` & Deploy `#105`** | **SUCCESS** in BOTH workflows — **`398/398 PASS`** (`11` Catalog + `68` Standalone + `221` Production + `49` Chromium + `49` WebKit; `workers=1`, `retries=0`) |
| **Official Android Signing & Remote Web Assets** | Official Android signing verified (`com.aistudio.auditpro.kxmfzq`, `my-upload-key.jks` alias `upload`, pinned cert `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`); `47` remote web assets SHA-256 verified |
| **Permanent Pre-Push Contract** | `npm run gate:prepush -- --clean-install` on the exact final source snapshot; preserve all `398` existing test identities + every new regression test (`ZERO` failures, flakes, crashes, unauthorized skips, test bypass, feature loss, or data loss); independent ChatGPT approval required before Push |
| **Active Next Phase (`GE-0036F — FOUNDATION CLOSURE`)** | (1) Preserve Build `415`; (2) Actual GitHub branch protection & mandatory CI enforcement; (3) Block production promotion before successful CI for exact approved SHA; (4) Mandatory clean-install enforcement; (5) Preserve every historical regression test; (6) Isolated evolutionary modular architecture; (7) Complete V1/V2 appointment pilot; (8) Complete module capability catalogs & versioned public contracts; (9) Comprehensive UI/UX & visual foundation audit; (10) Preserve all clinical, financial, and security safeguards |
| **Honest Remaining Unverified / External Items** | Physical Android device install/upgrade (`NOT INDEPENDENTLY VERIFIED`); live Supabase migrations `20261204000000` & `20261205000000` (`PREPARED / NOT APPLIED LIVE`); GitHub branch protection ruleset (`PENDING OWNER APPLICATION`) |



