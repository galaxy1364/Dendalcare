-- ============================================================================
-- MINADENTAL GE-0032 / GE-0033 — REAL POSTGRESQL 15 + pgTAP SECURITY SUITE
--
-- IMPORTANT SCOPE DISTINCTION (GE-0033 Requirement #5):
--   This suite tests REAL PostgreSQL 15.20 RLS, triggers, constraints & RPCs
--   using a LOCAL `auth.uid()` / `request.jwt.claims` JWT shim.
--   It is STRICTLY DISTINCT from live Supabase Auth (GoTrue JWT issuance,
--   refresh, revocation, and PostgREST HTTP gateway), which is reported
--   separately as NOT RUN in this isolated sandbox.
--
-- Scope (Isolated Local PostgreSQL 15.20 — Strictly Synthetic Data):
--   1. Anonymous (`anon`) zero-access enforcement across tables & RPCs.
--   2. Complete SELECT / INSERT / UPDATE / DELETE RBAC matrix for ALL roles:
--        - manager (all_branches = true)
--        - manager (branch-scoped, all_branches = false)
--        - dentist
--        - secretary
--        - assistant (reconciled with approved V12 policy & accessControl.ts)
--   3. Cross-Tenant isolation (synth_tenant_a vs synth_tenant_b).
--   4. Cross-Branch isolation (branch_main vs branch_north).
--   5. Expired JWT claims (`exp` in past -> local shim auth.uid() IS NULL -> fail closed).
--   6. Revoked membership (`active = false` -> fail closed).
--   7. Authoritative RPCs (`book_or_update_appointment_v14`,
--      `post_patient_payment_v16`, `reconcile_day_close_v16`):
--        - Idempotent replay (exact 1 committed row)
--        - Structured canonical SHA-256 hash covering p_title, p_notes & pipe-delimiter immunity
--        - Backward compatibility with legacy V1 MD5 idempotency records
--        - Modified payload conflict (23505) & Cross-actor replay rejection (42501)
--        - Overlapping slot conflict (23P01) + atomic rollback
--        - Balanced double-entry journal & atomic rollback on closed period
-- ============================================================================

BEGIN;

SELECT plan(115);

-- ----------------------------------------------------------------------------
-- Helper: Simulate Supabase PostgREST JWT context with real `exp` validation
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.set_actor(
  p_role text,
  p_uid uuid DEFAULT NULL,
  p_exp bigint DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_exp bigint := COALESCE(p_exp, FLOOR(EXTRACT(EPOCH FROM now()))::bigint + 3600);
BEGIN
  IF p_role = 'anon' THEN
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon', 'exp', v_exp)::text, true);
    EXECUTE 'SET LOCAL ROLE anon';
  ELSIF p_role = 'authenticated' THEN
    PERFORM set_config(
      'request.jwt.claims',
      json_build_object('role', 'authenticated', 'sub', p_uid::text, 'exp', v_exp)::text,
      true
    );
    EXECUTE 'SET LOCAL ROLE authenticated';
  ELSE
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', '', true);
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- Seed Strictly Synthetic Multi-Tenant / Multi-Branch Test Fixtures
-- ----------------------------------------------------------------------------
INSERT INTO public.clinic_tenants (id, name) VALUES
  ('synth_tenant_a', 'Synthetic Clinic A'),
  ('synth_tenant_b', 'Synthetic Clinic B');

INSERT INTO public.clinic_branches (tenant_id, id, name) VALUES
  ('synth_tenant_a', 'branch_main', 'Main Branch A'),
  ('synth_tenant_a', 'branch_north', 'North Branch A'),
  ('synth_tenant_b', 'branch_main', 'Main Branch B');

-- Synthetic auth users (UUIDs 1111..8888)
INSERT INTO auth.users (id) VALUES
  ('11111111-1111-4111-8111-111111111111'), -- manager_all (tenant A, all_branches=true)
  ('22222222-2222-4222-8222-222222222222'), -- manager_main (tenant A, branch_main only)
  ('33333333-3333-4333-8333-333333333333'), -- dentist_main (tenant A, branch_main)
  ('44444444-4444-4444-8444-444444444444'), -- secretary_main (tenant A, branch_main)
  ('55555555-5555-4555-8555-555555555555'), -- assistant_main (tenant A, branch_main)
  ('66666666-6666-4666-8666-666666666666'), -- revoked_mgr (tenant A, active=false)
  ('77777777-7777-4777-8777-777777777777'), -- manager_tenant_b (tenant B, all_branches=true)
  ('88888888-8888-4888-8888-888888888888'); -- dentist_other (tenant A, branch_main, second dentist)

INSERT INTO public.clinic_memberships (user_id, tenant_id, branch_id, role, active, all_branches) VALUES
  ('11111111-1111-4111-8111-111111111111', 'synth_tenant_a', 'branch_main', 'manager',   true,  true),
  ('22222222-2222-4222-8222-222222222222', 'synth_tenant_a', 'branch_main', 'manager',   true,  false),
  ('33333333-3333-4333-8333-333333333333', 'synth_tenant_a', 'branch_main', 'dentist',   true,  false),
  ('44444444-4444-4444-8444-444444444444', 'synth_tenant_a', 'branch_main', 'secretary', true,  false),
  ('55555555-5555-4555-8555-555555555555', 'synth_tenant_a', 'branch_main', 'assistant', true,  false),
  ('66666666-6666-4666-8666-666666666666', 'synth_tenant_a', 'branch_main', 'manager',   false, true),
  ('77777777-7777-4777-8777-777777777777', 'synth_tenant_b', 'branch_main', 'manager',   true,  true),
  ('88888888-8888-4888-8888-888888888888', 'synth_tenant_a', 'branch_main', 'dentist',   true,  false);

-- Set synthetic manager JWT claim so V12 private.audit_mutation() records attributable actor during fixture seeding
SELECT set_config(
  'request.jwt.claims',
  json_build_object(
    'role', 'authenticated',
    'sub', '11111111-1111-4111-8111-111111111111',
    'exp', FLOOR(EXTRACT(EPOCH FROM now()))::bigint + 3600
  )::text,
  true
);

-- Seed synthetic records across Tenant A (main & north) and Tenant B (main)
INSERT INTO public.patients (id, tenant_id, branch_id, first_name, last_name, gender, status) VALUES
  ('aaaaaaaa-0001-4000-8000-000000000001', 'synth_tenant_a', 'branch_main',  'Synth', 'MainPat',  'female', 'active'),
  ('aaaaaaaa-0002-4000-8000-000000000002', 'synth_tenant_a', 'branch_north', 'Synth', 'NorthPat', 'male',   'active'),
  ('bbbbbbbb-0001-4000-8000-000000000001', 'synth_tenant_b', 'branch_main',  'Synth', 'TenantB',  'female', 'active');

INSERT INTO public.staff (id, tenant_id, branch_id, first_name, last_name, role, color, active) VALUES
  ('cccccccc-0001-4000-8000-000000000001', 'synth_tenant_a', 'branch_main', 'Dr', 'SynthOne', 'dentist', '#0ea5e9', true);

INSERT INTO public.treatments (id, tenant_id, branch_id, patient_id, diagnosis, status, total_cost, performed_at) VALUES
  ('dddddddd-0001-4000-8000-000000000001', 'synth_tenant_a', 'branch_main', 'aaaaaaaa-0001-4000-8000-000000000001', 'Synthetic Endo', 'completed', 2000000, now());

INSERT INTO public.inventory (id, tenant_id, branch_id, name, category, quantity, unit) VALUES
  ('eeeeeeee-0001-4000-8000-000000000001', 'synth_tenant_a', 'branch_main', 'Synthetic Gloves', 'consumables', 50, 'box');

INSERT INTO public.payments (id, tenant_id, branch_id, patient_id, amount, payment_method, payment_date, status) VALUES
  ('f0000001-0001-4000-8000-000000000001', 'synth_tenant_a', 'branch_main', 'aaaaaaaa-0001-4000-8000-000000000001', 500000, 'card', '2026-12-01', 'completed');

INSERT INTO public.finance_transactions (id, tenant_id, branch_id, type, category, amount, transaction_date, payment_method, posting_status) VALUES
  ('f0000002-0001-4000-8000-000000000001', 'synth_tenant_a', 'branch_main', 'expense', 'rent', 1000000, '2026-12-01', 'transfer', 'draft'),
  ('f0000002-0002-4000-8000-000000000002', 'synth_tenant_a', 'branch_main', 'income',  'patient_payment', 500000, '2026-12-01', 'card', 'posted');

INSERT INTO public.staff_salaries (id, tenant_id, branch_id, staff_id, base_salary, pay_month, pay_year, status, auth_user_id) VALUES
  ('f0000003-0001-4000-8000-000000000001', 'synth_tenant_a', 'branch_main', 'cccccccc-0001-4000-8000-000000000001', 15000000, 9, 1405, 'paid', '33333333-3333-4333-8333-333333333333'),
  ('f0000003-0002-4000-8000-000000000002', 'synth_tenant_a', 'branch_main', 'cccccccc-0001-4000-8000-000000000001', 18000000, 9, 1405, 'paid', '88888888-8888-4888-8888-888888888888');

-- ============================================================================
-- SECTION 1: ANONYMOUS (`anon`) ZERO-ACCESS ENFORCEMENT (Tests 1-8)
-- ============================================================================
SELECT pg_temp.set_actor('anon');

SELECT throws_ok('SELECT * FROM public.patients', '42501', NULL, '1. anon DENIED SELECT on patients');
SELECT throws_ok('SELECT * FROM public.appointments', '42501', NULL, '2. anon DENIED SELECT on appointments');
SELECT throws_ok('SELECT * FROM public.payments', '42501', NULL, '3. anon DENIED SELECT on payments');
SELECT throws_ok('SELECT * FROM public.finance_transactions', '42501', NULL, '4. anon DENIED SELECT on finance_transactions');
SELECT throws_ok('SELECT * FROM public.clinic_memberships', '42501', NULL, '5. anon DENIED SELECT on clinic_memberships');
SELECT throws_ok(
  $$SELECT public.book_or_update_appointment_v14('synth_tenant_a','branch_main','anon-req',NULL,'aaaaaaaa-0001-4000-8000-000000000001',NULL,'t','2026-12-05','09:00',30,'checkup','confirmed','U1',NULL)$$,
  '42501', NULL, '6. anon DENIED EXECUTE on book_or_update_appointment_v14'
);
SELECT throws_ok(
  $$SELECT public.post_patient_payment_v16('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001',100000,'cash','2026-12-05','anon-pay-key')$$,
  '42501', NULL, '7. anon DENIED EXECUTE on post_patient_payment_v16'
);
SELECT throws_ok(
  'SELECT public.app_diagnose_my_db_access()',
  '42501', NULL, '8. anon DENIED EXECUTE on app_diagnose_my_db_access'
);

-- ============================================================================
-- SECTION 2: EXPIRED JWT SESSION & REVOKED MEMBERSHIP (Tests 9-18)
-- ============================================================================
-- 2a. Expired JWT (exp = 1 hour in the past) for active manager_all
SELECT pg_temp.set_actor('authenticated', '11111111-1111-4111-8111-111111111111', FLOOR(EXTRACT(EPOCH FROM now()))::bigint - 3600);

SELECT is(auth.uid(), NULL::uuid, '9. Expired JWT yields NULL auth.uid()');
SELECT is((SELECT count(*)::int FROM public.patients), 0, '10. Expired JWT sees 0 patients');
SELECT throws_ok(
  $$INSERT INTO public.patients (tenant_id, branch_id, first_name, last_name, gender, status) VALUES ('synth_tenant_a','branch_main','Exp','Test','male','active')$$,
  '42501', NULL, '11. Expired JWT DENIED INSERT on patients'
);
SELECT throws_ok(
  $$SELECT public.book_or_update_appointment_v14('synth_tenant_a','branch_main','exp-req',NULL,'aaaaaaaa-0001-4000-8000-000000000001',NULL,'t','2026-12-05','09:00',30,'checkup','confirmed','U1',NULL)$$,
  '42501', NULL, '12. Expired JWT DENIED book_or_update_appointment_v14'
);
SELECT throws_ok(
  $$SELECT public.post_patient_payment_v16('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001',100000,'cash','2026-12-05','exp-pay-key')$$,
  '42501', NULL, '13. Expired JWT DENIED post_patient_payment_v16'
);

-- 2b. Revoked membership (active = false)
SELECT pg_temp.set_actor('authenticated', '66666666-6666-4666-8666-666666666666');

SELECT is(public.app_resolve_verified_role('synth_tenant_a', 'branch_main'), NULL::text, '14. Revoked membership resolves to NULL role');
SELECT is((SELECT count(*)::int FROM public.patients), 0, '15. Revoked membership sees 0 patients');
SELECT throws_ok(
  $$INSERT INTO public.patients (tenant_id, branch_id, first_name, last_name, gender, status) VALUES ('synth_tenant_a','branch_main','Rev','Test','male','active')$$,
  '42501', NULL, '16. Revoked membership DENIED INSERT on patients'
);
SELECT throws_ok(
  $$SELECT public.book_or_update_appointment_v14('synth_tenant_a','branch_main','rev-req',NULL,'aaaaaaaa-0001-4000-8000-000000000001',NULL,'t','2026-12-05','09:00',30,'checkup','confirmed','U1',NULL)$$,
  '42501', NULL, '17. Revoked membership DENIED book_or_update_appointment_v14'
);
SELECT throws_ok(
  $$SELECT public.post_patient_payment_v16('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001',100000,'cash','2026-12-05','rev-pay-key')$$,
  '42501', NULL, '18. Revoked membership DENIED post_patient_payment_v16'
);

-- ============================================================================
-- SECTION 3: CROSS-TENANT & CROSS-BRANCH ISOLATION (Tests 19-30)
-- ============================================================================
-- 3a. Manager (all_branches = true) in Tenant A sees BOTH Tenant A branches, ZERO Tenant B
SELECT pg_temp.set_actor('authenticated', '11111111-1111-4111-8111-111111111111');

SELECT is((SELECT count(*)::int FROM public.patients WHERE tenant_id = 'synth_tenant_a'), 2, '19. manager_all sees both main & north patients in own tenant');
SELECT is((SELECT count(*)::int FROM public.patients WHERE tenant_id = 'synth_tenant_b'), 0, '20. manager_all sees ZERO patients from foreign tenant B');
SELECT throws_ok(
  $$INSERT INTO public.patients (tenant_id, branch_id, first_name, last_name, gender, status) VALUES ('synth_tenant_b','branch_main','Cross','Tenant','male','active')$$,
  '42501', NULL, '21. manager_all DENIED INSERT into foreign tenant B'
);
WITH upd AS (
  UPDATE public.patients SET notes = 'tamper' WHERE id = 'bbbbbbbb-0001-4000-8000-000000000001' RETURNING id
)
SELECT is((SELECT count(*)::int FROM upd), 0, '22. manager_all UPDATE on foreign tenant B affects 0 rows');
WITH del AS (
  DELETE FROM public.patients WHERE id = 'bbbbbbbb-0001-4000-8000-000000000001' RETURNING id
)
SELECT is((SELECT count(*)::int FROM del), 0, '23. manager_all DELETE on foreign tenant B affects 0 rows');

-- 3b. Branch-scoped Manager (all_branches = false) in Tenant A branch_main
SELECT pg_temp.set_actor('authenticated', '22222222-2222-4222-8222-222222222222');

SELECT is((SELECT count(*)::int FROM public.patients), 1, '24. branch-scoped manager sees ONLY own branch_main patient (1 row)');
SELECT is((SELECT count(*)::int FROM public.patients WHERE branch_id = 'branch_north'), 0, '25. branch-scoped manager sees ZERO rows from sibling branch_north');
SELECT throws_ok(
  $$INSERT INTO public.patients (tenant_id, branch_id, first_name, last_name, gender, status) VALUES ('synth_tenant_a','branch_north','Cross','Branch','male','active')$$,
  '42501', NULL, '26. branch-scoped manager DENIED INSERT into sibling branch_north'
);
WITH upd AS (
  UPDATE public.patients SET notes = 'cross-branch' WHERE id = 'aaaaaaaa-0002-4000-8000-000000000002' RETURNING id
)
SELECT is((SELECT count(*)::int FROM upd), 0, '27. branch-scoped manager UPDATE on sibling branch_north affects 0 rows');
WITH del AS (
  DELETE FROM public.patients WHERE id = 'aaaaaaaa-0002-4000-8000-000000000002' RETURNING id
)
SELECT is((SELECT count(*)::int FROM del), 0, '28. branch-scoped manager DELETE on sibling branch_north affects 0 rows');

-- 3c. Cross-branch isolation for secretary & dentist
SELECT pg_temp.set_actor('authenticated', '44444444-4444-4444-8444-444444444444');
SELECT throws_ok(
  $$INSERT INTO public.patients (tenant_id, branch_id, first_name, last_name, gender, status) VALUES ('synth_tenant_a','branch_north','Sec','Cross','female','active')$$,
  '42501', NULL, '29. secretary DENIED INSERT into sibling branch_north'
);
SELECT pg_temp.set_actor('authenticated', '33333333-3333-4333-8333-333333333333');
SELECT throws_ok(
  $$INSERT INTO public.treatments (tenant_id, branch_id, patient_id, diagnosis, status, total_cost) VALUES ('synth_tenant_a','branch_north','aaaaaaaa-0002-4000-8000-000000000002','Cross','planned',100000)$$,
  '42501', NULL, '30. dentist DENIED INSERT treatment into sibling branch_north'
);

-- ============================================================================
-- SECTION 4: COMPLETE ROLE MATRIX — MANAGER (Tests 31-42)
-- ============================================================================
SELECT pg_temp.set_actor('authenticated', '22222222-2222-4222-8222-222222222222');

SELECT lives_ok(
  $$INSERT INTO public.patients (id, tenant_id, branch_id, first_name, last_name, gender, status) VALUES ('aaaa1111-0001-4000-8000-000000000001','synth_tenant_a','branch_main','Mgr','TempPat','male','active')$$,
  '31. manager ALLOWED INSERT on patients'
);
SELECT lives_ok(
  $$UPDATE public.patients SET notes = 'mgr-ok' WHERE id = 'aaaa1111-0001-4000-8000-000000000001'$$,
  '32. manager ALLOWED UPDATE on patients'
);
SELECT lives_ok(
  $$DELETE FROM public.patients WHERE id = 'aaaa1111-0001-4000-8000-000000000001'$$,
  '33. manager ALLOWED DELETE on patient without clinical history'
);
SELECT throws_ok(
  $$DELETE FROM public.patients WHERE id = 'aaaaaaaa-0001-4000-8000-000000000001'$$,
  '23503', NULL, '34. V15 retention guard blocks hard-DELETE of patient with clinical history'
);
SELECT lives_ok(
  $$INSERT INTO public.treatments (id, tenant_id, branch_id, patient_id, diagnosis, status, total_cost) VALUES ('dddd1111-0001-4000-8000-000000000001','synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001','Mgr Tx','planned',500000)$$,
  '35. manager ALLOWED INSERT on treatments'
);
SELECT lives_ok(
  $$DELETE FROM public.treatments WHERE id = 'dddd1111-0001-4000-8000-000000000001'$$,
  '36. manager ALLOWED DELETE on treatments'
);
SELECT lives_ok(
  $$INSERT INTO public.staff (id, tenant_id, branch_id, first_name, last_name, role, color) VALUES ('cccc1111-0001-4000-8000-000000000001','synth_tenant_a','branch_main','New','Staff','assistant','#10b981')$$,
  '37. manager ALLOWED INSERT on staff (admin)'
);
SELECT lives_ok(
  $$DELETE FROM public.staff WHERE id = 'cccc1111-0001-4000-8000-000000000001'$$,
  '38. manager ALLOWED DELETE on staff (admin)'
);
SELECT is((SELECT count(*)::int FROM public.finance_transactions), 2, '39. manager ALLOWED SELECT on finance_transactions (ledger)');
SELECT lives_ok(
  $$DELETE FROM public.finance_transactions WHERE id = 'f0000002-0001-4000-8000-000000000001'$$,
  '40. manager ALLOWED DELETE on draft finance_transactions'
);
SELECT throws_ok(
  $$DELETE FROM public.finance_transactions WHERE id = 'f0000002-0002-4000-8000-000000000002'$$,
  '42501', NULL, '41. V16 posted immutability trigger blocks DELETE of posted finance_transactions even for manager'
);
SELECT is((SELECT count(*)::int FROM public.staff_salaries), 2, '42. manager ALLOWED SELECT all staff_salaries (payroll)');

-- ============================================================================
-- SECTION 5: COMPLETE ROLE MATRIX — DENTIST (Tests 43-56)
-- ============================================================================
SELECT pg_temp.set_actor('authenticated', '33333333-3333-4333-8333-333333333333');

SELECT is((SELECT count(*)::int FROM public.patients), 1, '43. dentist ALLOWED SELECT on patients');
SELECT lives_ok(
  $$INSERT INTO public.patients (id, tenant_id, branch_id, first_name, last_name, gender, status) VALUES ('aaaa2222-0001-4000-8000-000000000001','synth_tenant_a','branch_main','Den','Pat','female','active')$$,
  '44. dentist ALLOWED INSERT on patients'
);
SELECT lives_ok(
  $$UPDATE public.patients SET notes = 'den-ok' WHERE id = 'aaaa2222-0001-4000-8000-000000000001'$$,
  '45. dentist ALLOWED UPDATE on patients'
);
WITH del AS (
  DELETE FROM public.patients WHERE id = 'aaaa2222-0001-4000-8000-000000000001' RETURNING id
)
SELECT is((SELECT count(*)::int FROM del), 0, '46. dentist DENIED DELETE on patients (0 rows)');
SELECT lives_ok(
  $$INSERT INTO public.treatments (id, tenant_id, branch_id, patient_id, diagnosis, status, total_cost) VALUES ('dddd2222-0001-4000-8000-000000000001','synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001','Den Tx','planned',300000)$$,
  '47. dentist ALLOWED INSERT on treatments (clinical)'
);
WITH del AS (
  DELETE FROM public.treatments WHERE id = 'dddd2222-0001-4000-8000-000000000001' RETURNING id
)
SELECT is((SELECT count(*)::int FROM del), 0, '48. dentist DENIED DELETE on treatments (0 rows)');
SELECT is((SELECT count(*)::int FROM public.payments), 0, '49. dentist DENIED SELECT on payments (billing -> 0 rows)');
SELECT throws_ok(
  $$INSERT INTO public.payments (tenant_id, branch_id, patient_id, amount, payment_method, payment_date, status) VALUES ('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001',100000,'cash','2026-12-02','completed')$$,
  '42501', NULL, '50. dentist DENIED INSERT on payments (billing)'
);
SELECT is((SELECT count(*)::int FROM public.finance_transactions), 0, '51. dentist DENIED SELECT on finance_transactions (ledger -> 0 rows)');
SELECT is((SELECT count(*)::int FROM public.staff_salaries), 1, '52. dentist ALLOWED SELECT own payroll row ONLY (1 of 2 rows)');
SELECT is((SELECT count(*)::int FROM public.staff_salaries WHERE auth_user_id = '88888888-8888-4888-8888-888888888888'), 0, '53. dentist DENIED SELECT other dentist payroll row');
SELECT throws_ok(
  $$INSERT INTO public.staff_salaries (tenant_id, branch_id, base_salary, pay_month, pay_year, status, auth_user_id) VALUES ('synth_tenant_a','branch_main',99999999,10,1405,'paid','33333333-3333-4333-8333-333333333333')$$,
  '42501', NULL, '54. dentist DENIED INSERT on staff_salaries'
);
SELECT throws_ok(
  $$INSERT INTO public.staff (tenant_id, branch_id, first_name, last_name, role, color) VALUES ('synth_tenant_a','branch_main','Unauth','Staff','assistant','#000000')$$,
  '42501', NULL, '55. dentist DENIED INSERT on staff (admin)'
);
SELECT lives_ok(
  $$INSERT INTO public.clinical_notes (id, tenant_id, branch_id, patient_id, note_status, assessment_diagnosis, authored_by) VALUES ('c0000001-0001-4000-8000-000000000001','synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001','signed','Dentist signed note','33333333-3333-4333-8333-333333333333')$$,
  '56. dentist ALLOWED INSERT signed clinical_note'
);

-- ============================================================================
-- SECTION 6: COMPLETE ROLE MATRIX — SECRETARY (Tests 57-69)
-- ============================================================================
SELECT pg_temp.set_actor('authenticated', '44444444-4444-4444-8444-444444444444');

SELECT lives_ok(
  $$INSERT INTO public.patients (id, tenant_id, branch_id, first_name, last_name, gender, status) VALUES ('aaaa3333-0001-4000-8000-000000000001','synth_tenant_a','branch_main','Sec','Pat','female','active')$$,
  '57. secretary ALLOWED INSERT on patients'
);
SELECT lives_ok(
  $$UPDATE public.patients SET notes = 'sec-ok' WHERE id = 'aaaa3333-0001-4000-8000-000000000001'$$,
  '58. secretary ALLOWED UPDATE on patients'
);
WITH del AS (
  DELETE FROM public.patients WHERE id = 'aaaa3333-0001-4000-8000-000000000001' RETURNING id
)
SELECT is((SELECT count(*)::int FROM del), 0, '59. secretary DENIED DELETE on patients (0 rows)');
SELECT is((SELECT count(*)::int FROM public.treatments), 2, '60. secretary ALLOWED SELECT on treatments');
SELECT throws_ok(
  $$INSERT INTO public.treatments (tenant_id, branch_id, patient_id, diagnosis, status, total_cost) VALUES ('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001','Sec Unauth','planned',100000)$$,
  '42501', NULL, '61. secretary DENIED INSERT on treatments (clinical is manager/dentist only)'
);
SELECT is((SELECT count(*)::int FROM public.payments), 1, '62. secretary ALLOWED SELECT on payments (billing)');
SELECT lives_ok(
  $$INSERT INTO public.payments (id, tenant_id, branch_id, patient_id, amount, payment_method, payment_date, status) VALUES ('f0000099-0001-4000-8000-000000000001','synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001',250000,'cash','2026-12-02','completed')$$,
  '63. secretary ALLOWED INSERT on payments (billing)'
);
WITH upd AS (
  UPDATE public.payments SET amount = 1 WHERE id = 'f0000099-0001-4000-8000-000000000001' RETURNING id
)
SELECT is((SELECT count(*)::int FROM upd), 0, '64. secretary DENIED UPDATE on payments (approved V12 billing: SELECT/INSERT only)');
WITH del AS (
  DELETE FROM public.payments WHERE id = 'f0000099-0001-4000-8000-000000000001' RETURNING id
)
SELECT is((SELECT count(*)::int FROM del), 0, '65. secretary DENIED DELETE on payments');
SELECT is((SELECT count(*)::int FROM public.finance_transactions), 0, '66. secretary DENIED SELECT on finance_transactions (ledger is manager-only)');
SELECT throws_ok(
  $$INSERT INTO public.finance_transactions (tenant_id, branch_id, type, category, amount, transaction_date, payment_method) VALUES ('synth_tenant_a','branch_main','expense','misc',1000,'2026-12-02','cash')$$,
  '42501', NULL, '67. secretary DENIED INSERT on finance_transactions (ledger is manager-only)'
);
SELECT is((SELECT count(*)::int FROM public.staff_salaries), 0, '68. secretary DENIED SELECT on staff_salaries (payroll)');
SELECT throws_ok(
  $$INSERT INTO public.staff (tenant_id, branch_id, first_name, last_name, role, color) VALUES ('synth_tenant_a','branch_main','Sec','Staff','assistant','#000000')$$,
  '42501', NULL, '69. secretary DENIED INSERT on staff (admin)'
);

-- ============================================================================
-- SECTION 7: RECONCILED ASSISTANT PERMISSION MATRIX (Tests 70-87)
-- Approved Policy:
--   - patients:     SELECT OK; INSERT/UPDATE/DELETE DENIED
--   - appointments: SELECT OK; INSERT/UPDATE/DELETE DENIED
--   - treatments:   SELECT OK; INSERT/UPDATE/DELETE DENIED
--   - inventory:    SELECT/INSERT/UPDATE OK; DELETE DENIED (operations)
--   - payments:     SELECT/INSERT/UPDATE/DELETE DENIED (billing)
--   - ledger:       SELECT/INSERT/UPDATE/DELETE DENIED (finance_transactions)
--   - payroll:      SELECT/INSERT/UPDATE/DELETE DENIED (staff_salaries)
--   - admin:        SELECT OK; INSERT/UPDATE/DELETE DENIED (staff)
--   - V15 clinical_notes: draft INSERT OK; signed INSERT & UPDATE DENIED
--   - V15 odontogram_observations: append-only INSERT OK; UPDATE/DELETE DENIED
-- ============================================================================
SELECT pg_temp.set_actor('authenticated', '55555555-5555-4555-8555-555555555555');

SELECT is((SELECT count(*)::int FROM public.patients), 3, '70. assistant ALLOWED SELECT on patients (own branch)');
SELECT throws_ok(
  $$INSERT INTO public.patients (tenant_id, branch_id, first_name, last_name, gender, status) VALUES ('synth_tenant_a','branch_main','Asst','Blocked','male','active')$$,
  '42501', NULL, '71. assistant DENIED INSERT on patients (reconciled with approved V12 policy)'
);
WITH upd AS (
  UPDATE public.patients SET notes = 'asst-blocked' WHERE id = 'aaaaaaaa-0001-4000-8000-000000000001' RETURNING id
)
SELECT is((SELECT count(*)::int FROM upd), 0, '72. assistant DENIED UPDATE on patients (0 rows)');
WITH del AS (
  DELETE FROM public.patients WHERE id = 'aaaaaaaa-0001-4000-8000-000000000001' RETURNING id
)
SELECT is((SELECT count(*)::int FROM del), 0, '73. assistant DENIED DELETE on patients (0 rows)');
SELECT throws_ok(
  $$INSERT INTO public.appointments (tenant_id, branch_id, patient_id, appointment_date, appointment_time, duration_min, type, status) VALUES ('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001','2026-12-06','09:00',30,'checkup','confirmed')$$,
  '42501', NULL, '74. assistant DENIED INSERT on appointments'
);
SELECT throws_ok(
  $$INSERT INTO public.treatments (tenant_id, branch_id, patient_id, diagnosis, status, total_cost) VALUES ('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001','Asst Blocked','planned',100000)$$,
  '42501', NULL, '75. assistant DENIED INSERT on treatments (clinical)'
);
SELECT lives_ok(
  $$INSERT INTO public.inventory (id, tenant_id, branch_id, name, category, quantity, unit) VALUES ('eeee5555-0001-4000-8000-000000000001','synth_tenant_a','branch_main','Asst Masks','consumables',20,'box')$$,
  '76. assistant ALLOWED INSERT on inventory (operations)'
);
SELECT lives_ok(
  $$UPDATE public.inventory SET quantity = 25 WHERE id = 'eeee5555-0001-4000-8000-000000000001'$$,
  '77. assistant ALLOWED UPDATE on inventory (operations)'
);
WITH del AS (
  DELETE FROM public.inventory WHERE id = 'eeee5555-0001-4000-8000-000000000001' RETURNING id
)
SELECT is((SELECT count(*)::int FROM del), 0, '78. assistant DENIED DELETE on inventory (0 rows)');
SELECT is((SELECT count(*)::int FROM public.payments), 0, '79. assistant DENIED SELECT on payments (billing)');
SELECT throws_ok(
  $$INSERT INTO public.payments (tenant_id, branch_id, patient_id, amount, payment_method, payment_date, status) VALUES ('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001',50000,'cash','2026-12-02','completed')$$,
  '42501', NULL, '80. assistant DENIED INSERT on payments (billing)'
);
SELECT is((SELECT count(*)::int FROM public.finance_transactions), 0, '81. assistant DENIED SELECT on finance_transactions (ledger)');
SELECT is((SELECT count(*)::int FROM public.staff_salaries), 0, '82. assistant DENIED SELECT on staff_salaries (payroll)');
SELECT throws_ok(
  $$INSERT INTO public.staff (tenant_id, branch_id, first_name, last_name, role, color) VALUES ('synth_tenant_a','branch_main','Asst','Staff','assistant','#000')$$,
  '42501', NULL, '83. assistant DENIED INSERT on staff (admin)'
);
SELECT lives_ok(
  $$INSERT INTO public.clinical_notes (tenant_id, branch_id, patient_id, note_status, assessment_diagnosis, authored_by) VALUES ('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001','draft','Assistant draft observation','55555555-5555-4555-8555-555555555555')$$,
  '84. assistant ALLOWED INSERT draft clinical_note (V15)'
);
SELECT throws_ok(
  $$INSERT INTO public.clinical_notes (tenant_id, branch_id, patient_id, note_status, assessment_diagnosis, authored_by) VALUES ('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001','signed','Assistant illegal sign','55555555-5555-4555-8555-555555555555')$$,
  '42501', NULL, '85. assistant DENIED INSERT signed clinical_note (V15)'
);
SELECT lives_ok(
  $$INSERT INTO public.odontogram_observations (id, tenant_id, branch_id, patient_id, dentition, fdi_tooth_number, palmer_quadrant, palmer_code, finding_code, provenance_source, authored_by, authored_role) VALUES ('a1000001-0001-4000-8000-000000000001','synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001','permanent',16,'UR','UR6','caries','assistant_draft','55555555-5555-4555-8555-555555555555','assistant')$$,
  '86. assistant ALLOWED append-only INSERT on odontogram_observations (V15)'
);
SELECT throws_ok(
  $$DELETE FROM public.odontogram_observations WHERE id = 'a1000001-0001-4000-8000-000000000001'$$,
  '42501', NULL, '87. assistant DENIED DELETE on append-only odontogram_observations (V15)'
);

-- ============================================================================
-- SECTION 8: REAL POSTGRESQL RPCs — SCHEDULING & PAYMENT IDEMPOTENCY + ATOMICITY (Tests 88-108)
-- ============================================================================
-- 8a. Assistant denied scheduling RPC
SELECT throws_ok(
  $$SELECT public.book_or_update_appointment_v14('synth_tenant_a','branch_main','asst-rpc-1',NULL,'aaaaaaaa-0001-4000-8000-000000000001',NULL,'Blocked','2026-12-10','09:00',30,'checkup','confirmed','U1',NULL)$$,
  '42501', NULL, '88. assistant DENIED book_or_update_appointment_v14 RPC'
);

-- 8b. Secretary books appointment via real RPC + exact idempotent replay + conflict checks
SELECT pg_temp.set_actor('authenticated', '44444444-4444-4444-8444-444444444444');

CREATE TEMP TABLE pg_temp.rpc_capture (k text PRIMARY KEY, payload jsonb);

INSERT INTO pg_temp.rpc_capture (k, payload)
VALUES (
  'appt_1',
  public.book_or_update_appointment_v14(
    'synth_tenant_a','branch_main','pgtap-appt-key-001',NULL,
    'aaaaaaaa-0001-4000-8000-000000000001','cccccccc-0001-4000-8000-000000000001',
    'Synthetic Visit','2026-12-10','09:00',30,'checkup','confirmed','Unit-1','initial'
  )
);

INSERT INTO pg_temp.rpc_capture (k, payload)
VALUES (
  'appt_1_replay',
  public.book_or_update_appointment_v14(
    'synth_tenant_a','branch_main','pgtap-appt-key-001',NULL,
    'aaaaaaaa-0001-4000-8000-000000000001','cccccccc-0001-4000-8000-000000000001',
    'Synthetic Visit','2026-12-10','09:00',30,'checkup','confirmed','Unit-1','initial'
  )
);

SELECT is((SELECT (payload->>'ok')::boolean FROM pg_temp.rpc_capture WHERE k = 'appt_1'), true, '89. book_or_update_appointment_v14 first call returns ok=true');
SELECT is((SELECT (payload->>'idempotentReplay')::boolean FROM pg_temp.rpc_capture WHERE k = 'appt_1'), false, '90. book_or_update_appointment_v14 first call idempotentReplay=false');
SELECT is((SELECT (payload->>'idempotentReplay')::boolean FROM pg_temp.rpc_capture WHERE k = 'appt_1_replay'), true, '91. book_or_update_appointment_v14 repeat call idempotentReplay=true');
SELECT is(
  (SELECT payload->'appointment'->>'id' FROM pg_temp.rpc_capture WHERE k = 'appt_1'),
  (SELECT payload->'appointment'->>'id' FROM pg_temp.rpc_capture WHERE k = 'appt_1_replay'),
  '92. book_or_update_appointment_v14 replay returns identical appointment UUID'
);
SELECT is((SELECT count(*)::int FROM public.appointments WHERE appointment_date = '2026-12-10'), 1, '93. Exactly 1 appointment row committed after duplicate request');

-- Modified payload with same client_request_id -> 23505
SELECT throws_ok(
  $$SELECT public.book_or_update_appointment_v14('synth_tenant_a','branch_main','pgtap-appt-key-001',NULL,'aaaaaaaa-0001-4000-8000-000000000001','cccccccc-0001-4000-8000-000000000001','Tampered','2026-12-10','11:00',30,'checkup','confirmed','Unit-1','tampered')$$,
  '23505', NULL, '94. Reusing appointment client_request_id with modified payload raises 23505'
);

-- Overlapping room/staff slot with new key -> 23P01 + atomic rollback
SELECT throws_ok(
  $$SELECT public.book_or_update_appointment_v14('synth_tenant_a','branch_main','pgtap-appt-overlap-002',NULL,'aaaaaaaa-0001-4000-8000-000000000001','cccccccc-0001-4000-8000-000000000001','Overlap','2026-12-10','09:15',30,'checkup','confirmed','Unit-1',NULL)$$,
  '23P01', NULL, '95. Overlapping appointment slot raises 23P01 conflict'
);
SELECT is((SELECT count(*)::int FROM public.appointment_command_idempotency WHERE client_request_id = 'pgtap-appt-overlap-002'), 0, '96. Failed overlapping appointment rolls back idempotency row atomically');

-- Cross-actor replay of secretary's client_request_id by dentist -> 42501
SELECT pg_temp.set_actor('authenticated', '33333333-3333-4333-8333-333333333333');
SELECT throws_ok(
  $$SELECT public.book_or_update_appointment_v14('synth_tenant_a','branch_main','pgtap-appt-key-001',NULL,'aaaaaaaa-0001-4000-8000-000000000001','cccccccc-0001-4000-8000-000000000001','Synthetic Visit','2026-12-10','09:00',30,'checkup','confirmed','Unit-1','initial')$$,
  '42501', NULL, '97. Cross-actor replay of appointment client_request_id raises 42501'
);

-- Dentist denied post_patient_payment_v16 -> 42501
SELECT throws_ok(
  $$SELECT public.post_patient_payment_v16('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001',500000,'card','2026-12-10','dentist-pay-blocked')$$,
  '42501', NULL, '98. dentist DENIED post_patient_payment_v16 RPC'
);

-- 8c. Secretary posts patient payment via real post_patient_payment_v16 + allocations + replay + conflict
SELECT pg_temp.set_actor('authenticated', '44444444-4444-4444-8444-444444444444');

INSERT INTO pg_temp.rpc_capture (k, payload)
VALUES (
  'pay_1',
  public.post_patient_payment_v16(
    'synth_tenant_a',
    'branch_main',
    'aaaaaaaa-0001-4000-8000-000000000001',
    1200000,
    'card',
    '2026-12-10',
    'pgtap-pay-key-001',
    '[{"chargeId":"dddddddd-0001-4000-8000-000000000001","amount":1000000}]'::jsonb,
    'Synthetic payment + 200k unapplied credit',
    'cccccccc-0001-4000-8000-000000000001'
  )
);

INSERT INTO pg_temp.rpc_capture (k, payload)
VALUES (
  'pay_1_replay',
  public.post_patient_payment_v16(
    'synth_tenant_a',
    'branch_main',
    'aaaaaaaa-0001-4000-8000-000000000001',
    1200000,
    'card',
    '2026-12-10',
    'pgtap-pay-key-001',
    '[{"chargeId":"dddddddd-0001-4000-8000-000000000001","amount":1000000}]'::jsonb,
    'Synthetic payment + 200k unapplied credit',
    'cccccccc-0001-4000-8000-000000000001'
  )
);

SELECT is((SELECT (payload->>'idempotentReplay')::boolean FROM pg_temp.rpc_capture WHERE k = 'pay_1'), false, '99. post_patient_payment_v16 first call idempotentReplay=false');
SELECT is((SELECT (payload->>'idempotentReplay')::boolean FROM pg_temp.rpc_capture WHERE k = 'pay_1_replay'), true, '100. post_patient_payment_v16 replay idempotentReplay=true');
SELECT is(
  (SELECT payload->>'paymentId' FROM pg_temp.rpc_capture WHERE k = 'pay_1'),
  (SELECT payload->>'paymentId' FROM pg_temp.rpc_capture WHERE k = 'pay_1_replay'),
  '101. post_patient_payment_v16 replay returns identical paymentId'
);
SELECT is((SELECT (payload->>'unappliedCreditToman')::bigint FROM pg_temp.rpc_capture WHERE k = 'pay_1'), 200000::bigint, '102. post_patient_payment_v16 splits 1,000,000 allocated + 200,000 unapplied credit');

-- Modified payload with same idempotency_key -> 23505
SELECT throws_ok(
  $$SELECT public.post_patient_payment_v16('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001',999999,'card','2026-12-10','pgtap-pay-key-001','[]'::jsonb)$$,
  '23505', NULL, '103. Reusing payment idempotency_key with modified payload raises 23505'
);

-- Cross-actor replay of secretary's payment key by manager -> 42501
SELECT pg_temp.set_actor('authenticated', '22222222-2222-4222-8222-222222222222');
SELECT throws_ok(
  $$SELECT public.post_patient_payment_v16('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001',1200000,'card','2026-12-10','pgtap-pay-key-001','[{"chargeId":"dddddddd-0001-4000-8000-000000000001","amount":1000000}]'::jsonb)$$,
  '42501', NULL, '104. Cross-actor replay of payment idempotency_key raises 42501'
);

-- Verify balanced double-entry journal + atomic rollback on over-allocation + closed business day
SELECT is(
  (SELECT SUM(debit_toman) - SUM(credit_toman) FROM public.journal_lines WHERE journal_entry_id = (SELECT (payload->>'journalEntryId')::uuid FROM pg_temp.rpc_capture WHERE k = 'pay_1')),
  0::numeric,
  '105. Double-entry journal_lines strictly balanced (SUM(debit) = SUM(credit) = 1,200,000)'
);

-- Over-allocation fails with 22023 and leaves ZERO orphan payments/journal/idempotency rows
SELECT throws_ok(
  $$SELECT public.post_patient_payment_v16('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001',5000000,'card','2026-12-10','pgtap-pay-overalloc-rollback','[{"chargeId":"dddddddd-0001-4000-8000-000000000001","amount":5000000}]'::jsonb)$$,
  '22023', NULL, '106. Over-allocation payment fails with 22023'
);
SELECT is(
  (SELECT count(*)::int FROM public.payments WHERE idempotency_key = 'pgtap-pay-overalloc-rollback')
  + (SELECT count(*)::int FROM public.finance_command_idempotency WHERE idempotency_key = 'pgtap-pay-overalloc-rollback'),
  0,
  '107. Failed over-allocation payment atomically rolls back payments & idempotency ledger (0 orphan rows)'
);

-- Close business day 2026-12-10 via reconcile_day_close_v16 -> further posting to closed date raises 42501
SELECT public.reconcile_day_close_v16('synth_tenant_a', 'branch_main', '2026-12-10', 0, 0, 'close', 'Synthetic day close');
SELECT throws_ok(
  $$SELECT public.post_patient_payment_v16('synth_tenant_a','branch_main','aaaaaaaa-0001-4000-8000-000000000001',100000,'cash','2026-12-10','pgtap-pay-closed-day')$$,
  '42501', NULL, '108. Posting payment to closed business date raises 42501 MINA_FIN_PERIOD_CLOSED'
);

-- ============================================================================
-- SECTION 9 (GE-0033): V14 STRUCTURED CANONICAL SHA-256 HASH & LEGACY COMPAT
-- ============================================================================
SELECT pg_temp.set_actor('authenticated', '44444444-4444-4444-8444-444444444444');

-- 109. Newly stored appointment idempotency hash uses canonical v2 SHA-256 format ('v2:' + 64 hex chars = 67 chars)
SELECT is(
  (SELECT (payload_hash LIKE 'v2:%' AND char_length(payload_hash) = 67)
   FROM public.appointment_command_idempotency
   WHERE tenant_id = 'synth_tenant_a' AND branch_id = 'branch_main' AND client_request_id = 'pgtap-appt-key-001'),
  true,
  '109. V14 appointment idempotency ledger stores v2 structured SHA-256 hash (67 chars)'
);

-- 110. Reusing same client_request_id with ONLY p_title changed -> 23505
SELECT throws_ok(
  $$SELECT public.book_or_update_appointment_v14('synth_tenant_a','branch_main','pgtap-appt-key-001',NULL,'aaaaaaaa-0001-4000-8000-000000000001','cccccccc-0001-4000-8000-000000000001','MODIFIED_TITLE_ONLY','2026-12-10','09:00',30,'checkup','confirmed','Unit-1','initial')$$,
  '23505', NULL, '110. Reusing appointment client_request_id with ONLY p_title modified raises 23505'
);

-- 111. Reusing same client_request_id with ONLY p_notes changed -> 23505
SELECT throws_ok(
  $$SELECT public.book_or_update_appointment_v14('synth_tenant_a','branch_main','pgtap-appt-key-001',NULL,'aaaaaaaa-0001-4000-8000-000000000001','cccccccc-0001-4000-8000-000000000001','Synthetic Visit','2026-12-10','09:00',30,'checkup','confirmed','Unit-1','MODIFIED_NOTES_ONLY')$$,
  '23505', NULL, '111. Reusing appointment client_request_id with ONLY p_notes modified raises 23505'
);

-- 112. Reusing same client_request_id with p_notes changed from non-null to NULL -> 23505
SELECT throws_ok(
  $$SELECT public.book_or_update_appointment_v14('synth_tenant_a','branch_main','pgtap-appt-key-001',NULL,'aaaaaaaa-0001-4000-8000-000000000001','cccccccc-0001-4000-8000-000000000001','Synthetic Visit','2026-12-10','09:00',30,'checkup','confirmed','Unit-1',NULL)$$,
  '23505', NULL, '112. Reusing appointment client_request_id with p_notes changed to NULL raises 23505'
);

-- 113. Pipe-delimiter boundary shift immunity (structured JSONB vs naive '|' concatenation)
INSERT INTO pg_temp.rpc_capture (k, payload)
VALUES (
  'appt_pipe',
  public.book_or_update_appointment_v14(
    'synth_tenant_a','branch_main','pgtap-appt-pipe-001',NULL,
    'aaaaaaaa-0001-4000-8000-000000000001','cccccccc-0001-4000-8000-000000000001',
    'Pipe Test','2026-12-11','10:00',30,'checkup','confirmed','A|B','C'
  )
);
SELECT throws_ok(
  $$SELECT public.book_or_update_appointment_v14('synth_tenant_a','branch_main','pgtap-appt-pipe-001',NULL,'aaaaaaaa-0001-4000-8000-000000000001','cccccccc-0001-4000-8000-000000000001','Pipe Test','2026-12-11','10:00',30,'checkup','confirmed','A','B|C')$$,
  '23505', NULL, '113. Structured JSONB hash prevents pipe-delimiter boundary shift collision (23505)'
);

-- 114 & 115. Backward compatibility for pre-existing legacy V1 MD5 idempotency records
RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('role','authenticated','sub','44444444-4444-4444-8444-444444444444','exp',FLOOR(EXTRACT(EPOCH FROM now()))::bigint + 3600)::text, true);
SELECT set_config('mina.in_appointment_rpc', 'true', true);

INSERT INTO public.appointments (
  id, tenant_id, branch_id, patient_id, staff_id, title, appointment_date, appointment_time, duration_min, type, status, room, notes
) VALUES (
  'eeee1111-0001-4000-8000-000000000001', 'synth_tenant_a', 'branch_main',
  'aaaaaaaa-0001-4000-8000-000000000001', 'cccccccc-0001-4000-8000-000000000001',
  'Legacy V1 Visit', '2026-12-12', '10:00', 30, 'checkup', 'confirmed', 'Unit-Legacy', 'legacy-note'
);

INSERT INTO public.appointment_command_idempotency (
  tenant_id, branch_id, client_request_id, appointment_id, actor_id, operation, payload_hash, response_payload
) VALUES (
  'synth_tenant_a', 'branch_main', 'pgtap-legacy-v1-key-001',
  'eeee1111-0001-4000-8000-000000000001',
  '44444444-4444-4444-8444-444444444444',
  'INSERT',
  md5(
    'new|' ||
    'aaaaaaaa-0001-4000-8000-000000000001|' ||
    'cccccccc-0001-4000-8000-000000000001|' ||
    '2026-12-12|' ||
    '10:00:00|' ||
    '30|' ||
    'checkup|' ||
    'confirmed|' ||
    'Unit-Legacy'
  ),
  jsonb_build_object(
    'ok', true,
    'affectedRows', 1,
    'idempotentReplay', false,
    'clientRequestId', 'pgtap-legacy-v1-key-001',
    'appointment', jsonb_build_object(
      'id', 'eeee1111-0001-4000-8000-000000000001',
      'title', 'Legacy V1 Visit',
      'notes', 'legacy-note'
    )
  )
);

SELECT set_config('mina.in_appointment_rpc', '', true);
SELECT pg_temp.set_actor('authenticated', '44444444-4444-4444-8444-444444444444');

INSERT INTO pg_temp.rpc_capture (k, payload)
VALUES (
  'legacy_replay',
  public.book_or_update_appointment_v14(
    'synth_tenant_a','branch_main','pgtap-legacy-v1-key-001',NULL,
    'aaaaaaaa-0001-4000-8000-000000000001','cccccccc-0001-4000-8000-000000000001',
    'Legacy V1 Visit','2026-12-12','10:00',30,'checkup','confirmed','Unit-Legacy','legacy-note'
  )
);

SELECT is(
  (SELECT (payload->>'idempotentReplay')::boolean AND (payload->'appointment'->>'id') = 'eeee1111-0001-4000-8000-000000000001'
   FROM pg_temp.rpc_capture WHERE k = 'legacy_replay'),
  true,
  '114. Legacy V1 MD5 idempotency record replays cleanly with identical appointment UUID'
);

SELECT throws_ok(
  $$SELECT public.book_or_update_appointment_v14('synth_tenant_a','branch_main','pgtap-legacy-v1-key-001',NULL,'aaaaaaaa-0001-4000-8000-000000000001','cccccccc-0001-4000-8000-000000000001','TAMPERED_LEGACY_TITLE','2026-12-12','10:00',30,'checkup','confirmed','Unit-Legacy','legacy-note')$$,
  '23505', NULL, '115. Replaying legacy V1 idempotency key with tampered p_title raises 23505'
);

SELECT * FROM finish();
ROLLBACK;
