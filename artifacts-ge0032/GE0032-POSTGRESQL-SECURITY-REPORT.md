# GE-0032 — Real PostgreSQL 15.20 Security Verification Report

- **Order ID:** `GE-0032 — REAL POSTGRESQL SECURITY VERIFICATION`
- **Project:** MinaDental / Dendalcare (`v4.18.0`, sequence `#230`, branch `feat/ge0019-adaptive-shell`, PR `#17`)
- **Database Engine Executed:** **Real PostgreSQL 15.20** (`PostgreSQL 15.20 (Debian 15.20-0+deb12u1)`) + **pgTAP 1.2.0** + **`pg_prove 3.36`**
- **Execution Isolation:** Strictly local isolated instance (`/tmp:55432`, database `minadental_ge0032_test`) with **100% synthetic test fixtures**. **ZERO connections or writes to live/production Supabase database (`npzcweiphmyhtzxxnlov`).**
- **Supabase CLI Honesty Disclosure:** Neither `supabase` CLI nor Docker daemon is installed in this sandbox container, so the `supabase test db` CLI wrapper itself was **NOT RUN**; instead, the exact real PostgreSQL 15.20 database engine, Supabase `anon`/`authenticated`/`service_role` roles, `auth.uid()` (with real JWT `exp` enforcement), `pgcrypto`, `pgTAP`, all 8 real SQL migration files, `pg_prove`, and multi-connection `psql` concurrency sessions were executed directly against real PostgreSQL 15.20.
- **Release Gate:** `NO PUSH — NO MERGE — NO DEPLOY — NO RELEASE — NO P1`

---

## 1. Reclassification of SQLite Test (Requirement #1)

- Test **`P0-GE0031 #17`** in `tests/p0-architecture-accessibility.test.ts` (backed by in-memory `node:sqlite`) has been explicitly reclassified and retitled as:
  > `P0-GE0031 #17 [SIMULATION — SQLite Unit Test, NOT Real PostgreSQL RLS]`
- It is retained solely as a fast unit-level contract simulation and is **never** counted as real PostgreSQL RLS verification.
- Authoritative real PostgreSQL RLS & RPC verification is now provided by:
  - `supabase/tests/ge0032_real_postgresql_rls_and_rpc.pgtap.sql` (**108 pgTAP assertions**)
  - `scripts/run-ge0032-pg-verification.mjs` (full migration apply + `pg_prove` + **4 true multi-connection concurrency & atomic rollback tests**)

---

## 2. Real PostgreSQL 15 Defects Uncovered & Fixed During Migration Application (Requirement #2)

Running the real migration chain (`v12_empty_clinic_foundation.sql` -> `v12_advisor_hardening.sql` -> `v12_rpc_grants.sql` -> `v14` -> `v15` -> `v16` -> `ge0004` -> `ge0007`) on PostgreSQL 15.20 immediately uncovered **5 genuine production-breaking / security defects** that static checks and SQLite simulation had missed:

1. **V15 & V16 Column `DEFAULT` Syntax Crash on PostgreSQL 15:**
   - Multiple columns used `DEFAULT (SELECT auth.uid())`, which fails on real PostgreSQL 15 with `ERROR: cannot use subquery in DEFAULT expression`.
   - **Fix:** Replaced with valid `DEFAULT auth.uid()` across V15 (`clinical_encounters`, `patient_allergy_reviews`, `odontogram_observations`, `clinical_notes`, `patient_consents`) and V16 (`service_charges`, `payment_allocations`, `journal_entries`, `financial_audit_events`). Also guarded `TG_OP = 'DELETE'` before accessing `NEW` in `private.enforce_clinical_note_lifecycle()`.
2. **GE-0004 Parameter Rename Crash & V11/V12 Table Name Mismatch:**
   - `20261202000000_ge0004` renamed `app_authorize_clinic_op` parameters from `(table_category, record_owner_user_id)` (live V12 signature) to `(domain, record_owner)`, failing `CREATE OR REPLACE FUNCTION` on PostgreSQL 15, and unconditionally targeted V11 `public.tenants` instead of guarding V12 `public.clinic_tenants`.
   - **Fix:** Preserved exact V12 parameter names `(target_tenant, target_branch, table_category, op, record_owner_user_id)` and guarded both `public.tenants` and `public.clinic_tenants` inside an existence-checked `DO` block.
3. **V14 `book_or_update_appointment_v14` `SECURITY INVOKER` + `private` Schema Permission & Cross-Actor Visibility Defect:**
   - `book_or_update_appointment_v14` was `SECURITY INVOKER` yet called `private.record_appointment_idempotency_v14(...)` in revoked schema `private`, and read `appointment_command_idempotency` under caller RLS (hiding another actor's row instead of raising `MINA_APPT_IDEMPOTENCY_ACTOR_MISMATCH`).
   - **Fix:** Switched `book_or_update_appointment_v14` to `SECURITY DEFINER` (with strict `auth.uid()` check, `app_resolve_verified_role` role gate, explicit patient `(tenant_id, branch_id)` scope validation, and `CREATE SCHEMA IF NOT EXISTS private`).
4. **V16 Missing `created_by` Columns & Concurrent Idempotency Race:**
   - `v12_empty_clinic_foundation.sql` lacked `created_by uuid` on `payments` and `finance_transactions`, causing `post_patient_payment_v16` to fail on real PostgreSQL.
   - `post_patient_payment_v16` lacked `pg_advisory_xact_lock` before checking `finance_command_idempotency`, allowing simultaneous first-time callers with the same key to collide with raw `23505` instead of clean replay.
   - **Fix:** Added `ADD COLUMN IF NOT EXISTS created_by uuid` to both tables, cast `t.performed_at::date`, and added transaction-scoped `pg_advisory_xact_lock(hashtext('mina_fin_idemp:...'))` before idempotency lookup.
5. **GE-0004 / GE-0007 RBAC Policy Drift (`assistant` & `secretary` Over-Permissioning — Requirement #4):**
   - Detailed in Section 3 below.

---

## 3. Reconciliation of `assistant` & Role Write Permissions Against Approved Policy (Requirement #4)

### Root Cause of Previous Report Contradiction
- **Approved Canonical Policy** (`supabase/baselines/v12_empty_clinic_foundation.sql` lines 45–53 + `src/services/permissions/accessControl.ts`):
  - `patients`: `SELECT` = all 4 roles; `INSERT`/`UPDATE` = `manager, dentist, secretary` (**`assistant` DENIED**); `DELETE` = `manager` ONLY.
  - `appointments` (V14 tightened): `SELECT` = all 4 roles; `INSERT`/`UPDATE` = `manager, dentist, secretary` (**`assistant` DENIED**); `DELETE` = `manager` ONLY.
  - `clinical` (`treatments`, `treatment_services`, `lab_orders`, `implants`, `tooth_conditions`): `SELECT` = all 4 roles; `INSERT`/`UPDATE` = `manager, dentist` (**`secretary` & `assistant` DENIED**); `DELETE` = `manager` ONLY.
  - `operations` (`inventory`, `reminders`, `messages`): `SELECT` = all 4 roles; `INSERT`/`UPDATE` = `manager, dentist, secretary, assistant` (**`assistant` ALLOWED**); `DELETE` = `manager` ONLY.
  - `billing` (`payments`, `installments`, `checks`, `safteh`): `manager` full; `secretary` `SELECT`/`INSERT` ONLY (**`UPDATE`/`DELETE` DENIED**); `dentist` & `assistant` **DENIED**.
  - `ledger` (`finance_transactions`): **`manager` ONLY** (`dentist`, `secretary`, `assistant` **DENIED**).
  - `payroll` (`staff_salaries`, `staff_shares`): `manager` full; `dentist` own-row `SELECT` ONLY (`auth_user_id = auth.uid()`); `secretary` & `assistant` **DENIED**.
  - `admin` (`staff`, `clinic_settings`, `advertisements`): `SELECT` = all 4 roles; writes = `manager` ONLY.
  - V15 Clinical Addenda: `assistant` may `INSERT` `draft` `clinical_notes` (cannot sign/amend/update/delete) and append-only `INSERT` `odontogram_observations` (cannot update/delete).
- **What Had Drifted:** `20261202000000_ge0004` had accidentally dropped `'patients'` & `'operations'`, granted `assistant` and `secretary` write access to `'clinical'`, granted `secretary` `UPDATE` on `'billing'` and `SELECT/INSERT` on `'ledger'`, and `20261203000000_ge0007` bound `patients_*` policies to `'clinical'` instead of `'patients'`.
- **Reconciliation Applied & Verified in PostgreSQL 15.20 (`pgTAP` Tests #31–#88):**
  - `20261202000000_ge0004` restored the exact approved 7-category V12 policy (`patients`, `clinical`, `operations`, `billing`, `ledger`, `payroll`, `admin`).
  - `20261203000000_ge0007` rebound `patients_select/insert/update/delete` to `'patients'` and removed over-broad DML grants on `clinic_memberships` and V15 append-only tables.

---

## 4. Verified Real PostgreSQL 15.20 RLS Matrix (Requirement #3 — 108/108 pgTAP PASS)

| Role / Session State | `patients` (S/I/U/D) | `appointments` (S/I/U/D) | `treatments` (S/I/U/D) | `inventory` (S/I/U/D) | `payments` (S/I/U/D) | `finance_transactions` (S/I/U/D) | `staff_salaries` (S/I/U/D) | `staff` (S/I/U/D) |
|---|---|---|---|---|---|---|---|---|
| `anon` | DENY (42501) | DENY (42501) | DENY (42501) | DENY (42501) | DENY (42501) | DENY (42501) | DENY (42501) | DENY (42501) |
| Expired JWT (`exp < now`) | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 |
| Revoked (`active=false`) | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 | 0 / 42501 / 0 / 0 |
| `manager (all_branches=true)` | Own tenant all branches: S/I/U/D (Foreign tenant: 0/42501) | S/I/U/D | S/I/U/D | S/I/U/D | S/I/U/D | S/I/U/D (posted immutable) | S/I/U/D | S/I/U/D |
| `manager (branch-scoped)` | Own branch ONLY: S/I/U/D (Sibling branch: 0/42501) | S/I/U/D | S/I/U/D | S/I/U/D | S/I/U/D | S/I/U/D (posted immutable) | S/I/U/D | S/I/U/D |
| `dentist` | S / I / U / DENY | S / I / U / DENY | S / I / U / DENY | S / I / U / DENY | DENY ALL | DENY ALL | Own S ONLY | S / DENY writes |
| `secretary` | S / I / U / DENY | S / I / U / DENY | S / DENY writes | S / I / U / DENY | S / I / DENY U,D | DENY ALL | DENY ALL | S / DENY writes |
| `assistant` (reconciled) | S / **DENY I,U,D** | S / **DENY I,U,D** | S / **DENY I,U,D** | S / **I / U** / DENY D | DENY ALL | DENY ALL | DENY ALL | S / DENY writes |

---

## 5. Real PostgreSQL RPC Concurrency & Atomic Rollback Results (Requirement #5)

Raw logs: `artifacts-ge0032/raw-logs/pgtap-results.log` and `artifacts-ge0032/raw-logs/pg-concurrency-atomic.log`.

- **Concurrency A (`book_or_update_appointment_v14`, 4 simultaneous sessions, identical `client_request_id`):**
  - `fresh=1`, `replay=3`, `uniqueAppointmentId=1`, `appointments rows=1`, `appointment_command_idempotency rows=1`.
- **Concurrency B (`book_or_update_appointment_v14`, 2 simultaneous sessions, different keys competing for exact same chair/time):**
  - `winner=1`, `MINA_APPT_CONFLICT (23P01)=1`, `appointments rows=1`, `idempotency rows=1` (loser rolled back atomically).
- **Concurrency C (`post_patient_payment_v16`, 4 simultaneous sessions, identical `idempotency_key`):**
  - `fresh=1`, `replay=3`, `uniquePaymentId=1`, `payments=1`, `journal_entries=1`, `finance_transactions=1`, `finance_command_idempotency=1`, balanced double-entry `debit:credit = 1500000:1500000`.
- **Concurrency D (`post_patient_payment_v16`, 2 simultaneous sessions racing for final 500,000 open balance):**
  - `winner=1`, `MINA_FIN_CHARGE_OVERPAID (22023)=1`, loser atomically rolled back across all tables (`allocated=2000000/2000000`, `payments=2`, `journals=2`, `tx=2`, `idem=2`).
- **Additional pgTAP RPC Proofs (#88–#108):**
  - Modified payload with reused key -> `23505` (both scheduling & payment).
  - Cross-actor replay -> `42501` (both scheduling & payment).
  - Closed business day (`reconcile_day_close_v16('close')`) -> `42501` (`MINA_FIN_PERIOD_CLOSED`) with 0 orphan rows.

---

## 6. IndexedDB Encryption Key Threat Model & Test (Requirement #6)

- Formal threat model: `docs/security/GE0032-INDEXEDDB-KEY-THREAT-MODEL.md`
- Automated test: `P0-GE0032 #18` in `tests/p0-architecture-accessibility.test.ts` (verifies `extractable === false`, `exportKey('raw')` & `exportKey('jwk')` rejection, zero plaintext at rest, cross-patient AAD & bit-flip rejection, and complete key+ciphertext cryptographic erasure on logout).

---

## 7. Complete GE-0032 Verification Ledger (Zero Unexecuted Tests Marked PASS)

| Gate / Check | Status | Exact Result | Raw Log / Artifact |
|---|---|---|---|
| TypeScript (`npm run typecheck`) | **PASS** | `0` errors | `artifacts-ge0032/raw-logs/node-unit-tests.log` |
| Node Unit & Production-Import Tests (`npm test`) | **PASS** | **228/228** (`58/58` `node:test` + `170/170` production-import incl. `#16`, `[SIMULATION] #17`, `#18`) | `artifacts-ge0032/raw-logs/node-unit-tests.log` |
| Real PostgreSQL 15.20 Migration Chain | **PASS** | **8/8** migrations applied cleanly on isolated `/tmp:55432` | `artifacts-ge0032/raw-logs/pg-migrations-apply.log` |
| Real PostgreSQL 15.20 pgTAP (`pg_prove 3.36`) | **PASS** | **108/108** assertions passed (all roles, Cross-Tenant, Cross-Branch, Expired JWT, Revoked, RPCs) | `artifacts-ge0032/raw-logs/pgtap-results.log` |
| Real PostgreSQL 15.20 Parallel Concurrency & Atomic Rollback | **PASS** | **4/4** multi-connection parallel tests passed | `artifacts-ge0032/raw-logs/pg-concurrency-atomic.log` |
| Playwright Chromium E2E Regression | **PASS** | **39/39** passed (`1.6m`) | `artifacts-ge0032/raw-logs/playwright-chromium.log` |
| Playwright WebKit E2E Regression (`--workers=1`) | **PASS** | **39/39** passed (`3.9m`) | `artifacts-ge0032/raw-logs/playwright-webkit.log` |
| Playwright Chromium Trace Capture (`--trace=on`) | **PASS** | **14/14** passed (`ge0029` + `p0`), 14 `.zip` traces + 12 PNG screenshots archived | `artifacts-ge0032/traces/chromium/`, `artifacts-ge0032/screenshots/` |
| `supabase test db` CLI Wrapper | **NOT RUN** | `supabase` CLI & Docker daemon not installed in sandbox (real PG 15.20 + `pg_prove` run directly instead) | Disclosed above |
| Local `git diff` Command | **NOT RUN** | `.git` directory not present in AI Studio sandbox; exact `diff -ruN` from GE-0031 snapshot provided instead (`1,959` lines across 14 files) | `artifacts-ge0032/ge0031-to-ge0032.diff`, `artifacts-ge0032/build-and-diff-identity.txt` |
| Live/Production Supabase DB (`npzcweiphmyhtzxxnlov`) | **UNTOUCHED (0 WRITES)** | Zero connections and zero writes performed | Isolated local PG `/tmp:55432` only |

---

## 8. Build Identity & Diff Summary

- **Version / Sequence:** `v4.18.0` / `releaseSequence: 230`
- **Build ID:** `v4.18.0-8414a26cb1`
- **Content Digest:** `8414a26cb12e6314c65bbd151c9985a68a77197579c6c1a704ae3d6e45938d37`
- **Branch / PR / Base Commit:** `feat/ge0019-adaptive-shell` / PR `#17` / `ecd58331af5d6d5f0264169afa9f475172c1189e`
- **Production `src/` Changes in GE-0032:** `0` files (`dist/` bundle unchanged; changes are confined to the 5 SQL migrations, `ge0032_real_postgresql_rls_and_rpc.pgtap.sql`, `scripts/run-ge0032-pg-verification.mjs`, `tests/p0-architecture-accessibility.test.ts`, `docs/security/GE0032-INDEXEDDB-KEY-THREAT-MODEL.md`, and governance markdown records).

---

## 9. Historical Archive Preservation (Requirement #7)

- `minadental-ge0029-enterprise-stabilization.zip`: preserved unmodified (`a6895339a70561cd906a38f547bdd8b296489156de76553415c772bb9720faa5`)
- `minadental-ge0031-full-source-snapshot.zip`: preserved unmodified (`77225280699da53b81e0ea9fc6d3ebfb214123c321a2f813e178657ce8de1b9e`)
- `minadental-ge0032-postgresql-security-verification.zip`: created independently with its own filename, manifest, and SHA-256 hash.

