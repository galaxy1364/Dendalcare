#!/usr/bin/env node
/**
 * MinaDental GE-0032 — Real PostgreSQL 15.20 + pgTAP + Concurrency Verification Runner
 *
 * Strictly executes against an ISOLATED LOCAL PostgreSQL 15.20 instance
 * (`/tmp:55432`, database `minadental_ge0032_test`) using ONLY synthetic test data.
 * ZERO connections or writes to any remote/production Supabase database.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

const ROOT = process.cwd();
const PG_HOST = process.env.PGHOST || '/tmp';
const PG_PORT = process.env.PGPORT || '55432';
const PG_USER = process.env.PGUSER || 'postgres';
const TEST_DB = process.env.GE0032_PG_DB || 'minadental_ge0032_test';
const LOG_DIR = path.join(ROOT, 'artifacts-ge0032', 'raw-logs');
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

const MIGRATION_CHAIN = [
  'supabase/baselines/v12_empty_clinic_foundation.sql',
  'supabase/baselines/v12_advisor_hardening.sql',
  'supabase/baselines/v12_rpc_grants.sql',
  'supabase/migrations/20261129000000_v14_transactional_scheduling_and_clinical_journey.sql',
  'supabase/migrations/20261130000000_v15_clinical_record_odontogram_and_patient_safety.sql',
  'supabase/migrations/20261201000000_v16_financial_intelligence_ledger_and_reconciliation.sql',
  'supabase/migrations/20261202000000_ge0004_manager_auth_membership_rls_recovery.sql',
  'supabase/migrations/20261203000000_ge0007_authenticated_grants_and_rls_audit.sql',
];

const BOOTSTRAP_SUPABASE_SHIM_SQL = `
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

-- Supabase-compatible auth.uid() with strict JWT exp validation:
-- Returns NULL if claims are absent, sub is invalid, or JWT exp is in the past.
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

async function main() {
  const migrationLogs = [];
  const logLine = (msg) => {
    console.log(msg);
    migrationLogs.push(msg);
  };

  // 1. Verify PostgreSQL 15.20 engine & reset isolated database
  const pgVersion = psql('postgres', ['-t', '-A', '-c', 'SELECT version();']).trim();
  logLine(`[GE-0032] Target Engine: ${pgVersion}`);
  logLine(`[GE-0032] Isolated Local DB: ${TEST_DB} (${PG_HOST}:${PG_PORT}) — ZERO remote/production writes`);

  psql('postgres', ['-c', `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TEST_DB}' AND pid <> pg_backend_pid();`]);
  psql('postgres', ['-c', `DROP DATABASE IF EXISTS ${TEST_DB};`]);
  psql('postgres', ['-c', `CREATE DATABASE ${TEST_DB};`]);

  // 2. Install Supabase auth/extensions shim & pgTAP extension
  const shimOut = psql(TEST_DB, [], BOOTSTRAP_SUPABASE_SHIM_SQL);
  logLine(`[GE-0032] Supabase auth/pgcrypto/pgTAP shim applied cleanly.\n${shimOut.trim()}`);

  const pgtapVer = psql(TEST_DB, ['-t', '-A', '-c', 'SELECT pgtap_version();']).trim();
  logLine(`[GE-0032] pgTAP version: ${pgtapVer}`);

  // 3. Apply ALL real migrations in exact order
  for (const relPath of MIGRATION_CHAIN) {
    const absPath = path.join(ROOT, relPath);
    logLine(`\n--- Applying migration: ${relPath} ---`);
    const out = psql(TEST_DB, ['-f', absPath]);
    logLine(out.trim() || 'OK');
  }
  fs.writeFileSync(path.join(LOG_DIR, 'pg-migrations-apply.log'), `${migrationLogs.join('\n')}\n`, 'utf8');
  console.log(`\n[GE-0032] All ${MIGRATION_CHAIN.length} real SQL migrations applied cleanly to PostgreSQL 15.20!`);

  // 4. Execute real pgTAP test suite via pg_prove
  console.log('\n[GE-0032] Running real pgTAP suite via pg_prove...');
  const pgtapFile = path.join(ROOT, 'supabase', 'tests', 'ge0032_real_postgresql_rls_and_rpc.pgtap.sql');
  const pgtapOut = execFileSync(
    'pg_prove',
    ['-h', PG_HOST, '-p', PG_PORT, '-U', PG_USER, '-d', TEST_DB, '-v', pgtapFile],
    { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }
  );
  fs.writeFileSync(path.join(LOG_DIR, 'pgtap-results.log'), pgtapOut, 'utf8');
  console.log(pgtapOut);

  // 5. Execute TRUE Multi-Connection Concurrency & Atomic Rollback Tests
  console.log('[GE-0032] Running multi-connection PostgreSQL concurrency & atomic rollback tests...');
  const concLog = [];
  const addConc = (line) => {
    console.log(line);
    concLog.push(line);
  };

  const futureExp = Math.floor(Date.now() / 1000) + 3600;

  // Seed persistent synthetic fixtures for multi-connection tests
  psql(TEST_DB, [], `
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

  // --- Concurrency Test A: 4 simultaneous connections booking SAME client_request_id ---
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
    psqlAsync(TEST_DB, apptSameKeySql),
    psqlAsync(TEST_DB, apptSameKeySql),
    psqlAsync(TEST_DB, apptSameKeySql),
    psqlAsync(TEST_DB, apptSameKeySql),
  ]);
  const apptPayloads = apptSameKeyResults.map((r) => {
    assert.equal(r.code, 0, `Concurrent same-key booking failed: ${r.stderr}`);
    const jsonLine = r.stdout.split('\n').find((l) => l.trim().startsWith('{'));
    return JSON.parse(jsonLine);
  });
  const freshApptCount = apptPayloads.filter((p) => p.idempotentReplay === false).length;
  const replayApptCount = apptPayloads.filter((p) => p.idempotentReplay === true).length;
  const uniqueApptIds = new Set(apptPayloads.map((p) => p.appointment.id));
  const dbApptCountA = Number(psql(TEST_DB, ['-t', '-A', '-c', "SELECT count(*) FROM public.appointments WHERE tenant_id='conc_tenant' AND appointment_date='2026-12-15';"]).trim());
  const dbIdemCountA = Number(psql(TEST_DB, ['-t', '-A', '-c', "SELECT count(*) FROM public.appointment_command_idempotency WHERE tenant_id='conc_tenant' AND client_request_id='conc-appt-same-key-001';"]).trim());

  assert.equal(freshApptCount, 1, `Expected 1 fresh appointment commit, got ${freshApptCount}`);
  assert.equal(replayApptCount, 3, `Expected 3 idempotent replays, got ${replayApptCount}`);
  assert.equal(uniqueApptIds.size, 1, `Expected 1 unique appointment UUID, got ${uniqueApptIds.size}`);
  assert.equal(dbApptCountA, 1, `Expected 1 row in public.appointments, got ${dbApptCountA}`);
  assert.equal(dbIdemCountA, 1, `Expected 1 row in public.appointment_command_idempotency, got ${dbIdemCountA}`);
  addConc(`PASS [Concurrency A] 4 simultaneous sessions same client_request_id -> fresh=1, replay=3, uniqueId=1, dbRows=${dbApptCountA}, idemRows=${dbIdemCountA}`);

  // --- Concurrency Test B: 2 simultaneous sessions racing for SAME Chair-B / 11:00 slot with DIFFERENT keys ---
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
    psqlAsync(TEST_DB, makeSlotRaceSql('conc-slot-race-1', '99999999-aaaa-4000-8000-000000000001')),
    psqlAsync(TEST_DB, makeSlotRaceSql('conc-slot-race-2', '99999999-aaaa-4000-8000-000000000002')),
  ]);
  const slotSucceeded = slotRaceResults.filter((r) => r.code === 0);
  const slotConflicted = slotRaceResults.filter((r) => r.code !== 0 && r.stderr.includes('MINA_APPT_CONFLICT'));
  const dbSlotCount = Number(psql(TEST_DB, ['-t', '-A', '-c', "SELECT count(*) FROM public.appointments WHERE tenant_id='conc_tenant' AND appointment_date='2026-12-16';"]).trim());
  const dbSlotIdemCount = Number(psql(TEST_DB, ['-t', '-A', '-c', "SELECT count(*) FROM public.appointment_command_idempotency WHERE tenant_id='conc_tenant' AND client_request_id LIKE 'conc-slot-race-%';"]).trim());

  assert.equal(slotSucceeded.length, 1, `Expected exactly 1 slot winner, got ${slotSucceeded.length}`);
  assert.equal(slotConflicted.length, 1, `Expected exactly 1 MINA_APPT_CONFLICT loser, got ${slotConflicted.length}`);
  assert.equal(dbSlotCount, 1, `Expected 1 committed appointment in slot race, got ${dbSlotCount}`);
  assert.equal(dbSlotIdemCount, 1, `Expected 1 idempotency row (loser rolled back), got ${dbSlotIdemCount}`);
  addConc(`PASS [Concurrency B] 2 simultaneous sessions racing for same slot -> winner=1, MINA_APPT_CONFLICT=1, dbRows=${dbSlotCount}, idemRows=${dbSlotIdemCount}`);

  // --- Concurrency Test C: 4 simultaneous sessions posting SAME payment idempotency_key ---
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
    psqlAsync(TEST_DB, paySameKeySql),
    psqlAsync(TEST_DB, paySameKeySql),
    psqlAsync(TEST_DB, paySameKeySql),
    psqlAsync(TEST_DB, paySameKeySql),
  ]);
  const payPayloads = paySameKeyResults.map((r) => {
    assert.equal(r.code, 0, `Concurrent same-key payment failed: ${r.stderr}`);
    const jsonLine = r.stdout.split('\n').find((l) => l.trim().startsWith('{'));
    return JSON.parse(jsonLine);
  });
  const freshPayCount = payPayloads.filter((p) => p.idempotentReplay === false).length;
  const replayPayCount = payPayloads.filter((p) => p.idempotentReplay === true).length;
  const uniquePayIds = new Set(payPayloads.map((p) => p.paymentId));
  const dbPayRows = Number(psql(TEST_DB, ['-t', '-A', '-c', "SELECT count(*) FROM public.payments WHERE tenant_id='conc_tenant' AND idempotency_key='conc-pay-same-key-001';"]).trim());
  const dbJournalRows = Number(psql(TEST_DB, ['-t', '-A', '-c', "SELECT count(*) FROM public.journal_entries WHERE tenant_id='conc_tenant';"]).trim());
  const dbTxRows = Number(psql(TEST_DB, ['-t', '-A', '-c', "SELECT count(*) FROM public.finance_transactions WHERE tenant_id='conc_tenant';"]).trim());
  const dbPayIdemRows = Number(psql(TEST_DB, ['-t', '-A', '-c', "SELECT count(*) FROM public.finance_command_idempotency WHERE tenant_id='conc_tenant' AND idempotency_key='conc-pay-same-key-001';"]).trim());
  const journalBalance = psql(TEST_DB, ['-t', '-A', '-c', "SELECT SUM(debit_toman) || ':' || SUM(credit_toman) FROM public.journal_lines WHERE tenant_id='conc_tenant';"]).trim();

  assert.equal(freshPayCount, 1, `Expected 1 fresh payment commit, got ${freshPayCount}`);
  assert.equal(replayPayCount, 3, `Expected 3 payment replays, got ${replayPayCount}`);
  assert.equal(uniquePayIds.size, 1, `Expected 1 unique paymentId, got ${uniquePayIds.size}`);
  assert.equal(dbPayRows, 1, `Expected 1 payment row, got ${dbPayRows}`);
  assert.equal(dbJournalRows, 1, `Expected 1 journal_entry row, got ${dbJournalRows}`);
  assert.equal(dbTxRows, 1, `Expected 1 finance_transaction row, got ${dbTxRows}`);
  assert.equal(dbPayIdemRows, 1, `Expected 1 finance_command_idempotency row, got ${dbPayIdemRows}`);
  assert.equal(journalBalance, '1500000:1500000', `Expected balanced 1500000:1500000 journal, got ${journalBalance}`);
  addConc(`PASS [Concurrency C] 4 simultaneous sessions same payment key -> fresh=1, replay=3, uniqueId=1, payments=${dbPayRows}, journals=${dbJournalRows}, tx=${dbTxRows}, idem=${dbPayIdemRows}, debit:credit=${journalBalance}`);

  // --- Concurrency Test D: 2 simultaneous payments racing against remaining 500,000 balance (atomic guard) ---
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
    psqlAsync(TEST_DB, makePayBalanceRaceSql('conc-bal-race-1')),
    psqlAsync(TEST_DB, makePayBalanceRaceSql('conc-bal-race-2')),
  ]);
  const balWinners = balanceRaceResults.filter((r) => r.code === 0);
  const balRejected = balanceRaceResults.filter((r) => r.code !== 0 && r.stderr.includes('MINA_FIN_CHARGE_OVERPAID'));
  const finalAllocated = Number(psql(TEST_DB, ['-t', '-A', '-c', "SELECT allocated_paid_amount FROM public.service_charges WHERE treatment_id='99999999-cccc-4000-8000-000000000001';"]).trim());
  const finalPayCount = Number(psql(TEST_DB, ['-t', '-A', '-c', "SELECT count(*) FROM public.payments WHERE tenant_id='conc_tenant';"]).trim());
  const finalJournalCount = Number(psql(TEST_DB, ['-t', '-A', '-c', "SELECT count(*) FROM public.journal_entries WHERE tenant_id='conc_tenant';"]).trim());
  const finalTxCount = Number(psql(TEST_DB, ['-t', '-A', '-c', "SELECT count(*) FROM public.finance_transactions WHERE tenant_id='conc_tenant';"]).trim());
  const finalIdemCount = Number(psql(TEST_DB, ['-t', '-A', '-c', "SELECT count(*) FROM public.finance_command_idempotency WHERE tenant_id='conc_tenant';"]).trim());

  assert.equal(balWinners.length, 1, `Expected 1 balance race winner, got ${balWinners.length}`);
  assert.equal(balRejected.length, 1, `Expected 1 MINA_FIN_CHARGE_OVERPAID rejection, got ${balRejected.length}`);
  assert.equal(finalAllocated, 2000000, `Expected exact allocated_paid_amount=2000000, got ${finalAllocated}`);
  assert.equal(finalPayCount, 2, `Expected exact 2 total payments (loser fully rolled back), got ${finalPayCount}`);
  assert.equal(finalJournalCount, 2, `Expected exact 2 journal_entries, got ${finalJournalCount}`);
  assert.equal(finalTxCount, 2, `Expected exact 2 finance_transactions, got ${finalTxCount}`);
  assert.equal(finalIdemCount, 2, `Expected exact 2 finance_command_idempotency rows, got ${finalIdemCount}`);
  addConc(`PASS [Concurrency D] 2 simultaneous payments racing for final 500k open balance -> winner=1, MINA_FIN_CHARGE_OVERPAID=1 (atomic rollback), allocated=${finalAllocated}/2000000, payments=${finalPayCount}, journals=${finalJournalCount}, tx=${finalTxCount}, idem=${finalIdemCount}`);

  fs.writeFileSync(path.join(LOG_DIR, 'pg-concurrency-atomic.log'), `${concLog.join('\n')}\n`, 'utf8');
  console.log('\n[GE-0032] ALL REAL POSTGRESQL 15.20 + pgTAP + CONCURRENCY TESTS PASSED!');
}

main().catch((err) => {
  console.error('[GE-0032] FAILED:', err);
  process.exit(1);
});
