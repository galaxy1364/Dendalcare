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
