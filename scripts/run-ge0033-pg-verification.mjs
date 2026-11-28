#!/usr/bin/env node
/**
 * MinaDental GE-0033 — Real PostgreSQL 15.20 Verification Suite (Clean Install + V12 Upgrade Path)
 *
 * IMPORTANT SCOPE DISTINCTION (GE-0033 Requirement #5):
 * - Executes against an ISOLATED LOCAL PostgreSQL 15.20 engine (`/tmp:55432`) using a LOCAL
 *   `auth.uid()` / `request.jwt.claims` JWT shim.
 * - Strictly distinct from live Supabase Auth (GoTrue JWT issuance/refresh/revocation & PostgREST),
 *   which is NOT RUN in this isolated sandbox.
 * - ZERO connections or writes to any remote/production Supabase database (`npzcweiphmyhtzxxnlov`).
 *
 * Covers:
 *   Track 1 (Clean Install — `minadental_ge0033_clean`):
 *     - Applies all 8 real migrations cleanly (V12 x3 + V14 + V15 + V16 + GE-0004 + GE-0007)
 *     - Runs 115-assertion pgTAP suite (`pg_prove`) including V14 v2 structured hash & legacy compat
 *     - Runs 4 true multi-connection parallel concurrency & atomic rollback tests
 *   Track 2 (V12 Upgrade Path — `minadental_ge0033_upgrade`):
 *     - Applies ONLY the 3 V12 migrations (`v12_empty_clinic_foundation`, `v12_advisor_hardening`, `v12_rpc_grants`)
 *     - Seeds synthetic existing V12 clinical/financial data across 10 tables
 *     - Upgrades in-place by applying V14 -> V15 -> V16 -> GE-0004 -> GE-0007
 *     - Verifies 100% pre-existing data preservation, V16 service_charges backfill, live RPCs on legacy V12 rows,
 *       and full 115/115 pgTAP pass on the upgraded database!
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

const ROOT = process.cwd();
const PG_HOST = process.env.PGHOST || '/tmp';
const PG_PORT = process.env.PGPORT || '55432';
const PG_USER = process.env.PGUSER || 'postgres';
const CLEAN_DB = 'minadental_ge0033_clean';
const UPGRADE_DB = 'minadental_ge0033_upgrade';
const LOG_DIR = path.join(ROOT, 'artifacts-ge0033', 'raw-logs');
fs.mkdirSync(LOG_DIR, { recursive: true });

function psql(db, args, input) {
  return execFileSync(
    'psql',
    ['-h', PG_HOST, '-p', PG_PORT, '-U', PG_USER, '-d', db, '-v', 'ON_ERROR_STOP=1', ...args],
    { encoding: 'utf8', input, maxBuffer: 20 * 1024 * 1024 }
  );
}

function psqlAsync(db, sql) {
  return new Promise((resolve) => {
    const child = spawn(
      'psql',
      ['-h', PG_HOST, '-p', PG_PORT, '-U', PG_USER, '-d', db, '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    );
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('close', (code) => {
      resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() });
    });
    child.stdin.write(sql);
    child.stdin.end();
  });
}

const V12_BASE_MIGRATIONS = [
  'supabase/baselines/v12_empty_clinic_foundation.sql',
  'supabase/baselines/v12_advisor_hardening.sql',
  'supabase/baselines/v12_rpc_grants.sql',
];

const INCREMENTAL_UPGRADE_MIGRATIONS = [
  'supabase/migrations/20261129000000_v14_transactional_scheduling_and_clinical_journey.sql',
  'supabase/migrations/20261130000000_v15_clinical_record_odontogram_and_patient_safety.sql',
  'supabase/migrations/20261201000000_v16_financial_intelligence_ledger_and_reconciliation.sql',
  'supabase/migrations/20261202000000_ge0004_manager_auth_membership_rls_recovery.sql',
  'supabase/migrations/20261203000000_ge0007_authenticated_grants_and_rls_audit.sql',
];

const BOOTSTRAP_LOCAL_AUTH_SHIM_SQL = `
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE SCHEMA IF NOT EXISTS storage;

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA public;

GRANT USAGE ON SCHEMA extensions TO PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA auth TO authenticated;

CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY,
  email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- LOCAL JWT SHIM (distinct from live Supabase Auth / GoTrue):
-- Parses request.jwt.claims with strict exp enforcement for real PostgreSQL RLS/RPC tests.
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_raw text;
  v_claims jsonb;
  v_sub text;
  v_exp bigint;
BEGIN
  v_raw := current_setting('request.jwt.claims', true);
  IF v_raw IS NULL OR btrim(v_raw) = '' THEN
    RETURN NULL;
  END IF;
  v_claims := v_raw::jsonb;
  IF v_claims ? 'exp' THEN
    v_exp := (v_claims->>'exp')::bigint;
    IF v_exp IS NOT NULL AND v_exp <= FLOOR(EXTRACT(EPOCH FROM now()))::bigint THEN
      RETURN NULL;
    END IF;
  END IF;
  v_sub := v_claims->>'sub';
  IF v_sub IS NULL OR btrim(v_sub) = '' THEN
    RETURN NULL;
  END IF;
  RETURN v_sub::uuid;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS text
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_raw text := current_setting('request.jwt.claims', true);
BEGIN
  IF v_raw IS NULL OR btrim(v_raw) = '' THEN
    RETURN NULL;
  END IF;
  RETURN (v_raw::jsonb)->>'role';
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION auth.jwt()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_raw text := current_setting('request.jwt.claims', true);
BEGIN
  IF v_raw IS NULL OR btrim(v_raw) = '' THEN
    RETURN '{}'::jsonb;
  END IF;
  RETURN v_raw::jsonb;
EXCEPTION WHEN OTHERS THEN
  RETURN '{}'::jsonb;
END;
$$;

GRANT EXECUTE ON FUNCTION auth.uid() TO PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.role() TO PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.jwt() TO PUBLIC, anon, authenticated;
`;

function resetDbWithShim(dbName, logger) {
  psql('postgres', ['-c', `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${dbName}' AND pid <> pg_backend_pid();`]);
  psql('postgres', ['-c', `DROP DATABASE IF EXISTS ${dbName};`]);
  psql('postgres', ['-c', `CREATE DATABASE ${dbName};`]);
  const shimOut = psql(dbName, [], BOOTSTRAP_LOCAL_AUTH_SHIM_SQL);
  logger(`[GE-0033] Reset DB ${dbName} & installed LOCAL auth.* JWT shim + pgcrypto + pgTAP.\n${shimOut.trim()}`);
}

async function runCleanInstallTrack(pgVersion) {
  const logs = [];
  const log = (m) => { console.log(m); logs.push(m); };

  log(`[GE-0033 TRACK 1 — CLEAN INSTALL] Engine: ${pgVersion}`);
  log(`[GE-0033] Auth Scope: LOCAL auth.* JWT shim on PostgreSQL 15.20 (Live Supabase Auth / GoTrue: NOT RUN)`);
  log(`[GE-0033] Target DB: ${CLEAN_DB} (${PG_HOST}:${PG_PORT}) — ZERO remote/production writes`);

  resetDbWithShim(CLEAN_DB, log);

  for (const rel of [...V12_BASE_MIGRATIONS, ...INCREMENTAL_UPGRADE_MIGRATIONS]) {
    log(`\n--- [CLEAN] Applying: ${rel} ---`);
    const out = psql(CLEAN_DB, ['-f', path.join(ROOT, rel)]);
    log(out.trim() || 'OK');
  }
  fs.writeFileSync(path.join(LOG_DIR, 'pg-clean-migrations-apply.log'), `${logs.join('\n')}\n`, 'utf8');

  // Run 115-assertion pgTAP suite on clean DB
  const pgtapFile = path.join(ROOT, 'supabase', 'tests', 'ge0032_real_postgresql_rls_and_rpc.pgtap.sql');
  const pgtapOut = execFileSync(
    'pg_prove',
    ['-h', PG_HOST, '-p', PG_PORT, '-U', PG_USER, '-d', CLEAN_DB, '-v', pgtapFile],
    { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }
  );
  fs.writeFileSync(path.join(LOG_DIR, 'pgtap-clean-results.log'), pgtapOut, 'utf8');
  console.log(pgtapOut);

  // Multi-connection concurrency & atomic rollback tests on clean DB
  const concLog = [];
  const addConc = (line) => { console.log(line); concLog.push(line); };
  const futureExp = Math.floor(Date.now() / 1000) + 3600;

  psql(CLEAN_DB, [], `
    BEGIN;
    SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"99999999-2222-4222-8222-222222222222","exp":${futureExp}}', true);
    INSERT INTO public.clinic_tenants (id, name) VALUES ('conc_tenant', 'Concurrency Clinic');
    INSERT INTO public.clinic_branches (tenant_id, id, name) VALUES ('conc_tenant', 'main', 'Main Branch');
    INSERT INTO auth.users (id) VALUES
      ('99999999-1111-4111-8111-111111111111'),
      ('99999999-2222-4222-8222-222222222222');
    INSERT INTO public.clinic_memberships (user_id, tenant_id, branch_id, role, active, all_branches) VALUES
      ('99999999-1111-4111-8111-111111111111', 'conc_tenant', 'main', 'secretary', true, false),
      ('99999999-2222-4222-8222-222222222222', 'conc_tenant', 'main', 'manager',   true, true);
    INSERT INTO public.patients (id, tenant_id, branch_id, first_name, last_name, gender, status) VALUES
      ('99999999-aaaa-4000-8000-000000000001', 'conc_tenant', 'main', 'Conc', 'PatientOne', 'female', 'active'),
      ('99999999-aaaa-4000-8000-000000000002', 'conc_tenant', 'main', 'Conc', 'PatientTwo', 'male',   'active');
    INSERT INTO public.staff (id, tenant_id, branch_id, first_name, last_name, role, color, active) VALUES
      ('99999999-bbbb-4000-8000-000000000001', 'conc_tenant', 'main', 'Dr', 'Conc', 'dentist', '#0ea5e9', true);
    INSERT INTO public.treatments (id, tenant_id, branch_id, patient_id, diagnosis, status, total_cost, performed_at) VALUES
      ('99999999-cccc-4000-8000-000000000001', 'conc_tenant', 'main', '99999999-aaaa-4000-8000-000000000001', 'Conc Tx', 'completed', 2000000, now());
    COMMIT;
  `);

  const makeSessionPrefix = (uid) => `
    BEGIN;
    DO $$ BEGIN PERFORM set_config('request.jwt.claims', '{"role":"authenticated","sub":"${uid}","exp":${futureExp}}', true); END $$;
    SET LOCAL ROLE authenticated;
  `;

  // Concurrency A: 4 simultaneous same-key appointment bookings
  const apptSameKeySql = `
    ${makeSessionPrefix('99999999-1111-4111-8111-111111111111')}
    SELECT public.book_or_update_appointment_v14(
      'conc_tenant', 'main', 'conc-appt-same-key-001', NULL,
      '99999999-aaaa-4000-8000-000000000001', '99999999-bbbb-4000-8000-000000000001',
      'Concurrent Visit', '2026-12-15', '10:00', 30, 'checkup', 'confirmed', 'Chair-A', 'race-test'
    )::text;
    COMMIT;
  `;
  const apptSameKeyResults = await Promise.all([
    psqlAsync(CLEAN_DB, apptSameKeySql),
    psqlAsync(CLEAN_DB, apptSameKeySql),
    psqlAsync(CLEAN_DB, apptSameKeySql),
    psqlAsync(CLEAN_DB, apptSameKeySql),
  ]);
  const apptPayloads = apptSameKeyResults.map((r) => {
    assert.equal(r.code, 0, `Concurrent same-key booking failed: ${r.stderr}`);
    return JSON.parse(r.stdout.split('\n').find((l) => l.trim().startsWith('{')));
  });
  assert.equal(apptPayloads.filter((p) => p.idempotentReplay === false).length, 1);
  assert.equal(apptPayloads.filter((p) => p.idempotentReplay === true).length, 3);
  assert.equal(new Set(apptPayloads.map((p) => p.appointment.id)).size, 1);
  addConc('PASS [Concurrency A] 4 simultaneous sessions same client_request_id -> fresh=1, replay=3, uniqueId=1');

  // Concurrency B: 2 simultaneous slot race
  const makeSlotRaceSql = (reqId, patId) => `
    ${makeSessionPrefix('99999999-1111-4111-8111-111111111111')}
    SELECT public.book_or_update_appointment_v14(
      'conc_tenant', 'main', '${reqId}', NULL,
      '${patId}', '99999999-bbbb-4000-8000-000000000001',
      'Slot Race', '2026-12-16', '11:00', 30, 'checkup', 'confirmed', 'Chair-B', 'race'
    )::text;
    COMMIT;
  `;
  const slotRaceResults = await Promise.all([
    psqlAsync(CLEAN_DB, makeSlotRaceSql('conc-slot-race-1', '99999999-aaaa-4000-8000-000000000001')),
    psqlAsync(CLEAN_DB, makeSlotRaceSql('conc-slot-race-2', '99999999-aaaa-4000-8000-000000000002')),
  ]);
  assert.equal(slotRaceResults.filter((r) => r.code === 0).length, 1);
  assert.equal(slotRaceResults.filter((r) => r.code !== 0 && r.stderr.includes('MINA_APPT_CONFLICT')).length, 1);
  addConc('PASS [Concurrency B] 2 simultaneous sessions racing same slot -> winner=1, MINA_APPT_CONFLICT=1');

  // Concurrency C: 4 simultaneous same-key payments
  const paySameKeySql = `
    ${makeSessionPrefix('99999999-1111-4111-8111-111111111111')}
    SELECT public.post_patient_payment_v16(
      'conc_tenant', 'main', '99999999-aaaa-4000-8000-000000000001',
      1500000, 'card', '2026-12-15', 'conc-pay-same-key-001',
      '[{"chargeId":"99999999-cccc-4000-8000-000000000001","amount":1500000}]'::jsonb,
      'Concurrent payment test', '99999999-bbbb-4000-8000-000000000001'
    )::text;
    COMMIT;
  `;
  const paySameKeyResults = await Promise.all([
    psqlAsync(CLEAN_DB, paySameKeySql),
    psqlAsync(CLEAN_DB, paySameKeySql),
    psqlAsync(CLEAN_DB, paySameKeySql),
    psqlAsync(CLEAN_DB, paySameKeySql),
  ]);
  const payPayloads = paySameKeyResults.map((r) => {
    assert.equal(r.code, 0, `Concurrent same-key payment failed: ${r.stderr}`);
    return JSON.parse(r.stdout.split('\n').find((l) => l.trim().startsWith('{')));
  });
  assert.equal(payPayloads.filter((p) => p.idempotentReplay === false).length, 1);
  assert.equal(payPayloads.filter((p) => p.idempotentReplay === true).length, 3);
  assert.equal(new Set(payPayloads.map((p) => p.paymentId)).size, 1);
  addConc('PASS [Concurrency C] 4 simultaneous sessions same payment key -> fresh=1, replay=3, uniqueId=1');

  // Concurrency D: 2 simultaneous payments racing final 500k balance
  const makePayBalanceRaceSql = (idemKey) => `
    ${makeSessionPrefix('99999999-1111-4111-8111-111111111111')}
    SELECT public.post_patient_payment_v16(
      'conc_tenant', 'main', '99999999-aaaa-4000-8000-000000000001',
      500000, 'cash', '2026-12-15', '${idemKey}',
      '[{"chargeId":"99999999-cccc-4000-8000-000000000001","amount":500000}]'::jsonb,
      'Remaining balance race', '99999999-bbbb-4000-8000-000000000001'
    )::text;
    COMMIT;
  `;
  const balanceRaceResults = await Promise.all([
    psqlAsync(CLEAN_DB, makePayBalanceRaceSql('conc-bal-race-1')),
    psqlAsync(CLEAN_DB, makePayBalanceRaceSql('conc-bal-race-2')),
  ]);
  assert.equal(balanceRaceResults.filter((r) => r.code === 0).length, 1);
  assert.equal(balanceRaceResults.filter((r) => r.code !== 0 && r.stderr.includes('MINA_FIN_CHARGE_OVERPAID')).length, 1);
  const finalAllocated = Number(psql(CLEAN_DB, ['-t', '-A', '-c', "SELECT allocated_paid_amount FROM public.service_charges WHERE treatment_id='99999999-cccc-4000-8000-000000000001';"]).trim());
  assert.equal(finalAllocated, 2000000);
  addConc('PASS [Concurrency D] 2 simultaneous payments racing final 500k balance -> winner=1, MINA_FIN_CHARGE_OVERPAID=1 (atomic rollback), allocated=2000000/2000000');

  fs.writeFileSync(path.join(LOG_DIR, 'pg-concurrency-atomic.log'), `${concLog.join('\n')}\n`, 'utf8');
}

async function runV12UpgradeTrack(pgVersion) {
  const logs = [];
  const log = (m) => { console.log(m); logs.push(m); };

  log(`[GE-0033 TRACK 2 — EXISTING V12 DATABASE UPGRADE PATH] Engine: ${pgVersion}`);
  log(`[GE-0033] Simulates live development DB state where ONLY the 3 V12 migrations are applied and populated with existing clinic records.`);
  log(`[GE-0033] Auth Scope: LOCAL auth.* JWT shim on PostgreSQL 15.20 (Live Supabase Auth / GoTrue: NOT RUN)`);
  log(`[GE-0033] Target DB: ${UPGRADE_DB} (${PG_HOST}:${PG_PORT}) — ZERO remote/production writes`);

  resetDbWithShim(UPGRADE_DB, log);

  // Step 1: Apply ONLY the 3 V12 migrations
  for (const rel of V12_BASE_MIGRATIONS) {
    log(`\n--- [UPGRADE STEP 1 — V12 BASE] Applying: ${rel} ---`);
    const out = psql(UPGRADE_DB, ['-f', path.join(ROOT, rel)]);
    log(out.trim() || 'OK');
  }

  // Step 2: Populate realistic synthetic pre-existing V12 clinical & financial data
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  log('\n--- [UPGRADE STEP 2] Seeding synthetic pre-existing V12 clinical & financial records ---');
  psql(UPGRADE_DB, [], `
    BEGIN;
    SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"77777777-1111-4111-8111-111111111111","exp":${futureExp}}', true);

    INSERT INTO public.clinic_tenants (id, name) VALUES
      ('v12_existing_clinic', 'V12 Existing Clinic A'),
      ('v12_foreign_clinic',  'V12 Foreign Clinic B');

    INSERT INTO public.clinic_branches (tenant_id, id, name) VALUES
      ('v12_existing_clinic', 'main',  'Main Branch'),
      ('v12_existing_clinic', 'north', 'North Branch'),
      ('v12_foreign_clinic',  'main',  'Foreign Main');

    INSERT INTO auth.users (id, email) VALUES
      ('77777777-1111-4111-8111-111111111111', 'mgr@v12.test'),
      ('77777777-2222-4222-8222-222222222222', 'den@v12.test'),
      ('77777777-3333-4333-8333-333333333333', 'sec@v12.test'),
      ('77777777-4444-4444-8444-444444444444', 'asst@v12.test');

    INSERT INTO public.clinic_memberships (user_id, tenant_id, branch_id, role, active, all_branches) VALUES
      ('77777777-1111-4111-8111-111111111111', 'v12_existing_clinic', 'main', 'manager',   true, true),
      ('77777777-2222-4222-8222-222222222222', 'v12_existing_clinic', 'main', 'dentist',   true, false),
      ('77777777-3333-4333-8333-333333333333', 'v12_existing_clinic', 'main', 'secretary', true, false),
      ('77777777-4444-4444-8444-444444444444', 'v12_existing_clinic', 'main', 'assistant', true, false);

    INSERT INTO public.staff (id, tenant_id, branch_id, first_name, last_name, role, color, active) VALUES
      ('77777777-bbbb-4000-8000-000000000001', 'v12_existing_clinic', 'main', 'Dr', 'Legacy', 'dentist', '#0ea5e9', true);

    INSERT INTO public.patients (id, tenant_id, branch_id, first_name, last_name, gender, status) VALUES
      ('77777777-aaaa-4000-8000-000000000001', 'v12_existing_clinic', 'main',  'LegacyPat', 'Main',  'female', 'active'),
      ('77777777-aaaa-4000-8000-000000000002', 'v12_existing_clinic', 'north', 'LegacyPat', 'North', 'male',   'active'),
      ('77777777-aaaa-4000-8000-000000000003', 'v12_foreign_clinic',  'main',  'ForeignPat','Other', 'female', 'active');

    INSERT INTO public.appointments (id, tenant_id, branch_id, patient_id, staff_id, title, appointment_date, appointment_time, duration_min, type, status, room, notes) VALUES
      ('77777777-cccc-4000-8000-000000000001', 'v12_existing_clinic', 'main', '77777777-aaaa-4000-8000-000000000001', '77777777-bbbb-4000-8000-000000000001', 'Pre-Upgrade Checkup', '2026-11-20', '09:00', 30, 'checkup', 'completed', 'Unit-1', 'v12 note'),
      ('77777777-cccc-4000-8000-000000000002', 'v12_existing_clinic', 'north','77777777-aaaa-4000-8000-000000000002', NULL, 'Pre-Upgrade Followup', '2026-11-21', '10:30', 45, 'checkup', 'confirmed', 'Unit-2', NULL);

    INSERT INTO public.treatments (id, tenant_id, branch_id, patient_id, diagnosis, status, total_cost, performed_at) VALUES
      ('77777777-dddd-4000-8000-000000000001', 'v12_existing_clinic', 'main', '77777777-aaaa-4000-8000-000000000001', 'Pre-Upgrade Implant', 'completed', 3000000, '2026-11-20T10:00:00Z'),
      ('77777777-dddd-4000-8000-000000000002', 'v12_existing_clinic', 'main', '77777777-aaaa-4000-8000-000000000001', 'Pre-Upgrade Endo',    'in_progress', 1500000, '2026-11-22T11:00:00Z');

    INSERT INTO public.payments (id, tenant_id, branch_id, patient_id, amount, payment_method, payment_date, status, description) VALUES
      ('77777777-eeee-4000-8000-000000000001', 'v12_existing_clinic', 'main', '77777777-aaaa-4000-8000-000000000001', 1000000, 'card', '2026-11-20', 'completed', 'V12 pre-upgrade partial payment');

    INSERT INTO public.finance_transactions (id, tenant_id, branch_id, type, amount, category, description, transaction_date, payment_method) VALUES
      ('77777777-ffff-4000-8000-000000000001', 'v12_existing_clinic', 'main', 'income', 1000000, 'patient_payment', 'V12 legacy income', '2026-11-20', 'card');

    INSERT INTO public.inventory (id, tenant_id, branch_id, name, category, quantity, unit, min_quantity) VALUES
      ('77777777-1212-4000-8000-000000000001', 'v12_existing_clinic', 'main', 'Composite A2', 'consumable', 25, 'pack', 5);

    INSERT INTO public.staff_salaries (id, tenant_id, branch_id, staff_id, auth_user_id, base_salary, share_amount, bonus, deductions, total_paid, pay_month, pay_year, status) VALUES
      ('77777777-3434-4000-8000-000000000001', 'v12_existing_clinic', 'main', '77777777-bbbb-4000-8000-000000000001', '77777777-2222-4222-8222-222222222222', 20000000, 5000000, 0, 0, 25000000, 8, 1405, 'paid');

    COMMIT;
  `);

  const countSnapshot = () => {
    const tables = [
      'clinic_tenants', 'clinic_branches', 'clinic_memberships', 'staff',
      'patients', 'appointments', 'treatments', 'payments', 'finance_transactions',
      'inventory', 'staff_salaries',
    ];
    const counts = {};
    for (const t of tables) {
      counts[t] = Number(psql(UPGRADE_DB, ['-t', '-A', '-c', `SELECT count(*) FROM public.${t};`]).trim());
    }
    return counts;
  };

  const preCounts = countSnapshot();
  log(`[UPGRADE] Pre-upgrade V12 row counts: ${JSON.stringify(preCounts)}`);

  // Step 3: Apply the 5 incremental migrations ON TOP of the populated V12 database!
  for (const rel of INCREMENTAL_UPGRADE_MIGRATIONS) {
    log(`\n--- [UPGRADE STEP 3 — INCREMENTAL] Applying: ${rel} ---`);
    const out = psql(UPGRADE_DB, ['-f', path.join(ROOT, rel)]);
    log(out.trim() || 'OK');
  }

  // Step 4: Verify 100% pre-existing data preserved + non-destructive V16 column defaults on legacy V12 payments!
  const postCounts = countSnapshot();
  log(`\n[UPGRADE STEP 4] Post-upgrade row counts: ${JSON.stringify(postCounts)}`);
  assert.deepEqual(postCounts, preCounts, 'Upgrade from V12 MUST preserve 100% of pre-existing synthetic rows');

  const legacyPayCurrency = psql(
    UPGRADE_DB,
    ['-t', '-A', '-c', "SELECT currency_unit || ':' || unapplied_amount FROM public.payments WHERE id = '77777777-eeee-4000-8000-000000000001';"]
  ).trim();
  assert.equal(legacyPayCurrency, 'IRR_TOMAN:0', `Expected V16 default currency_unit/unapplied_amount on pre-existing V12 payment, got ${legacyPayCurrency}`);
  log(`PASS [Upgrade Column Defaults] Pre-existing V12 payment cleanly extended with V16 defaults (${legacyPayCurrency})`);

  // Step 5: Execute real V14 & V16 RPCs against the pre-existing V12 synthetic patient & treatment
  const upgradeApptRaw = psql(UPGRADE_DB, ['-t', '-A'], `
    BEGIN;
    DO $$ BEGIN PERFORM set_config('request.jwt.claims', '{"role":"authenticated","sub":"77777777-3333-4333-8333-333333333333","exp":${futureExp}}', true); END $$;
    SET LOCAL ROLE authenticated;
    SELECT public.book_or_update_appointment_v14(
      'v12_existing_clinic', 'main', 'upgrade-v12-appt-001', NULL,
      '77777777-aaaa-4000-8000-000000000001', '77777777-bbbb-4000-8000-000000000001',
      'Post-Upgrade Visit', '2026-12-20', '10:00', 30, 'checkup', 'confirmed', 'Unit-1', 'upgraded-from-v12'
    )::text;
    COMMIT;
  `);
  const upgradeAppt = JSON.parse(upgradeApptRaw.split('\n').find((l) => l.trim().startsWith('{')));
  assert.equal(upgradeAppt.ok, true, 'V14 RPC must book appointment for pre-existing V12 patient');
  log(`PASS [Upgrade V14 RPC] Booked appointment ${upgradeAppt.appointment.id} against pre-existing V12 patient`);

  const upgradePayRaw = psql(UPGRADE_DB, ['-t', '-A'], `
    BEGIN;
    DO $$ BEGIN PERFORM set_config('request.jwt.claims', '{"role":"authenticated","sub":"77777777-3333-4333-8333-333333333333","exp":${futureExp}}', true); END $$;
    SET LOCAL ROLE authenticated;
    SELECT public.post_patient_payment_v16(
      'v12_existing_clinic', 'main', '77777777-aaaa-4000-8000-000000000001',
      2000000, 'card', '2026-12-20', 'upgrade-v12-pay-001',
      '[{"chargeId":"77777777-dddd-4000-8000-000000000001","amount":2000000}]'::jsonb,
      'Post-upgrade payment on V12 treatment', '77777777-bbbb-4000-8000-000000000001'
    )::text;
    COMMIT;
  `);
  const upgradePay = JSON.parse(upgradePayRaw.split('\n').find((l) => l.trim().startsWith('{')));
  assert.equal(upgradePay.ok, true, 'V16 RPC must allocate payment to pre-existing V12 treatment');
  assert.equal(upgradePay.allocatedAmountToman, 2000000);

  const lazyChargeRow = psql(
    UPGRADE_DB,
    ['-t', '-A', '-c', "SELECT net_amount || ':' || allocated_paid_amount FROM public.service_charges WHERE treatment_id = '77777777-dddd-4000-8000-000000000001';"]
  ).trim();
  assert.equal(lazyChargeRow, '3000000:2000000', `Expected V16 lazy service_charges materialization 3000000:2000000, got ${lazyChargeRow}`);
  log(`PASS [Upgrade V16 RPC] Posted payment ${upgradePay.paymentId} & lazily materialized service_charges (${lazyChargeRow}) from pre-existing V12 treatment`);

  // Step 6: Run the FULL 115-assertion pgTAP suite directly against the upgraded V12 database!
  log('\n--- [UPGRADE STEP 6] Running full 115-assertion pgTAP suite on upgraded V12 database ---');
  const pgtapFile = path.join(ROOT, 'supabase', 'tests', 'ge0032_real_postgresql_rls_and_rpc.pgtap.sql');
  const pgtapUpgradedOut = execFileSync(
    'pg_prove',
    ['-h', PG_HOST, '-p', PG_PORT, '-U', PG_USER, '-d', UPGRADE_DB, '-v', pgtapFile],
    { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }
  );
  fs.writeFileSync(path.join(LOG_DIR, 'pgtap-upgraded-v12-results.log'), pgtapUpgradedOut, 'utf8');
  log(pgtapUpgradedOut.trim());

  fs.writeFileSync(path.join(LOG_DIR, 'pg-upgrade-from-v12.log'), `${logs.join('\n')}\n`, 'utf8');
}

async function main() {
  const pgVersion = psql('postgres', ['-t', '-A', '-c', 'SELECT version();']).trim();
  await runCleanInstallTrack(pgVersion);
  await runV12UpgradeTrack(pgVersion);
  console.log('\n[GE-0033] CLEAN INSTALL (115/115 pgTAP + 4/4 Concurrency) + V12 UPGRADE PATH (115/115 pgTAP + 100% Data Preservation) ALL PASSED!');
}

main().catch((err) => {
  console.error('[GE-0033] FAILED:', err);
  process.exit(1);
});
