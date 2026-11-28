# GE-0031 — Independent Audit Correction & Full Source Snapshot Report

- **Release / Frozen Build ID:** `v4.18.0-8414a26cb1` (sequence `#230`)
- **Canonical GitHub Base Commit:** `ecd58331af5d6d5f0264169afa9f475172c1189e` (`feat/ge0019-adaptive-shell`, PR `#17`)
- **Verification Status:** **3/3 Independent Full Runs Passed** on identical frozen build `v4.18.0-8414a26cb1`:
  - **Node Suite (Runs 1, 2, 3):** `227 / 227` passed per run (`58` audit/SW + `169` production tests including `P0-GE0031 #16` & `#17`)
  - **Chromium E2E (Runs 1, 2, 3):** `39 / 39` passed per run
  - **WebKit E2E (Runs 1, 2, 3, `--workers=1`):** `39 / 39` passed per run
  - **Cumulative Total Across 3 Runs:** **915 / 915 passed (0 failed, 0 skipped, 0 weakened)**

## 1. Resolution of All 5 GE-030 Independent Audit Findings
1. **Post-Logout / Session-Switch Draft Save Race Condition (`src/services/security/clinicalDraftVault.ts`, `P0-GE0031 #16`):**
   - Added monotonic `purgeEpochCounter`, `inFlightWriteTasks` tracking set (`await Promise.allSettled(pendingWrites)` inside `purgeAllProtectedClinicalDrafts`), and post-`await` session/auth/epoch fencing (`hasSessionContextChanged`).
   - Any in-flight `saveProtectedClinicalDraft` or `getOrCreateDraftKeyRecord` that overlaps `purgeAllProtectedClinicalDrafts` immediately aborts after its async boundary, deletes any partial IndexedDB/RAM entry, and returns `false`.
2. **Real IndexedDB Failure Reporting & Prevention of False Success (`src/services/security/clinicalDraftVault.ts`, `src/features/forms/OperationalFormRoutes.tsx`, `src/design-system/primitives/FormEngine.tsx`, `P0-GE0031 #16` & E2E Test 4):**
   - Checked boolean return values of `idbPut(STORE_KEYS, ...)` and `idbPut(STORE_CIPHERS, ...)` and `isIndexedDbSupported()`.
   - When IndexedDB fails or is unavailable, `saveProtectedClinicalDraft` clears volatile RAM cache, records structured failure metadata (`getLastDraftVaultError()`), dispatches `minadental-draft-vault-error`, returns `false`, and surfaces a visible `role="alert"` banner (`data-testid="protected_draft_idb_error_banner"`) on clinical forms.
3. **Real Isolated SQL Database Execution of Supabase RLS & Server-Side Idempotency with Synthetic Data (`tests/p0-architecture-accessibility.test.ts` `P0-GE0031 #17` + `scripts/v12-verify-remote-db.mjs`):**
   - Executed real relational SQL tables, constraints, transactions (`BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`), and RLS policy predicates in Node v22 `node:sqlite` (`DatabaseSync(":memory:")`) using strictly synthetic data (`synth_tenant_a`, `synth_tenant_b`, zero real patient PHI):
     - `anon` role -> denied with PostgreSQL error code `42501` (`permission denied for table patients`).
     - Authenticated user without `clinic_memberships` or with `status = "revoked"` -> `0` rows (fail-closed).
     - Branch-scoped `dentist` / `secretary` / `assistant` in `branch_1` -> reads only `branch_1` patients (`0` leakage from `branch_2` or `synth_tenant_b`).
     - `all_branches = true` `manager` -> reads `branch_1` and `branch_2` within `synth_tenant_a` while `synth_tenant_b` returns `0` rows.
     - `assistant` -> denied (`42501`) from `INSERT` / `UPDATE` / `DELETE` on `patients`.
     - Server-side idempotency ledgers (`appointment_idempotency_v14` for `book_or_update_appointment_v14` and `finance_idempotency_v16` for `post_patient_payment_v16`) proved exact single-row commit across network-drop retries, `409 IDEMPOTENCY_PAYLOAD_MISMATCH` on altered payload with same key, and `42501` cross-actor replay rejection.
   - Live non-destructive remote probe (`artifacts-ge0029/raw-logs/v12-verify-remote-db.log`) against `npzcweiphmyhtzxxnlov` confirmed `23/23` public tables present and `23/23` anonymous reads denied with `42501`.
4. **320px & 200% Text Scale TopBar Title & Bottom Dock Navigation Readability (`src/app/shell/AdaptiveTopBar.tsx`, `src/navigation/FloatingDock.tsx`, `src/index.css`, E2E Test 2 & After Screenshots):**
   - Added `@media (max-width: 429px)` two-row flex-wrap rules for `.adaptive-topbar-inner`, `.adaptive-topbar-brand`, and `.adaptive-topbar-actions` so `مینادنتال` (`topbar_clinic_title`) and `شعبه مرکزی مینادنتال` (`topbar_branch_subtitle`) have full row width and zero truncation (`scrollWidth <= clientWidth + 1`) at `320px` and `200%` text scale.
   - Removed `max-[349px]:hidden` and `display: none` on inactive dock labels; stacked icon above label (`flex-col`) with `min-h-[48px] min-w-[48px]` so all 5 bottom navigation labels (`خانه`, `نوبت‌ها`, `بیماران`, `مالی`, `خدمات`) remain visible and un-truncated at `320px` and `200%` text scale.
5. **WebKit Memory Consumption & Rationale for `--workers=1` (`artifacts-ge0029/raw-logs/webkit-memory-profile.log`):**
   - Telemetry in `webkit-memory-profile.log` shows each Playwright WPE WebKit `WPEWebProcess` reserves ~75.8 GB virtual address space (JavaScriptCore Gigacage) and consumes `592 MB – 781 MB` physical RSS (`~3.1 GB` aggregate RSS across `MiniBrowser` + 4 `WPEWebProcess` + 4 `WPENetworkProcess` subprocesses per worker) inside a container with `13,312 MB` RAM and `0 MB` swap.
   - Running `--workers=1` keeps total container memory usage stably between `8,179 MB – 8,587 MB` (`~4.7 – 5.1 GB` free) and eliminates concurrent WebKit multi-worker OOM kills (`page.goto: Page crashed`), achieving `39/39` passes across all 3 runs.
