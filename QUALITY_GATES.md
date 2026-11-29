# QUALITY GATES — MinaDental / Dendalcare (`v4.18.0` / GE-0034 RC `#309`)

> **Timestamp:** `2026-11-28T18:40:00Z`  
> **Active Directives:** `GE-0027` .. `GE-0034`  
> **Canonical Branch:** `feat/ge0019-adaptive-shell` (PR `#17`)  
> **Release Candidate Sequence:** `v4.18.0` (`#309`, `buildId: v4.18.0-2cf227d18d`, `androidVersionCode: 309 > 308`)

---

## 1. GE-0034 Verification Matrix (`PASS` / `BLOCKED` / `NOT RUN`)

| Gate ID | Command / Target | Scope & Standards Covered | Status |
|---|---|---|---|
| **QG-01** | `npm run sync:version:check` | Unified Web + Android version/sequence parity (`#309`, `signingConfigs` untouched) | **PASS** |
| **QG-02** | `npm audit --omit=dev --audit-level=high` | Fail-closed production dependency security audit (zero bypass) | **PASS (`0 vulnerabilities`)** |
| **QG-03** | `npm run typecheck` | TypeScript `tsc --noEmit -p tsconfig.app.json` | **PASS (`0 errors`)** |
| **QG-04** | `npm run build` & `npm run verify:assets` | Production Vite bundle + SW + `gh-pages-dist` + `app/src/main/assets/www` (`v4.18.0-2cf227d18d`, 5/5 targets) | **PASS (`5/5`)** |
| **QG-05** | `npm test` | 58 standalone + 173 production-import tests (**231/231**, incl. `P0-GE0033 #19`, `P0-GE0034 #20`, `P0-GE0034 #21`) | **PASS (`231/231`)** |
| **QG-06** | Full Playwright Chromium (`--workers=1`, `--trace=on`) | `ge0029-stabilization` (8, incl. 3-tab Test #8) + `p0-enterprise-foundation` (7) + `release-gate` (25) | **PASS (`40/40`, 40 traces)** |
| **QG-07** | Full Playwright WebKit (`--workers=1`, `--trace=on`) | `ge0029-stabilization` (8, incl. 3-tab Test #8) + `p0-enterprise-foundation` (7) + `release-gate` (25) + memory profile | **PASS (`40/40`, 40 traces)** |
| **QG-08** | `node scripts/run-ge0033-pg-verification.mjs` (Clean + Concurrency + V12 Upgrade) | Real PostgreSQL 15.20 (`auth.*` JWT shim): 8/8 clean migrations + `115/115` pgTAP + `4/4` concurrency + V12 3-migration upgrade (`100%` data preservation + `115/115` pgTAP) | **PASS (`115/115` + `4/4` + `115/115`)** |
| **QG-09** | Live Supabase Auth Read-Only Probe (`npzcweiphmyhtzxxnlov`, ZERO writes) | GoTrue `v2.199.0` health/settings (`anonymous_users: false`), ES256 JWKS `200`, anon `patients` `401/42501`, forged JWT `403/bad_jwt` | **PASS (READ-ONLY)** |
| **QG-10** | Authenticated Isolated Supabase Auth E2E (Sign-In/Refresh/Logout/Revoke) | Real isolated GoTrue session issuance & revocation against isolated Auth project | **NOT RUN** (no Docker / `supabase` CLI / `gotrue` / isolated project in sandbox) |
| **QG-11** | Android Release `#309` Compile & Fail-Closed Signing Gate | `gradle :app:compileReleaseKotlin :app:processReleaseResources` (`EXIT 0`), `:app:assembleRelease` fail-closed on missing `my-upload-key.jks`, `verify-apk-artifact.mjs --forbid-debug-signing` rejects `DentalCare.apk` | **PASS** |
| **QG-12** | Signed Stable Release Android APK (`my-upload-key.jks`, alias `upload`) | Final signed Release APK `#309` (`> 308`) with original signing identity | **BLOCKED / NOT RUN IN SANDBOX** (private upload keystore & passwords absent in sandbox) |
| **QG-13** | GitHub Repo Branch Protection & Environment Approval Settings | Repository Settings UI/API (`main` protection + `production-release` required reviewers) | **NOT RUN IN SANDBOX** (workflows hardened in code; repo settings documented for Owner) |
| **QG-14** | Device Upgrade (`308 -> 309`), Data Preservation & Rollback | Physical Android device install/upgrade/rollback verification | **NOT RUN IN SANDBOX** (requires Official Signed Release APK `#309` + device/ADB) |

---

## 2. Mandatory Monotonic Build & Live Upgrade Policy Gates (Candidate `#310`)

| Gate ID | Command / Target | Scope & Standards Covered | Status |
|---|---|---|---|
| **QG-15** | `scripts/ci-release-gate.mjs --compute-sequence` (6-Source Floor) & Workflows | Monotonic sequence (`#310` > `#309` > `#308`) checking live Web pointer, Android pointer, `apk-release.json`, GitHub Releases/tags (`android-latest`, `android-v*`), active Candidate artifacts, local repo baseline, and test-device floor (`MINA_INSTALLED_DEVICE_SEQUENCE`) under shared concurrency `"minadental-monotonic-release"` (`deploy.yml`, `android-apk.yml`, `release.yml`) | **PASS (Verified via `V8-12`, `V8-13`, `npm run sync:version:check`)** |
| **QG-16** | Android WebView Download Handoff, Resume Trigger & Full Local Verification (`v4.18.0-887ffd13df`, `#310`) | `Lifecycle.Event.ON_RESUME` -> `minadental:native-resume` foreground re-check, `pageshow` listener, `DownloadListener` + external `.apk` HTTPS release handoff, separated Installed vs. Available APK UI (`SettingsSection.tsx`, `ShellUpdateBanner.tsx`), zero `REQUEST_INSTALL_PACKAGES`; `npm audit --omit=dev --audit-level=high` (`0`), `npm run typecheck` (`0`), `npm run build`, `npm run verify:assets` (`51/51` HTTP 200 x 5 targets, `45` SHA-256 assets), `ci-release-gate --verify-local dist --verify-parity`, `npm test` (`68/68` + `182/182` = `250/250`), Chromium E2E (`44/44`), `gradle :app:compileReleaseKotlin :app:processReleaseResources` | **PASS (Local Candidate `#310`)** |
| **QG-17** | Definition of Done (`RELEASE_CHECKLIST.md` 8/8 Gates) | Remote CI signed Release APK (`my-upload-key.jks`, cert `bc16ca1f...`, Application ID `com.aistudio.auditpro.kxmfzq`), Full WebKit E2E on `ubuntu-24.04`, real device in-place upgrade + data preservation, and post-deploy `--verify-remote` | **BLOCKED / NOT RUN IN SANDBOX** (requires Owner push, CI signing secrets, `ubuntu-24.04` WebKit, and physical device verification) |


