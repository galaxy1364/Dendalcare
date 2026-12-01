# MINADENTAL / DENDALCARE — SESSION HANDOVER (GE-0034)

> **Session Date:** 2026-11-28
> **Order:** `GE-0034 — Final Release Hardening` (`Release Candidate #309 — READY FOR INDEPENDENT AUDIT`)
> **Active Writer (Sandbox):** Gemini (Execution Engineer)
> **Next Reviewer / Auditor:** ChatGPT (Chief Architect & Independent Auditor)
> **Final Approver:** Project Owner
> **Verified Canonical Target:** `galaxy1364/Dendalcare` · `feat/ge0019-adaptive-shell` · PR `#17` · HEAD `ecd58331af5d6d5f0264169afa9f475172c1189e`
> **Release Candidate Identity:** `v4.18.0` · Sequence `#309` (`> Official Build 308`) · `buildId: v4.18.0-2cf227d18d` · `androidVersionCode: 309`

---

## 0. GE-0034 Final Release Hardening Summary (5 Directives)

1. **Directive #1 — Clinical Draft Vault (Simultaneous IndexedDB + LocalStorage Failure, Fail-Closed Reopen & Multi-Tab):**
   - `src/services/security/clinicalDraftScope.ts`: Added `sessionId?: string | null` + `setClinicalDraftRuntimeSessionId()` / `getClinicalDraftRuntimeSessionId()` (auto-cleared on any non-authenticated status).
   - `src/services/authentication/authService.ts`: Derives non-reversible `opaqueSessionId` from active Supabase JWT `session_id`/`sid` claim (or hashed session token) and binds it into `clinicalDraftScope`.
   - `src/services/security/clinicalDraftVault.ts`:
     - Multi-channel zero-PHI pending-purge fence written ONLY on IndexedDB purge failure (`localStorage`, `sessionStorage`, `document.cookie` `SameSite=Strict`, Web `CacheStorage`) + IndexedDB key-store revoked tombstone (`revoked: true`). Normal saves/loads/clean purges write ZERO cookies/Web Storage/CacheStorage.
     - Synchronous pre-await capture of `purgeEpochCounter`, `authStatus`, `sessionId`, and `sessionScope` in `saveProtectedClinicalDraft()` to eliminate microtask logout-race bypasses.
     - Bound `sessionId` into `StoredEncryptedDraftRecord` AND AES-GCM AAD (`buildClinicalDraftAad`): even if ALL persistent storage channels fail simultaneously (`PURGE_SENTINEL_STORAGE_FAILED`), reopening into an unauthenticated state or new login session (`sessionId` mismatch) mathematically fails closed and auto-purges residual records.
     - Real cross-tab `BroadcastChannel(minadental-clinical-draft-vault-v1__<projectRef>)` + `window` `storage` listener immediately revokes keys, RAM, and mounted `FormEngine` volatile drafts (`minadental-draft-vault-purged`) across all open tabs.
   - Verified by **`P0-GE0034 #20`** + real 3-tab E2E **`ge0029-stabilization.spec.ts` Test #8** on BOTH Chromium (`5.6s`) and WebKit (`7.5s`).

2. **Directive #2 — CI/CD Hardening (No Audit Bypass, No Debug APK as Stable, Release Approval & Branch Guard):**
   - `.github/workflows/deploy.yml`: Removed `|| true` from `npm audit --omit=dev --audit-level=high` and `npx playwright install --with-deps chromium webkit`; removed `allow_debug_preview`, `qa_debug_preview_keystore`, and `assembleDebug` entirely; enforced fail-closed secret check + `:app:assembleRelease` + `--forbid-debug-signing` + `refs/heads/main` branch guard + `environment: production-release` / `github-pages`.
   - `.github/workflows/android-apk.yml`: Defaulted `channel` to `stable` (never `debug-preview`), enforced `refs/heads/main` + `environment: production-release` for `stable`, and isolated `debug-preview` behind `--prerelease` + `android-debug-preview`.
   - `.github/workflows/release.yml` & `.github/workflows/ci.yml`: Added `refs/heads/main` guard on `production-promotion` and added `sync:version:check` + fail-closed `npm audit --omit=dev --audit-level=high` to PR CI.
   - Added `docs/architecture/CI-CD-BRANCH-PROTECTION-AND-RELEASE-APPROVAL.md` documenting GitHub Branch Protection & Environment Required Reviewers for Owner confirmation (`NOT RUN` in sandbox).
   - Verified by **`P0-GE0034 #21`** + live `npm audit --omit=dev --audit-level=high` (`found 0 vulnerabilities`).

3. **Directive #3 — Full Cross-Browser Regression (`80/80`) & Real Supabase Auth Check:**
   - **Chromium (`--workers=1`):** **`40/40 PASS`** (`40` verified trace ZIPs).
   - **WebKit (`--workers=1`):** **`40/40 PASS`** (`40` verified trace ZIPs + `webkit-memory-profile.log`).
   - **Real PostgreSQL 15.20 (`auth.*` JWT shim):** Re-verified **`115/115` clean + `4/4` concurrency + `115/115` V12 upgrade PASS**.
   - **Live Supabase Auth Read-Only Probe (`npzcweiphmyhtzxxnlov`, ZERO writes):** **PASS** (GoTrue `v2.199.0`, `anonymous_users: false`, ES256 JWKS `200`, anon `patients` `401/42501`, forged JWT `403/bad_jwt`).
   - **Authenticated Isolated Supabase Auth E2E:** **`NOT RUN`** (no Docker / `supabase` CLI / `gotrue` / isolated Auth project available in sandbox).

4. **Directive #4 — Signed Release Android APK (`versionCode = 309 > 308`) with Original Signing Identity:**
   - `app/build.gradle.kts` keeps `versionCode = 309` (`> 308`) and original `signingConfigs.release` (`my-upload-key.jks`, alias `upload`) **100% untouched**.
   - `:app:compileReleaseKotlin`, `:app:processReleaseResources`, and `:app:lintVitalRelease` **PASSED (`EXIT 0`)** with embedded `#309` (`v4.18.0-2cf227d18d`) WebView assets.
   - `:app:assembleRelease` **FAILED CLOSED (`EXIT 1`)** specifically because private `my-upload-key.jks` + passwords are NOT present in the sandbox (proving zero fallback to `debug.keystore`).
   - `scripts/verify-apk-artifact.mjs --forbid-debug-signing` strictly rejected debug-signed `DentalCare.apk` (`EXIT 1`).
   - **Signed Release APK with Original Upload Keystore: `BLOCKED / NOT RUN IN SANDBOX`** (must be executed in protected GitHub Actions environment `production-release` or Owner machine holding `my-upload-key.jks` + `STORE_PASSWORD` + `KEY_PASSWORD`).

5. **Directive #5 — 100% Preservation of GE-0033 Fixes & Historical Archives:**
   - All GE-0033 fixes (`clinicalDraftVault` purge verification, V14 v2 SHA-256 idempotency hash + legacy V1 compat, complete rebuildable snapshot, V12 upgrade verification, explicit shim vs. live Auth boundary, monotonic `#309` sync) preserved intact and re-verified (`231/231` Node tests + `115/115` PG15 clean/upgrade).
   - Preserved root historical archives untouched (`GE-0029`, `GE-0031`; plus GE-0032/GE-0033 hashes recorded in audit history).
   - **NO PUSH — NO MERGE — NO DEPLOY — NO RELEASE UNTIL APPROVED.**

---

## 1. Continuity 069 — Permanent Engineering Lock (Build `415` Verified Live — `2026-12-01`)

- **Verified Published Baseline:** Version `4.18.0` · **Build `415`** (`v4.18.0-8d2adfeac7`, HEAD `9bb1949ce868815786bbbe39910a9be6e97b5d1e`) · **CI `#183`: SUCCESS** · **Deploy `#105`: SUCCESS** — **`398/398 PASS` in BOTH workflows** (`11` Catalog + `68` Standalone + `221` Production + `49` Chromium + `49` WebKit; `workers=1`, `retries=0`; official Android signing verified `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`; `47` remote web assets SHA-256 verified).
- **Permanent Pre-Push Contract:** Before EVERY Push, execute `npm run gate:prepush -- --clean-install` on the exact final source snapshot, preserving all `398` existing test identities and every newly added regression test (`ZERO` failures, `ZERO` unresolved flaky tests, `ZERO` crashes, `ZERO` unauthorized skips, `ZERO` test bypass, `ZERO` feature loss, `ZERO` data loss as a verified acceptance objective), and return actual logs and exact diff for independent ChatGPT approval.
- **Next Execution Phase (`GE-0036F — FOUNDATION CLOSURE`):**
  1. Preserve Build `415`.
  2. Complete actual branch protection and mandatory CI enforcement.
  3. Prevent production promotion before successful CI for the exact approved SHA.
  4. Complete mandatory clean-install enforcement.
  5. Preserve every historical regression test.
  6. Continue isolated evolutionary modular architecture.
  7. Complete the V1/V2 appointment pilot.
  8. Complete module capability catalogs and versioned public contracts.
  9. Continue comprehensive UI/UX and visual foundation auditing.
  10. Preserve all clinical, financial, and security safeguards.
- **Governance Lock:** **NO AUTOMATIC PUSH — NO UNAUTHORIZED MERGE — NO UNAUTHORIZED RELEASE — NO LIVE DB MUTATION.**

