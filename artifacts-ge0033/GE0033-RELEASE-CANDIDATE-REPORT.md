# GE-0033 — TARGETED RELEASE BLOCKER CORRECTION & RELEASE CANDIDATE REPORT (`RC #309`)

- **Project:** MinaDental / Dendalcare (`galaxy1364/Dendalcare`, branch `feat/ge0019-adaptive-shell`, PR `#17`, canonical base `ecd58331af5d6d5f0264169afa9f475172c1189e`)
- **Release Candidate Identity:** `v4.18.0` · Sequence `#309` (`> Official Build 308`) · `buildId: v4.18.0-ee6e10e01f` · `contentDigest: ee6e10e01fa3f145b6a93f944de960c9f97c58c6417dec3f7112ad06a4149898`
- **Android Version & Signing:** `androidVersionCode = 309` (`> 308`), `versionName = "4.18.0"`; `app/build.gradle.kts` `signingConfigs` (`release` alias `upload`, `debugConfig`) and `buildTypes` **100% UNTOUCHED**
- **Governance Lock:** `NO PUSH — NO MERGE — NO DEPLOY — NO RELEASE UNTIL APPROVED` · **ZERO writes to live Supabase (`npzcweiphmyhtzxxnlov`)**

---

## 1. Five Targeted Release Blockers — Resolution & Proof

### Blocker #1 — `src/services/security/clinicalDraftVault.ts` (Lines 298–316)
- **Root Defect:** `idbClearAllStores()` and `purgeAllProtectedClinicalDrafts()` previously caught and swallowed IndexedDB purge errors, returning `void` even when `clear()`, `tx.onerror`, `tx.onabort`, or `open()` failed — leaving residual keys/ciphertexts potentially recoverable on subsequent loads or browser reopen.
- **Targeted Fix:**
  - Added `'INDEXEDDB_PURGE_FAILED'` and `'PURGE_INCOMPLETE_RECOVERY_BLOCKED'` to `DraftVaultErrorCode`.
  - `idbClearAllStores()` now returns `Promise<IdbPurgeResult>` (`{ ok, error, residualKeys, residualCiphertexts }`): explicitly handles `req.onerror`, `tx.onerror`, `tx.onabort`, and `open()` failure; falls back to `idbDeleteStrict(STORE_KEYS, KEY_RECORD_ID)` + `indexedDB.deleteDatabase(VAULT_DB_NAME)`; and runs post-purge `idbCount` verification across both `draft_keys` and `draft_ciphertexts`.
  - `purgeAllProtectedClinicalDrafts()` now returns `Promise<boolean>`: returns `true` and clears the pending-purge sentinel ONLY when both stores are verified empty (`0` keys, `0` ciphertexts); returns `false`, records `INDEXEDDB_PURGE_FAILED` (`minadental-draft-vault-error`), and writes a non-PHI pending-purge sentinel (`minadental_vault_pending_purge_v1__<projectRef>`) ONLY on purge failure (`localStorage` remains completely empty during normal save/load/successful purge).
  - `loadProtectedClinicalDraft()` and `saveProtectedClinicalDraft()` check `isVaultPurgePending()` before any decrypt/write: if pending purge is set (including after full browser close/reopen!), recovery fails closed (`PURGE_INCOMPLETE_RECOVERY_BLOCKED`, returns `null` / `false`), NEVER returns pre-logout residual data, and automatically retries deferred purge until stores are verified empty.
- **Automated Verification (`PASS`):**
  - `P0-GE0033 #19` in `tests/p0-architecture-accessibility.test.ts` (logged in `artifacts-ge0033/raw-logs/node-unit-tests.log`): tests IndexedDB `clear_error`, asserts `purgeAllProtectedClinicalDrafts() === false`, verifies `INDEXEDDB_PURGE_FAILED`, verifies zero PHI in sentinel, simulates full browser close/reopen (`resetClinicalDraftVaultMemoryForBrowserReopenTest()`), proves residual draft is NEVER recovered while IDB is broken OR after IDB recovers, proves deferred purge cleans all residual keys/ciphertexts + sentinel to `0`, and confirms clean post-purge draft saves work.

### Blocker #2 — V14 Appointment RPC (`supabase/migrations/20261129000000_v14_transactional_scheduling_and_clinical_journey.sql`, Lines 387–397)
- **Root Defect:** `v_payload_hash := md5(... || '|' || ...)` omitted `p_title` and `p_notes` and used ambiguous pipe-delimited string concatenation vulnerable to boundary shifts.
- **Targeted Fix:**
  - Replaced with structured canonical SHA-256 `v2:` hash:
    ```sql
    v_payload_hash := 'v2:' || encode(
      extensions.digest(
        convert_to(
          jsonb_build_object(
            'tenant_id', p_tenant_id,
            'branch_id', p_branch_id,
            'appointment_id', p_appointment_id,
            'patient_id', p_patient_id,
            'staff_id', p_staff_id,
            'title', p_title,
            'appointment_date', p_appointment_date,
            'appointment_time', p_appointment_time,
            'duration_min', p_duration_min,
            'type', p_type,
            'status', p_status,
            'room', p_room,
            'notes', p_notes
          )::text,
          'UTF8'
        ),
        'sha256'
      ),
      'hex'
    );
    ```
  - Preserved backward compatibility for pre-existing legacy V1 MD5 rows (`v_existing.payload_hash NOT LIKE 'v2:%'`): validates legacy MD5 hash AND verifies `p_title` and `p_notes` against stored `v_existing.response_payload->'appointment'` (`IS DISTINCT FROM` raises `23505` conflict).
- **Automated Verification (`PASS`):**
  - Real PostgreSQL 15.20 `pgTAP` assertions **`#109`–`#115`** in `supabase/tests/ge0032_real_postgresql_rls_and_rpc.pgtap.sql` (verified on BOTH clean and V12-upgraded databases): 67-char `v2:` SHA-256 format, `p_title`-only modification `23505`, `p_notes`-only modification `23505`, `p_notes` non-null->NULL `23505`, pipe-delimiter shift (`'A|B'`/`'C'` vs `'A'`/`'B|C'`) `23505`, clean legacy V1 MD5 replay, and tampered legacy V1 `p_title` `23505`.

### Blocker #3 — Complete Rebuildable Full Source Snapshot
- **Targeted Fix:** `minadental-ge0033-release-candidate.zip` packages ALL real workspace build, config, CI/CD, and Android/Gradle files directly from disk (zero invented/guessed files):
  - Web/TS/Tailwind/Vite/Test configs: `package.json`, `package-lock.json`, `bun.lock`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `tailwind.config.js`, `postcss.config.js`, `vite.config.ts`, `playwright.config.ts`, `index.html`, `version.json`, `manifest.json`, `sw.js`, `metadata.json`, `.env.example`, `.gitignore`, `.nojekyll`.
  - CI/CD workflows: `.github/workflows/android-apk.yml`, `ci.yml`, `deploy.yml`, `release.yml`.
  - Android & Gradle infrastructure: `build.gradle.kts`, `settings.gradle.kts`, `gradle.properties`, `version.properties`, `gradle/libs.versions.toml`, `gradle/wrapper/gradle-wrapper.properties`, `build_verified_aligned_apk.py`, `app/build.gradle.kts`, `app/proguard-rules.pro`, `app/.gitignore`, `app/src/main/AndroidManifest.xml`, `app/src/main/java/**`, `app/src/main/res/**`, `app/src/test/**`, `app/src/androidTest/**`.
  - Firebase & Supabase config/migrations/tests: `firebase.json`, `firestore.rules`, `firebase-blueprint.json`, `supabase/**`.
  - Application source, scripts, tests, docs, icons, and GE-0033 evidence: `src/**`, `public/**`, `scripts/**`, `tests/**`, `docs/**`, `artifacts-ge0033/**`, root governance `.md` files and static icons.
- **Explicit Security Exclusions (Zero Secrets / Zero Bloat):**
  - Excluded `app/google-services.json` (contains Firebase API key; `app/build.gradle.kts` sets `missingGoogleServicesStrategy = WARN`), `.env` / `.env.local`, `debug.keystore` / `debug.keystore.base64` / `*.jks`, prebuilt binaries (`DentalCare.apk`, `*.idsig`), and regenerable build directories (`node_modules/`, `dist/`, `gh-pages-dist/`, `app/build/`, `app/src/main/assets/www/`).

### Blocker #4 — Existing V12 3-Migration Upgrade Path Verification
- **Targeted Fix:** Implemented Track 2 (`minadental_ge0033_upgrade`) in `scripts/run-ge0033-pg-verification.mjs`:
  1. Applies ONLY the 3 applied V12 migrations (`v12_empty_clinic_foundation.sql`, `v12_advisor_hardening.sql`, `v12_rpc_grants.sql`).
  2. Populates synthetic existing clinic & financial records across 11 tables (`clinic_tenants`, `clinic_branches`, `clinic_memberships`, `staff`, `patients`, `appointments`, `treatments`, `payments`, `finance_transactions`, `inventory`, `staff_salaries`).
  3. Applies the 5 incremental upgrade migrations (`v14`, `v15`, `v16`, `ge0004`, `ge0007`) in-place.
  4. Proves 100% row preservation across all 11 tables, non-destructive V16 defaults (`IRR_TOMAN:0`) on pre-existing V12 `payments`, real `book_or_update_appointment_v14` & `post_patient_payment_v16` execution against pre-existing V12 patient/treatment (including lazy `service_charges` materialization `3000000:2000000`), and **115/115 pgTAP PASS** on the upgraded database.
- **Raw Evidence:** `artifacts-ge0033/raw-logs/pg-upgrade-from-v12.log`, `artifacts-ge0033/raw-logs/pgtap-upgraded-v12-results.log`.

### Blocker #5 — Explicit Distinction Between Local PostgreSQL `auth.*` Shim & Live Supabase Auth
- **Local PostgreSQL 15.20 (`auth.*` JWT Shim) — `PASS`:** Verifies real PostgreSQL 15.20 RLS (`ENABLE` + `FORCE ROW LEVEL SECURITY`), grants, `SECURITY DEFINER`, triggers, advisory locks, unique constraints, double-entry accounting, and `auth.uid()`/`auth.role()`/`auth.jwt()` reading `current_setting('request.jwt.claims', true)` including `exp` expiry enforcement.
- **Live Supabase Auth / GoTrue — `NOT RUN`:** Real GoTrue JWT signing/minting, JWKS verification, refresh token rotation, email/OAuth sign-in, and PostgREST edge auth are **NOT RUN** in this isolated sandbox and must be verified against the real Supabase development/staging instance during controlled post-approval deployment.

---

## 2. Complete Honest Verification Ledger (`PASS` / `NOT RUN`)

| Verification Check | Status | Raw Evidence |
|---|---|---|
| Real PG 15.20 Clean Install (`minadental_ge0033_clean`, Local `auth.*` JWT Shim) | **PASS** (`8/8` migrations, `115/115` pgTAP, `4/4` concurrency) | `pg-clean-migrations-apply.log`, `pgtap-clean-results.log`, `pg-concurrency-atomic.log` |
| Real PG 15.20 Existing V12 Upgrade (`minadental_ge0033_upgrade`, Local `auth.*` JWT Shim) | **PASS** (100% rows preserved, V14/V16 RPCs, `115/115` pgTAP) | `pg-upgrade-from-v12.log`, `pgtap-upgraded-v12-results.log` |
| `npm run sync:version:check` (Web + Android RC `#309` parity) | **PASS** | `sync-version-check.log` |
| `npm run typecheck` (`tsc --noEmit -p tsconfig.app.json`) | **PASS** (`0` errors) | `typecheck.log` |
| `npm run build` (`v4.18.0-ee6e10e01f`, RC `#309`) | **PASS** | `build-rc309.log` |
| `npm run verify:assets` (5/5 deployment targets) | **PASS** (`5/5`) | `verify-assets.log` |
| `npm test` (`58` audit/SW + `171` production tests, incl. `P0-GE0033 #19`) | **PASS** (`229/229`) | `node-unit-tests.log` |
| Targeted Playwright Chromium (`ge0029-stabilization` + `p0-enterprise-foundation`) | **PASS** (`14/14`, traces captured) | `playwright-chromium-targeted.log`, `traces/chromium/**` |
| Targeted Playwright WebKit (`ge0029-stabilization`, `--workers=1`) | **PASS** (`7/7`, traces captured) | `playwright-webkit-targeted.log`, `traces/webkit/**` |
| Live Supabase Auth / GoTrue | **NOT RUN** | Sandbox lacks live GoTrue / PostgREST service |
| `supabase test db` CLI Wrapper | **NOT RUN** | Docker & Supabase CLI not installed in sandbox |
| Local `git diff` / `git status` | **NOT RUN** | No `.git` directory in sandbox; exact `diff -ruN` from GE-0032 verified snapshot provided in `artifacts-ge0033/ge0032-to-ge0033.diff` |
| Unchanged Playwright `release-gate.spec.ts` (25 Chromium + 25 WebKit) & WebKit `p0-enterprise-foundation` (7) | **NOT RUN (targeted scope)** | Previously `39/39` Chromium + `39/39` WebKit on GE-0032; omitted in GE-0033 per targeted-change scope |
| Signed Android Release APK (`assembleRelease`) | **NOT RUN** | Requires private CI upload keystore secrets (`KEYSTORE_PATH`, `STORE_PASSWORD`, `KEY_PASSWORD`) |
| Remote Supabase Writes / Git Push / Merge / Deploy / Release | **NOT RUN** | Strictly prohibited until approved |

---

## 3. Preserved Historical Archives (Bit-for-Bit Unchanged)

- `minadental-ge0029-enterprise-stabilization.zip`: `a6895339a70561cd906a38f547bdd8b296489156de76553415c772bb9720faa5`
- `minadental-ge0031-full-source-snapshot.zip`: `77225280699da53b81e0ea9fc6d3ebfb214123c321a2f813e178657ce8de1b9e`
- `minadental-ge0032-postgresql-security-verification.zip`: `d70f27a0b5d2fecf32deacc6f6b7d3663a1e369e2fc0054be468f30d64a38af5`
