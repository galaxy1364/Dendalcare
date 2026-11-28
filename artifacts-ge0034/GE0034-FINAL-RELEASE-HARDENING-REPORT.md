# GE-0034 — FINAL RELEASE HARDENING REPORT (`v4.18.0` / RC `#309`)

- **Date (UTC):** `2026-11-28`
- **Directive:** `GE-0034 — FINAL RELEASE HARDENING`
- **Canonical Repo / Branch / PR:** `galaxy1364/Dendalcare` · `feat/ge0019-adaptive-shell` · PR `#17` · Verified HEAD `ecd58331af5d6d5f0264169afa9f475172c1189e`
- **Build Identity:** `v4.18.0-2cf227d18d` (`releaseSequence: 309`, `androidVersionCode: 309 > Official Build 308`, `contentDigest: 2cf227d18d3d6bad17253f4b3944cdb430a74c73b56059edbf6d4957eaa6229c`)
- **Governance Rule:** **NO PUSH — NO MERGE — NO DEPLOY — NO RELEASE BEFORE INDEPENDENT APPROVAL** · **ZERO WRITES TO SHARED/PROD SUPABASE (`npzcweiphmyhtzxxnlov`)**

---

## 1. Executive Verdict Matrix (Strict Separation of `PASS` vs. `BLOCKED` / `NOT RUN`)

| # | GE-0034 Requirement | Verdict | Raw Evidence File(s) |
|---|---|---|---|
| **1A** | Clinical Draft Vault: Simultaneous IndexedDB + LocalStorage failure hardening + Fail-Closed reopen (multi-channel non-PHI fence: cookie/CacheStorage/sessionStorage + IDB key tombstone + `opaqueSessionId` AAD binding) | **PASS (LOCAL VERIFIED)** | `raw-logs/node-unit-tests.log` (`P0-GE0034 #20`, `P0-GE0033 #19`, `P0-GE0031 #16`) |
| **1B** | Clinical Draft Vault: Real 3-Tab E2E test (`BroadcastChannel` instant revocation on Tab 1 during Tab 2 dual IDB+LocalStorage failure + zero recovery & auto deferred purge on Tab 3 reopen) | **PASS (CHROMIUM & WEBKIT)** | `raw-logs/playwright-chromium-full.log` (Test #8), `raw-logs/playwright-webkit-part1-stabilization-p0.log` (Test #8), `traces/chromium/`, `traces/webkit/` |
| **2A** | CI/CD Workflows: Remove `npm audit \|\| true` bypass, remove ALL Debug APK fallback from `deploy.yml`, default `android-apk.yml` to `stable` with `--prerelease` isolation for `debug-preview`, enforce `refs/heads/main` + release approval environments (`production-release`, `production`, `github-pages`) | **PASS (WORKFLOWS & AUDIT)** | `raw-logs/npm-audit.log` (`0 vulnerabilities`), `raw-logs/node-unit-tests.log` (`P0-GE0034 #21`), `docs/architecture/CI-CD-BRANCH-PROTECTION-AND-RELEASE-APPROVAL.md` |
| **2B** | GitHub Repository Admin Settings (Branch Protection rule on `main` & Environment Required Reviewers UI/API) | **NOT RUN IN SANDBOX** | Requires Project Owner admin action on GitHub; exact settings documented in `docs/architecture/CI-CD-BRANCH-PROTECTION-AND-RELEASE-APPROVAL.md` |
| **3A** | Full Chromium Playwright Regression (`--workers=1`) | **PASS (`40/40`, 40 traces)** | `raw-logs/playwright-chromium-full.log` (`1..38`) + `raw-logs/playwright-chromium-tail-39-40.log` (`39..40`) + `traces/chromium/` |
| **3B** | Full WebKit Playwright Regression (`--workers=1`) | **PASS (`40/40`, 40 traces)** | `raw-logs/playwright-webkit-part1-stabilization-p0.log` (`15/15`) + `raw-logs/playwright-webkit-part2-release-gate.log` (`25/25`) + `raw-logs/webkit-memory-profile.log` + `traces/webkit/` |
| **3C** | Real PostgreSQL 15.20 Clean + Concurrency + V12 Upgrade (`auth.*` JWT shim) | **PASS (`115/115` + `4/4` + `115/115`)** | `raw-logs/pg15-verification.log` |
| **3D** | Live Supabase Auth Read-Only Probe (`npzcweiphmyhtzxxnlov`, ZERO writes) | **PASS (READ-ONLY)** | `raw-logs/supabase-auth-readonly-probe.log` (`GoTrue v2.199.0`, `anonymous_users: false`, ES256 JWKS `200`, anon `patients` `401/42501`, forged JWT `403/bad_jwt`) |
| **3E** | Authenticated Isolated Supabase Auth E2E (Sign-In, Refresh, Logout, Revocation against isolated GoTrue) | **NOT RUN IN SANDBOX** | `raw-logs/supabase-auth-readonly-probe.log` (`docker: NOT_INSTALLED`, `supabase: NOT_INSTALLED`, `gotrue: NOT_INSTALLED`, `ISOLATED_SUPABASE_URL: NO`) |
| **4A** | Android `#309` (`> 308`) Version Sync, Release Kotlin/Resources/LintVital Compilation, Fail-Closed Signing Gate & `--forbid-debug-signing` | **PASS** | `raw-logs/sync-version-check.log`, `raw-logs/android-release-readiness.log` (`ANDROID_RELEASE_COMPILE_EXIT_CODE=0`, `:app:assembleRelease` fails closed on missing `my-upload-key.jks`), `raw-logs/apk-forbid-debug-gate.log` |
| **4B** | Signed Stable Release APK with Original Upload Keystore (`my-upload-key.jks`, alias `upload`) | **BLOCKED / NOT RUN IN SANDBOX** | Private `my-upload-key.jks` + `STORE_PASSWORD` + `KEY_PASSWORD` do not exist in sandbox; `debug.keystore` was **strictly NOT substituted** |
| **4C** | Physical Device Install, Upgrade (`308 -> 309`), Data Preservation & Rollback | **NOT RUN IN SANDBOX** | Requires Official Signed Release APK `#309` + physical device / ADB |
| **5** | Preserve ALL GE-0033 Fixes & Historical Archives (`231/231` Node tests + `115/115` PG15 + `80/80` E2E) | **PASS** | `raw-logs/node-unit-tests.log`, `raw-logs/typecheck.log`, `raw-logs/vite-build.log`, `raw-logs/verify-assets.log`, `build-and-diff-identity.txt` |

---

## 2. Root Cause of Prior Interruption & Recovery Trace (`recovery-checkpoint.log`)

- A mid-turn container reset interrupted execution immediately after `npm ci` + `npx playwright install --with-deps chromium webkit` finished.
- On recovery, `node_modules` and Playwright browsers (`chromium-1169`, `webkit-2158`, `ffmpeg-1011`) were already intact (`0` redundant reinstalls).
- Checkpoint progression logged verbatim in `artifacts-ge0034/raw-logs/recovery-checkpoint.log`:
  - `CP1–CP3`: Environment & browser cache audit (`PASS`)
  - `CP4`: `sync:version:check`, `npm audit --omit=dev --audit-level=high`, `typecheck`, `vite build`, `verify:assets` (`PASS`)
  - `CP5`: `npm test` (`58` standalone + `173` production-import = **`231/231 PASS`**)
  - `CP6A`: Full Chromium Playwright `--workers=1` (**`40/40 PASS`**, `40` traces)
  - `CP6B`: Full WebKit Playwright `--workers=1` (**`40/40 PASS`**, `40` traces + `webkit-memory-profile.log`)
  - `CP7`: Android Release compile readiness (`EXIT 0`), fail-closed signing (`PASS`), `--forbid-debug-signing` (`PASS`), PG15 (`115/115` clean + `4/4` concurrency + `115/115` V12 upgrade), Read-Only Live GoTrue Probe (`PASS`).

---

## 3. Files Modified / Added in GE-0034 (Targeted Surgical Changes Only)

- `src/services/security/clinicalDraftScope.ts`
- `src/services/security/clinicalDraftVault.ts`
- `src/services/authentication/authService.ts`
- `src/design-system/primitives/FormEngine.tsx`
- `.github/workflows/deploy.yml`
- `.github/workflows/android-apk.yml`
- `.github/workflows/release.yml`
- `.github/workflows/ci.yml`
- `docs/architecture/CI-CD-BRANCH-PROTECTION-AND-RELEASE-APPROVAL.md`
- `docs/security/GE0032-INDEXEDDB-KEY-THREAT-MODEL.md`
- `tests/p0-architecture-accessibility.test.ts` (`P0-GE0034 #20`, `P0-GE0034 #21`)
- `tests/e2e/ge0029-stabilization.spec.ts` (Test #8: real 3-tab dual-failure fail-closed E2E)
- Governance docs: `PROJECT_STATE.md`, `HANDOVER.md`, `QUALITY_GATES.md`, `AUDIT_LOG.md`, `KNOWN_ISSUES.md`
- Evidence package: `artifacts-ge0034/`

---

## 4. Exact Production Signing Command (For Protected CI `production-release` or Owner Machine After Approval)

```bash
# On protected branch `main` inside GitHub Environment `production-release` (with secrets)
# OR locally on Owner workstation holding `my-upload-key.jks`:
export MINA_RELEASE_SEQUENCE=309
export KEYSTORE_PATH="$(pwd)/my-upload-key.jks"
export STORE_PASSWORD="<owner-store-password>"
export KEY_PASSWORD="<owner-key-password>"

npm ci
npm run sync:version:check
npm audit --omit=dev --audit-level=high
npm run build
npm run verify:assets
gradle :app:assembleRelease --no-daemon --stacktrace
node scripts/verify-apk-artifact.mjs \
  --apk app/build/outputs/apk/release/app-release.apk \
  --require-apksigner \
  --require-keytool \
  --forbid-debug-signing
```
