-- ============================================================================
-- MinaDental GE-0036F.02 — Authoritative Atomic Staff Salary Disbursement,
-- Salary Reversal & General Ledger Transaction RPCs (MOD-001 & MOD-002)
--
-- STATUS: PREPARED ISOLATED MIGRATION — DO NOT APPLY TO LIVE DB WITHOUT
--         INDEPENDENT DB LEDGER RECONCILIATION & OWNER AUTHORIZATION.
--
-- 1. public.post_staff_salary_payment_atomic:
--    Executes staff_salaries status update ('pending' -> 'paid'), balanced
--    double-entry journal (DR 5100 Salary Expense / CR 1010 or 1020 Cash/Bank),
--    finance_transactions ledger row, audit_logs, AND finance_command_idempotency
--    in ONE atomic PostgreSQL transaction with row-level FOR UPDATE locking.
--    Eliminates MOD-001 split writes and duplicate/queued ledger drift.
--
-- 2. public.reverse_staff_salary_payment_atomic:
--    Manager-only reversal preserving audit & accounting history via offsetting
--    journal entry (DR 1010/1020 / CR 5100) and restoring salary row to 'pending'
--    only when explicitly reversed with a non-empty reason.
--
-- 3. public.post_general_ledger_transaction_atomic:
--    Canonical atomic RPC for clinic income/expense entries (including Calendar
--    quick finance — MOD-002), enforcing closed-period locks, RBAC, idempotency,
--    exact integer IRR_TOMAN arithmetic, and balanced double-entry journal lines.
--
-- ROLLBACK / RECONCILIATION PLAN:
--   - Functions are additive (CREATE OR REPLACE) and do NOT drop or mutate
--     existing tables or rows.
--   - Rollback: DROP FUNCTION IF EXISTS public.post_staff_salary_payment_atomic(...),
--     public.reverse_staff_salary_payment_atomic(...),
--     public.post_general_ledger_transaction_atomic(...);
--   - Reconciliation: Verify SUM(debit_toman) = SUM(credit_toman) on every
--     journal_entries row where origin_module IN ('salary_payment', 'salary_reversal',
--     'general_transaction').
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Atomic Staff Salary Payment RPC (MOD-001)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.post_staff_salary_payment_atomic(
  p_tenant_id text,
  p_branch_id text,
  p_salary_id uuid,
  p_expected_amount_toman bigint,
  p_business_date date,
  p_payment_method text,
  p_idempotency_key text,
  p_description text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_role text;
  v_existing public.finance_command_idempotency%ROWTYPE;
  v_payload_hash text;
  v_closed_count integer;
  v_sal public.staff_salaries%ROWTYPE;
  v_computed_total bigint;
  v_cash_account text;
  v_journal_id uuid;
  v_tx_id uuid;
  v_memo text;
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'MINA_FIN_UNAUTHENTICATED: Active session required' USING ERRCODE = '42501';
  END IF;

  v_role := public.app_resolve_verified_role(p_tenant_id, p_branch_id);
  IF v_role IS NULL OR v_role <> 'manager' THEN
    RAISE EXCEPTION 'MINA_FIN_SALARY_FORBIDDEN: Only clinic manager may disburse staff salary (actual role: %)', COALESCE(v_role, 'none')
      USING ERRCODE = '42501';
  END IF;

  IF p_expected_amount_toman IS NULL OR p_expected_amount_toman <= 0 THEN
    RAISE EXCEPTION 'MINA_FIN_INVALID_AMOUNT: Salary disbursement must be a positive integer toman amount' USING ERRCODE = '22023';
  END IF;

  IF p_payment_method IS NULL OR p_payment_method NOT IN ('cash', 'card', 'transfer', 'check') THEN
    RAISE EXCEPTION 'MINA_FIN_INVALID_METHOD: Unsupported salary payment method %', COALESCE(p_payment_method, 'null')
      USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'MINA_FIN_IDEMPOTENCY_REQUIRED: Unique idempotency key is required' USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*) INTO v_closed_count
  FROM public.daily_close_sessions
  WHERE tenant_id = p_tenant_id
    AND branch_id = p_branch_id
    AND business_date = p_business_date
    AND status = 'closed';
  IF v_closed_count > 0 THEN
    RAISE EXCEPTION 'MINA_FIN_PERIOD_CLOSED: Business date % is closed; reopen with manager approval first', p_business_date
      USING ERRCODE = '42501';
  END IF;

  v_payload_hash := encode(
    extensions.digest(
      convert_to(
        jsonb_build_object(
          'salary_id', p_salary_id,
          'expected_amount_toman', p_expected_amount_toman,
          'business_date', p_business_date,
          'payment_method', p_payment_method
        )::text,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );

  PERFORM pg_advisory_xact_lock(
    hashtext('mina_fin_idemp:' || p_tenant_id || ':' || p_branch_id || ':post_staff_salary_payment_atomic:' || btrim(p_idempotency_key))
  );

  SELECT * INTO v_existing
  FROM public.finance_command_idempotency
  WHERE tenant_id = p_tenant_id
    AND branch_id = p_branch_id
    AND command_name = 'post_staff_salary_payment_atomic'
    AND idempotency_key = p_idempotency_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.actor_id <> v_actor THEN
      RAISE EXCEPTION 'MINA_FIN_IDEMPOTENCY_ACTOR_MISMATCH: Key owned by another actor' USING ERRCODE = '42501';
    END IF;
    IF v_existing.payload_sha256 <> v_payload_hash THEN
      RAISE EXCEPTION 'MINA_FIN_IDEMPOTENCY_CONFLICT: Idempotency key reused with modified salary payload' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_set(v_existing.response_payload, '{idempotentReplay}', 'true'::jsonb, true);
  END IF;

  SELECT * INTO v_sal
  FROM public.staff_salaries
  WHERE id = p_salary_id
    AND tenant_id = p_tenant_id
    AND branch_id = p_branch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MINA_FIN_SALARY_NOT_FOUND: Salary record % not found in branch scope', p_salary_id
      USING ERRCODE = '22023';
  END IF;

  IF v_sal.status = 'paid' THEN
    RAISE EXCEPTION 'MINA_FIN_SALARY_ALREADY_PAID: Salary record % is already paid', p_salary_id
      USING ERRCODE = '40001';
  END IF;

  v_computed_total := ROUND(
    COALESCE(v_sal.base_salary, 0)
    + COALESCE(v_sal.bonus, 0)
    - COALESCE(v_sal.deductions, 0)
    + COALESCE(v_sal.share_amount, 0)
  )::bigint;

  IF v_computed_total <= 0 THEN
    RAISE EXCEPTION 'MINA_FIN_SALARY_NON_POSITIVE: Computed salary net payable (%) must be positive', v_computed_total
      USING ERRCODE = '22023';
  END IF;

  IF v_computed_total <> p_expected_amount_toman THEN
    RAISE EXCEPTION 'MINA_FIN_SALARY_AMOUNT_DRIFT: Expected % toman does not match authoritative server total % toman',
      p_expected_amount_toman, v_computed_total
      USING ERRCODE = '40001';
  END IF;

  v_cash_account := CASE WHEN p_payment_method = 'cash' THEN '1010' ELSE '1020' END;
  v_memo := COALESCE(
    NULLIF(btrim(p_description), ''),
    format('پرداخت حقوق %s/%s [salary:%s]', v_sal.pay_year, v_sal.pay_month, p_salary_id)
  );

  -- 1. Balanced double-entry journal (DR 5100 Payroll Expense / CR Cash or Bank)
  INSERT INTO public.journal_entries (
    tenant_id, branch_id, origin_module, origin_record_id, business_date, currency_unit, status, memo, created_by
  ) VALUES (
    p_tenant_id, p_branch_id, 'salary_payment', p_salary_id, p_business_date, 'IRR_TOMAN', 'posted', v_memo, v_actor
  )
  RETURNING id INTO v_journal_id;

  INSERT INTO public.journal_lines (journal_entry_id, tenant_id, branch_id, account_code, debit_toman, credit_toman, provider_staff_id)
  VALUES
    (v_journal_id, p_tenant_id, p_branch_id, '5100', v_computed_total, 0, v_sal.staff_id),
    (v_journal_id, p_tenant_id, p_branch_id, v_cash_account, 0, v_computed_total, v_sal.staff_id);

  -- 2. Authoritative finance_transactions row linked to journal
  INSERT INTO public.finance_transactions (
    tenant_id, branch_id, type, category, amount, transaction_date, description, payment_method, currency_unit, journal_entry_id, created_by
  ) VALUES (
    p_tenant_id, p_branch_id, 'expense', 'salary', v_computed_total, p_business_date, v_memo, p_payment_method, 'IRR_TOMAN', v_journal_id, v_actor
  )
  RETURNING id INTO v_tx_id;

  -- 3. Atomically mark staff_salaries paid in the exact same transaction
  UPDATE public.staff_salaries
  SET status = 'paid',
      total_paid = v_computed_total,
      pay_date = p_business_date,
      updated_at = now()
  WHERE id = p_salary_id
    AND tenant_id = p_tenant_id
    AND branch_id = p_branch_id;

  -- 4. Redacted audit trail
  INSERT INTO public.audit_logs (tenant_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_tenant_id, p_branch_id, v_actor, 'salary_payment_atomic', 'staff_salaries', p_salary_id,
    jsonb_build_object(
      'amount_toman', v_computed_total,
      'transaction_id', v_tx_id,
      'journal_entry_id', v_journal_id,
      'payment_method', p_payment_method,
      'business_date', p_business_date
    )
  );

  v_result := jsonb_build_object(
    'ok', true,
    'idempotentReplay', false,
    'salaryId', p_salary_id,
    'transactionId', v_tx_id,
    'journalEntryId', v_journal_id,
    'amountToman', v_computed_total,
    'payDate', p_business_date,
    'status', 'paid',
    'currency', 'IRR_TOMAN'
  );

  INSERT INTO public.finance_command_idempotency (
    tenant_id, branch_id, command_name, idempotency_key, actor_id, payload_sha256, response_payload
  ) VALUES (
    p_tenant_id, p_branch_id, 'post_staff_salary_payment_atomic', p_idempotency_key, v_actor, v_payload_hash, v_result
  );

  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Manager-Only Salary Reversal RPC (Preserves Immutable Ledger History)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reverse_staff_salary_payment_atomic(
  p_tenant_id text,
  p_branch_id text,
  p_salary_id uuid,
  p_business_date date,
  p_reason text,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_role text;
  v_existing public.finance_command_idempotency%ROWTYPE;
  v_payload_hash text;
  v_sal public.staff_salaries%ROWTYPE;
  v_amount bigint;
  v_journal_id uuid;
  v_tx_id uuid;
  v_memo text;
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'MINA_FIN_UNAUTHENTICATED: Active session required' USING ERRCODE = '42501';
  END IF;

  v_role := public.app_resolve_verified_role(p_tenant_id, p_branch_id);
  IF v_role IS NULL OR v_role <> 'manager' THEN
    RAISE EXCEPTION 'MINA_FIN_SALARY_REVERSAL_FORBIDDEN: Manager role required' USING ERRCODE = '42501';
  END IF;

  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'MINA_FIN_REASON_REQUIRED: Reversal reason is mandatory' USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'MINA_FIN_IDEMPOTENCY_REQUIRED: Unique idempotency key is required' USING ERRCODE = '22023';
  END IF;

  v_payload_hash := encode(
    extensions.digest(
      convert_to(
        jsonb_build_object('salary_id', p_salary_id, 'business_date', p_business_date, 'reason', btrim(p_reason))::text,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );

  PERFORM pg_advisory_xact_lock(
    hashtext('mina_fin_idemp:' || p_tenant_id || ':' || p_branch_id || ':reverse_staff_salary_payment_atomic:' || btrim(p_idempotency_key))
  );

  SELECT * INTO v_existing
  FROM public.finance_command_idempotency
  WHERE tenant_id = p_tenant_id
    AND branch_id = p_branch_id
    AND command_name = 'reverse_staff_salary_payment_atomic'
    AND idempotency_key = p_idempotency_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.actor_id <> v_actor THEN
      RAISE EXCEPTION 'MINA_FIN_IDEMPOTENCY_ACTOR_MISMATCH: Key owned by another actor' USING ERRCODE = '42501';
    END IF;
    IF v_existing.payload_sha256 <> v_payload_hash THEN
      RAISE EXCEPTION 'MINA_FIN_IDEMPOTENCY_CONFLICT: Reversal key reused with different payload' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_set(v_existing.response_payload, '{idempotentReplay}', 'true'::jsonb, true);
  END IF;

  SELECT * INTO v_sal
  FROM public.staff_salaries
  WHERE id = p_salary_id
    AND tenant_id = p_tenant_id
    AND branch_id = p_branch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MINA_FIN_SALARY_NOT_FOUND: Salary record % not found', p_salary_id USING ERRCODE = '22023';
  END IF;

  IF v_sal.status <> 'paid' THEN
    RAISE EXCEPTION 'MINA_FIN_SALARY_NOT_PAID: Only paid salaries can be reversed' USING ERRCODE = '22023';
  END IF;

  v_amount := ROUND(COALESCE(v_sal.total_paid, 0))::bigint;
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'MINA_FIN_INVALID_AMOUNT: Paid salary amount must be positive' USING ERRCODE = '22023';
  END IF;

  v_memo := format('برگشت سند حقوق %s/%s: %s [salary:%s]', v_sal.pay_year, v_sal.pay_month, btrim(p_reason), p_salary_id);

  INSERT INTO public.journal_entries (
    tenant_id, branch_id, origin_module, origin_record_id, business_date, currency_unit, status, memo, created_by
  ) VALUES (
    p_tenant_id, p_branch_id, 'salary_reversal', p_salary_id, p_business_date, 'IRR_TOMAN', 'posted', v_memo, v_actor
  )
  RETURNING id INTO v_journal_id;

  INSERT INTO public.journal_lines (journal_entry_id, tenant_id, branch_id, account_code, debit_toman, credit_toman, provider_staff_id)
  VALUES
    (v_journal_id, p_tenant_id, p_branch_id, '1020', v_amount, 0, v_sal.staff_id),
    (v_journal_id, p_tenant_id, p_branch_id, '5100', 0, v_amount, v_sal.staff_id);

  INSERT INTO public.finance_transactions (
    tenant_id, branch_id, type, category, amount, transaction_date, description, payment_method, currency_unit, journal_entry_id, created_by
  ) VALUES (
    p_tenant_id, p_branch_id, 'income', 'salary_reversal', v_amount, p_business_date, v_memo, 'transfer', 'IRR_TOMAN', v_journal_id, v_actor
  )
  RETURNING id INTO v_tx_id;

  UPDATE public.staff_salaries
  SET status = 'pending',
      total_paid = 0,
      pay_date = NULL,
      updated_at = now()
  WHERE id = p_salary_id
    AND tenant_id = p_tenant_id
    AND branch_id = p_branch_id;

  INSERT INTO public.audit_logs (tenant_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_tenant_id, p_branch_id, v_actor, 'salary_payment_reversal', 'staff_salaries', p_salary_id,
    jsonb_build_object('reversed_amount_toman', v_amount, 'transaction_id', v_tx_id, 'journal_entry_id', v_journal_id, 'reason', btrim(p_reason))
  );

  v_result := jsonb_build_object(
    'ok', true,
    'idempotentReplay', false,
    'salaryId', p_salary_id,
    'reversalTransactionId', v_tx_id,
    'journalEntryId', v_journal_id,
    'reversedAmountToman', v_amount,
    'status', 'pending',
    'currency', 'IRR_TOMAN'
  );

  INSERT INTO public.finance_command_idempotency (
    tenant_id, branch_id, command_name, idempotency_key, actor_id, payload_sha256, response_payload
  ) VALUES (
    p_tenant_id, p_branch_id, 'reverse_staff_salary_payment_atomic', p_idempotency_key, v_actor, v_payload_hash, v_result
  );

  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Canonical Atomic General Ledger Transaction RPC (MOD-002)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.post_general_ledger_transaction_atomic(
  p_tenant_id text,
  p_branch_id text,
  p_tx_type text,
  p_category text,
  p_amount_toman bigint,
  p_business_date date,
  p_payment_method text,
  p_description text,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_role text;
  v_existing public.finance_command_idempotency%ROWTYPE;
  v_payload_hash text;
  v_closed_count integer;
  v_cash_account text;
  v_counter_account text;
  v_journal_id uuid;
  v_tx_id uuid;
  v_memo text;
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'MINA_FIN_UNAUTHENTICATED: Active session required' USING ERRCODE = '42501';
  END IF;

  v_role := public.app_resolve_verified_role(p_tenant_id, p_branch_id);
  IF v_role IS NULL OR v_role NOT IN ('manager', 'secretary') THEN
    RAISE EXCEPTION 'MINA_FIN_FORBIDDEN: Role % cannot post financial ledger transactions', COALESCE(v_role, 'none')
      USING ERRCODE = '42501';
  END IF;

  IF p_tx_type IS NULL OR p_tx_type NOT IN ('income', 'expense') THEN
    RAISE EXCEPTION 'MINA_FIN_INVALID_TYPE: Transaction type must be income or expense' USING ERRCODE = '22023';
  END IF;

  IF p_amount_toman IS NULL OR p_amount_toman <= 0 THEN
    RAISE EXCEPTION 'MINA_FIN_INVALID_AMOUNT: Amount must be a positive integer toman' USING ERRCODE = '22023';
  END IF;

  IF p_payment_method IS NULL OR p_payment_method NOT IN ('cash', 'card', 'transfer', 'insurance', 'check') THEN
    RAISE EXCEPTION 'MINA_FIN_INVALID_METHOD: Unsupported payment method %', COALESCE(p_payment_method, 'null')
      USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'MINA_FIN_IDEMPOTENCY_REQUIRED: Unique idempotency key is required' USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*) INTO v_closed_count
  FROM public.daily_close_sessions
  WHERE tenant_id = p_tenant_id
    AND branch_id = p_branch_id
    AND business_date = p_business_date
    AND status = 'closed';
  IF v_closed_count > 0 THEN
    RAISE EXCEPTION 'MINA_FIN_PERIOD_CLOSED: Business date % is closed; reopen with manager approval first', p_business_date
      USING ERRCODE = '42501';
  END IF;

  v_memo := COALESCE(NULLIF(btrim(p_description), ''), 'تراکنش مالی کلینیک');

  v_payload_hash := encode(
    extensions.digest(
      convert_to(
        jsonb_build_object(
          'tx_type', p_tx_type,
          'category', COALESCE(NULLIF(btrim(p_category), ''), 'other'),
          'amount_toman', p_amount_toman,
          'business_date', p_business_date,
          'payment_method', p_payment_method,
          'description', v_memo
        )::text,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );

  PERFORM pg_advisory_xact_lock(
    hashtext('mina_fin_idemp:' || p_tenant_id || ':' || p_branch_id || ':post_general_ledger_transaction_atomic:' || btrim(p_idempotency_key))
  );

  SELECT * INTO v_existing
  FROM public.finance_command_idempotency
  WHERE tenant_id = p_tenant_id
    AND branch_id = p_branch_id
    AND command_name = 'post_general_ledger_transaction_atomic'
    AND idempotency_key = p_idempotency_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.actor_id <> v_actor THEN
      RAISE EXCEPTION 'MINA_FIN_IDEMPOTENCY_ACTOR_MISMATCH: Key owned by another actor' USING ERRCODE = '42501';
    END IF;
    IF v_existing.payload_sha256 <> v_payload_hash THEN
      RAISE EXCEPTION 'MINA_FIN_IDEMPOTENCY_CONFLICT: Idempotency key reused with modified payload' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_set(v_existing.response_payload, '{idempotentReplay}', 'true'::jsonb, true);
  END IF;

  v_cash_account := CASE WHEN p_payment_method = 'cash' THEN '1010' ELSE '1020' END;
  v_counter_account := CASE WHEN p_tx_type = 'income' THEN '4010' ELSE '5010' END;

  INSERT INTO public.journal_entries (
    tenant_id, branch_id, origin_module, business_date, currency_unit, status, memo, created_by
  ) VALUES (
    p_tenant_id, p_branch_id, 'general_transaction', p_business_date, 'IRR_TOMAN', 'posted', v_memo, v_actor
  )
  RETURNING id INTO v_journal_id;

  IF p_tx_type = 'income' THEN
    INSERT INTO public.journal_lines (journal_entry_id, tenant_id, branch_id, account_code, debit_toman, credit_toman)
    VALUES
      (v_journal_id, p_tenant_id, p_branch_id, v_cash_account, p_amount_toman, 0),
      (v_journal_id, p_tenant_id, p_branch_id, v_counter_account, 0, p_amount_toman);
  ELSE
    INSERT INTO public.journal_lines (journal_entry_id, tenant_id, branch_id, account_code, debit_toman, credit_toman)
    VALUES
      (v_journal_id, p_tenant_id, p_branch_id, v_counter_account, p_amount_toman, 0),
      (v_journal_id, p_tenant_id, p_branch_id, v_cash_account, 0, p_amount_toman);
  END IF;

  INSERT INTO public.finance_transactions (
    tenant_id, branch_id, type, category, amount, transaction_date, description, payment_method, currency_unit, journal_entry_id, created_by
  ) VALUES (
    p_tenant_id, p_branch_id, p_tx_type, COALESCE(NULLIF(btrim(p_category), ''), 'other'), p_amount_toman,
    p_business_date, v_memo, p_payment_method, 'IRR_TOMAN', v_journal_id, v_actor
  )
  RETURNING id INTO v_tx_id;

  INSERT INTO public.audit_logs (tenant_id, branch_id, actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    p_tenant_id, p_branch_id, v_actor, 'general_ledger_transaction_atomic', 'finance_transactions', v_tx_id,
    jsonb_build_object('tx_type', p_tx_type, 'category', p_category, 'amount_toman', p_amount_toman, 'journal_entry_id', v_journal_id)
  );

  v_result := jsonb_build_object(
    'ok', true,
    'idempotentReplay', false,
    'transactionId', v_tx_id,
    'journalEntryId', v_journal_id,
    'txType', p_tx_type,
    'amountToman', p_amount_toman,
    'debitTotalToman', p_amount_toman,
    'creditTotalToman', p_amount_toman,
    'businessDate', p_business_date,
    'currency', 'IRR_TOMAN'
  );

  INSERT INTO public.finance_command_idempotency (
    tenant_id, branch_id, command_name, idempotency_key, actor_id, payload_sha256, response_payload
  ) VALUES (
    p_tenant_id, p_branch_id, 'post_general_ledger_transaction_atomic', p_idempotency_key, v_actor, v_payload_hash, v_result
  );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.post_staff_salary_payment_atomic(text, text, uuid, bigint, date, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.post_staff_salary_payment_atomic(text, text, uuid, bigint, date, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.reverse_staff_salary_payment_atomic(text, text, uuid, date, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reverse_staff_salary_payment_atomic(text, text, uuid, date, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.post_general_ledger_transaction_atomic(text, text, text, text, bigint, date, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.post_general_ledger_transaction_atomic(text, text, text, text, bigint, date, text, text, text) TO authenticated;
