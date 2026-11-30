-- ============================================================================
-- MinaDental GE-0036E — Authoritative Atomic Installment Payment & Inventory
-- Stock Adjustment RPCs (UI-021 / REG-034 & UI-022 / REG-035)
--
-- 1. public.post_installment_payment_atomic:
--    Executes payment posting, balanced double-entry journal, treasury row,
--    audit log, idempotency record, AND installment schedule progression in
--    ONE atomic PostgreSQL transaction with row-level FOR UPDATE locking.
--    Eliminates client-side split writes and offline/failed state drift.
--
-- 2. public.inventory_stock_movements + public.adjust_inventory_stock_atomic:
--    Replaces client-side read-modify-write stock edits with an atomic,
--    idempotent, row-locked server command that enforces non-negative stock
--    (MINA_INV_INSUFFICIENT_STOCK) and preserves immutable movement history.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Authoritative Atomic Installment Payment RPC (UI-021 / REG-034)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.post_installment_payment_atomic(
  p_tenant_id text,
  p_branch_id text,
  p_patient_id uuid,
  p_installment_id uuid,
  p_amount_toman bigint,
  p_business_date date,
  p_idempotency_key text,
  p_expected_paid_months integer DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_provider_staff_id uuid DEFAULT NULL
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
  v_inst public.installments%ROWTYPE;
  v_remaining_toman bigint;
  v_new_paid_amount numeric(18, 2);
  v_new_paid_months integer;
  v_is_complete boolean;
  v_next_due date;
  v_payment_id uuid;
  v_tx_id uuid;
  v_journal_id uuid;
  v_alloc_total bigint := 0;
  v_unapplied bigint := 0;
  v_charge public.service_charges%ROWTYPE;
  v_open_balance bigint;
  v_memo text;
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'MINA_FIN_UNAUTHENTICATED: Active session required' USING ERRCODE = '42501';
  END IF;

  v_role := public.app_resolve_verified_role(p_tenant_id, p_branch_id);
  IF v_role IS NULL OR v_role NOT IN ('manager', 'secretary') THEN
    RAISE EXCEPTION 'MINA_FIN_FORBIDDEN: Role % is not permitted to post installment payments', COALESCE(v_role, 'none')
      USING ERRCODE = '42501';
  END IF;

  IF p_amount_toman IS NULL OR p_amount_toman <= 0 THEN
    RAISE EXCEPTION 'MINA_FIN_INVALID_AMOUNT: Installment payment must be positive integer toman' USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'MINA_FIN_IDEMPOTENCY_REQUIRED: Unique request key is required' USING ERRCODE = '22023';
  END IF;

  -- Check closed business period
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
          'patient_id', p_patient_id,
          'installment_id', p_installment_id,
          'amount', p_amount_toman,
          'business_date', p_business_date,
          'expected_paid_months', p_expected_paid_months
        )::text,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );

  -- Serialize concurrent callers sharing the same idempotency_key within scope
  PERFORM pg_advisory_xact_lock(
    hashtext('mina_fin_idemp:' || p_tenant_id || ':' || p_branch_id || ':post_installment_payment_atomic:' || btrim(p_idempotency_key))
  );

  SELECT * INTO v_existing
  FROM public.finance_command_idempotency
  WHERE tenant_id = p_tenant_id
    AND branch_id = p_branch_id
    AND command_name = 'post_installment_payment_atomic'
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

  -- Lock installment row within tenant/branch/patient scope
  SELECT * INTO v_inst
  FROM public.installments
  WHERE id = p_installment_id
    AND tenant_id = p_tenant_id
    AND branch_id = p_branch_id
    AND patient_id = p_patient_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MINA_FIN_INSTALLMENT_NOT_FOUND: Installment % not found in patient/branch scope', p_installment_id
      USING ERRCODE = '22023';
  END IF;

  IF v_inst.status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION 'MINA_FIN_INSTALLMENT_CLOSED: Installment % is already %', p_installment_id, v_inst.status
      USING ERRCODE = '22023';
  END IF;

  IF p_expected_paid_months IS NOT NULL AND v_inst.paid_months <> p_expected_paid_months THEN
    RAISE EXCEPTION 'MINA_FIN_INSTALLMENT_CONCURRENCY_CONFLICT: Installment already advanced (expected %, actual %)',
      p_expected_paid_months, v_inst.paid_months
      USING ERRCODE = '40001';
  END IF;

  v_remaining_toman := GREATEST(0, ROUND(COALESCE(v_inst.total_amount, 0) - COALESCE(v_inst.paid_amount, 0))::bigint);
  IF v_remaining_toman <= 0 THEN
    RAISE EXCEPTION 'MINA_FIN_INSTALLMENT_ALREADY_SETTLED: Installment % has zero remaining balance', p_installment_id
      USING ERRCODE = '22023';
  END IF;

  IF p_amount_toman > v_remaining_toman THEN
    RAISE EXCEPTION 'MINA_FIN_INSTALLMENT_OVERPAY: Payment (%) exceeds remaining installment balance (%)',
      p_amount_toman, v_remaining_toman
      USING ERRCODE = '22023';
  END IF;

  v_new_paid_months := v_inst.paid_months + 1;
  v_new_paid_amount := COALESCE(v_inst.paid_amount, 0) + p_amount_toman;
  v_is_complete := (v_new_paid_amount >= COALESCE(v_inst.total_amount, 0))
    OR (v_new_paid_months >= COALESCE(v_inst.total_months, 1));
  v_next_due := CASE
    WHEN v_is_complete THEN NULL
    ELSE COALESCE(v_inst.next_due_date, p_business_date) + INTERVAL '30 days'
  END;

  v_memo := COALESCE(
    NULLIF(btrim(p_description), ''),
    format('دریافت قسط شماره %s [installment:%s]', v_new_paid_months, p_installment_id)
  );

  -- 1. Insert authoritative payment row
  INSERT INTO public.payments (
    tenant_id, branch_id, patient_id, treatment_id, amount, payment_method, payment_date,
    description, status, currency_unit, idempotency_key, provider_staff_id, created_by
  ) VALUES (
    p_tenant_id, p_branch_id, p_patient_id, v_inst.treatment_id, p_amount_toman, 'installment', p_business_date,
    v_memo, 'completed', 'IRR_TOMAN', p_idempotency_key, p_provider_staff_id, v_actor
  )
  RETURNING id INTO v_payment_id;

  -- 2. Allocate against linked treatment service_charge if present
  IF v_inst.treatment_id IS NOT NULL THEN
    SELECT * INTO v_charge
    FROM public.service_charges
    WHERE treatment_id = v_inst.treatment_id
      AND tenant_id = p_tenant_id
      AND branch_id = p_branch_id
      AND patient_id = p_patient_id
      AND charge_status = 'posted'
    FOR UPDATE;

    IF FOUND THEN
      v_open_balance := GREATEST(0, v_charge.net_amount - v_charge.allocated_paid_amount);
      v_alloc_total := LEAST(p_amount_toman, v_open_balance);
      IF v_alloc_total > 0 THEN
        INSERT INTO public.payment_allocations (
          tenant_id, branch_id, patient_id, payment_id, charge_id, provider_staff_id,
          amount, allocation_kind, stable_key, created_by
        ) VALUES (
          p_tenant_id, p_branch_id, p_patient_id, v_payment_id, v_charge.id,
          COALESCE(v_charge.provider_staff_id, p_provider_staff_id),
          v_alloc_total, 'payment', p_idempotency_key || ':' || v_charge.id::text, v_actor
        );

        UPDATE public.service_charges
        SET allocated_paid_amount = allocated_paid_amount + v_alloc_total,
            version = version + 1,
            updated_at = now()
        WHERE id = v_charge.id;

        UPDATE public.treatments
        SET paid_amount = LEAST(GREATEST(0, total_cost - COALESCE(discount, 0)), COALESCE(paid_amount, 0) + v_alloc_total),
            updated_at = now()
        WHERE id = v_inst.treatment_id;
      END IF;
    END IF;
  END IF;

  v_unapplied := p_amount_toman - v_alloc_total;
  UPDATE public.payments SET unapplied_amount = v_unapplied WHERE id = v_payment_id;

  -- 3. Balanced double-entry journal
  INSERT INTO public.journal_entries (
    tenant_id, branch_id, origin_module, origin_record_id, business_date, currency_unit, status, memo, created_by
  ) VALUES (
    p_tenant_id, p_branch_id, 'payment', v_payment_id, p_business_date, 'IRR_TOMAN', 'posted', v_memo, v_actor
  )
  RETURNING id INTO v_journal_id;

  INSERT INTO public.journal_lines (journal_entry_id, tenant_id, branch_id, account_code, debit_toman, credit_toman, patient_id, provider_staff_id)
  VALUES (v_journal_id, p_tenant_id, p_branch_id, '1010', p_amount_toman, 0, p_patient_id, p_provider_staff_id);

  IF v_alloc_total > 0 THEN
    INSERT INTO public.journal_lines (journal_entry_id, tenant_id, branch_id, account_code, debit_toman, credit_toman, patient_id, provider_staff_id)
    VALUES (v_journal_id, p_tenant_id, p_branch_id, '1200', 0, v_alloc_total, p_patient_id, p_provider_staff_id);
  END IF;

  IF v_unapplied > 0 THEN
    INSERT INTO public.journal_lines (journal_entry_id, tenant_id, branch_id, account_code, debit_toman, credit_toman, patient_id, provider_staff_id)
    VALUES (v_journal_id, p_tenant_id, p_branch_id, '2100', 0, v_unapplied, p_patient_id, NULL);
  END IF;

  -- 4. Linked treasury row
  INSERT INTO public.finance_transactions (
    tenant_id, branch_id, payment_id, patient_id, type, category, amount,
    transaction_date, description, payment_method, reference, posting_status, journal_entry_id, created_by
  ) VALUES (
    p_tenant_id, p_branch_id, v_payment_id, p_patient_id, 'income', 'patient_payment', p_amount_toman,
    p_business_date, v_memo, 'installment',
    'INST:' || p_installment_id::text || ':' || v_payment_id::text, 'posted', v_journal_id, v_actor
  )
  RETURNING id INTO v_tx_id;

  -- 5. Atomically advance installment schedule in the SAME transaction
  UPDATE public.installments
  SET paid_amount = v_new_paid_amount,
      paid_months = v_new_paid_months,
      next_due_date = v_next_due,
      status = CASE WHEN v_is_complete THEN 'completed' ELSE 'active' END,
      updated_by = v_actor,
      updated_at = now()
  WHERE id = v_inst.id;

  -- 6. Immutable financial audit event
  INSERT INTO public.financial_audit_events (
    tenant_id, branch_id, actor_user_id, actor_role, operation, entity_type, entity_id,
    new_reference, correlation_id, details
  ) VALUES (
    p_tenant_id, p_branch_id, v_actor, v_role, 'post_installment_payment_atomic', 'installments', v_inst.id,
    'PAY:' || v_payment_id::text, p_idempotency_key,
    jsonb_build_object(
      'paymentId', v_payment_id,
      'transactionId', v_tx_id,
      'journalId', v_journal_id,
      'amount', p_amount_toman,
      'newPaidAmount', v_new_paid_amount,
      'newPaidMonths', v_new_paid_months,
      'nextDueDate', v_next_due,
      'installmentStatus', CASE WHEN v_is_complete THEN 'completed' ELSE 'active' END
    )
  );

  v_result := jsonb_build_object(
    'ok', true,
    'affectedRows', 1,
    'idempotentReplay', false,
    'paymentId', v_payment_id,
    'transactionId', v_tx_id,
    'journalEntryId', v_journal_id,
    'installmentId', v_inst.id,
    'amountToman', p_amount_toman,
    'allocatedAmountToman', v_alloc_total,
    'unappliedCreditToman', v_unapplied,
    'newPaidAmount', v_new_paid_amount,
    'newPaidMonths', v_new_paid_months,
    'nextDueDate', v_next_due,
    'installmentStatus', CASE WHEN v_is_complete THEN 'completed' ELSE 'active' END,
    'currency', 'IRR_TOMAN'
  );

  PERFORM private.record_finance_command_idempotency_v16(
    p_tenant_id, p_branch_id, v_actor, 'post_installment_payment_atomic', p_idempotency_key, v_payload_hash, v_result
  );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.post_installment_payment_atomic(text, text, uuid, uuid, bigint, date, text, integer, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_installment_payment_atomic(text, text, uuid, uuid, bigint, date, text, integer, text, uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Immutable Inventory Stock Movement Audit Table & Atomic Adjustment RPC
--    (UI-022 / REG-035)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory_stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  branch_id text NOT NULL,
  inventory_id uuid NOT NULL REFERENCES public.inventory(id) ON DELETE RESTRICT,
  delta numeric(14, 2) NOT NULL CHECK (delta <> 0),
  previous_quantity numeric(14, 2) NOT NULL CHECK (previous_quantity >= 0),
  new_quantity numeric(14, 2) NOT NULL CHECK (new_quantity >= 0),
  reason text NOT NULL DEFAULT 'quick_adjustment',
  idempotency_key text NOT NULL,
  actor_user_id uuid NOT NULL,
  actor_role text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, branch_id, idempotency_key),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES public.branches(tenant_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_inv_movements_tenant_branch_item
  ON public.inventory_stock_movements (tenant_id, branch_id, inventory_id, created_at DESC);

ALTER TABLE public.inventory_stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_stock_movements FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.inventory_stock_movements FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.inventory_stock_movements TO authenticated;

DROP POLICY IF EXISTS inv_movements_select_verified ON public.inventory_stock_movements;
CREATE POLICY inv_movements_select_verified
  ON public.inventory_stock_movements
  FOR SELECT
  TO authenticated
  USING (
    public.app_resolve_verified_role(tenant_id, branch_id) IN ('manager', 'secretary', 'doctor', 'assistant')
  );

CREATE OR REPLACE FUNCTION public.adjust_inventory_stock_atomic(
  p_tenant_id text,
  p_branch_id text,
  p_item_id uuid,
  p_delta numeric,
  p_idempotency_key text,
  p_reason text DEFAULT 'quick_adjustment'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_role text;
  v_existing public.inventory_stock_movements%ROWTYPE;
  v_item public.inventory%ROWTYPE;
  v_new_qty numeric(14, 2);
  v_movement_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'MINA_INV_UNAUTHENTICATED: Active session required' USING ERRCODE = '42501';
  END IF;

  v_role := public.app_resolve_verified_role(p_tenant_id, p_branch_id);
  IF v_role IS NULL OR v_role NOT IN ('manager', 'secretary', 'dentist', 'doctor', 'assistant') THEN
    RAISE EXCEPTION 'MINA_INV_FORBIDDEN: Role % is not permitted to adjust inventory stock', COALESCE(v_role, 'none')
      USING ERRCODE = '42501';
  END IF;

  IF p_delta IS NULL OR p_delta = 0 OR p_delta <> trunc(p_delta) THEN
    RAISE EXCEPTION 'MINA_INV_INVALID_DELTA: Stock adjustment delta must be a non-zero integer' USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'MINA_INV_IDEMPOTENCY_REQUIRED: Unique request key is required' USING ERRCODE = '22023';
  END IF;

  -- Serialize concurrent requests with the same idempotency key in tenant/branch scope
  PERFORM pg_advisory_xact_lock(
    hashtext('mina_inv_idemp:' || p_tenant_id || ':' || p_branch_id || ':' || btrim(p_idempotency_key))
  );

  SELECT * INTO v_existing
  FROM public.inventory_stock_movements
  WHERE tenant_id = p_tenant_id
    AND branch_id = p_branch_id
    AND idempotency_key = btrim(p_idempotency_key)
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.actor_user_id <> v_actor THEN
      RAISE EXCEPTION 'MINA_INV_IDEMPOTENCY_ACTOR_MISMATCH: Idempotency key belongs to another actor'
        USING ERRCODE = '42501';
    END IF;
    IF v_existing.inventory_id <> p_item_id OR v_existing.delta <> p_delta THEN
      RAISE EXCEPTION 'MINA_INV_IDEMPOTENCY_CONFLICT: Idempotency key reused for different item or delta'
        USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object(
      'ok', true,
      'affectedRows', 1,
      'idempotentReplay', true,
      'movementId', v_existing.id,
      'itemId', v_existing.inventory_id,
      'previousQuantity', v_existing.previous_quantity,
      'newQuantity', v_existing.new_quantity,
      'delta', v_existing.delta
    );
  END IF;

  -- Lock inventory item row to serialize simultaneous adjustments (eliminates read-modify-write races)
  SELECT * INTO v_item
  FROM public.inventory
  WHERE id = p_item_id
    AND tenant_id = p_tenant_id
    AND branch_id = p_branch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MINA_INV_NOT_FOUND: Inventory item % not found in branch %', p_item_id, p_branch_id
      USING ERRCODE = '22023';
  END IF;

  v_new_qty := COALESCE(v_item.quantity, 0) + p_delta;
  IF v_new_qty < 0 THEN
    RAISE EXCEPTION 'MINA_INV_INSUFFICIENT_STOCK: Requested adjustment (%) exceeds available stock (%)',
      p_delta, COALESCE(v_item.quantity, 0)
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.inventory
  SET quantity = v_new_qty,
      updated_by = v_actor,
      updated_at = now()
  WHERE id = v_item.id;

  INSERT INTO public.inventory_stock_movements (
    tenant_id, branch_id, inventory_id, delta, previous_quantity, new_quantity,
    reason, idempotency_key, actor_user_id, actor_role
  ) VALUES (
    p_tenant_id, p_branch_id, v_item.id, p_delta, COALESCE(v_item.quantity, 0), v_new_qty,
    COALESCE(NULLIF(btrim(p_reason), ''), 'quick_adjustment'), btrim(p_idempotency_key), v_actor, v_role
  )
  RETURNING id INTO v_movement_id;

  RETURN jsonb_build_object(
    'ok', true,
    'affectedRows', 1,
    'idempotentReplay', false,
    'movementId', v_movement_id,
    'itemId', v_item.id,
    'previousQuantity', COALESCE(v_item.quantity, 0),
    'newQuantity', v_new_qty,
    'delta', p_delta
  );
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_inventory_stock_atomic(text, text, uuid, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_inventory_stock_atomic(text, text, uuid, numeric, text, text) TO authenticated;
