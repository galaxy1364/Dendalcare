/**
 * MinaDental GE-0036E — Authoritative Atomic Installment Payment Command (UI-021 / REG-034)
 *
 * Payment posting and installment schedule advancement execute as ONE atomic server RPC
 * (`post_installment_payment_atomic`). Client code MUST NEVER separately update the
 * `installments` table after a queued, failed, or ambiguous payment.
 */
import { rawSupabase, SUPABASE_PROJECT_REF } from '@/lib/supabaseCore';
import { hasZeroAffectedRows } from '@/lib/supabaseGuardian';
import { todayGregorian } from '@/lib/jalali';
import { CURRENCY_CONTRACT, parseExactTomanAmount } from './monetaryPrecision';
import type {
  FinanceCommandResult,
  PostInstallmentPaymentInput,
  PostInstallmentSuccessData,
  QueuedFinanceCommandDraft,
} from './financialCommandTypes';
import {
  getQueuedFinanceDrafts,
  hashPayloadDeterministic,
  inFlightCommandLocks,
  isFinanceNetworkError,
  readIdempotencyRecord,
  resolveFinanceActor,
  saveQueuedFinanceDrafts,
  writeIdempotencyRecord,
} from './financialCommandStore';

function queueInstallmentPaymentDraft(params: {
  tenantId: string;
  branchId: string;
  actorId: string;
  idempotencyKey: string;
  patientId: string;
  installmentId: string;
  amountToman: number;
  expectedPaidMonths: number;
  businessDate: string;
  description?: string;
  providerStaffId?: string | null;
}) {
  const drafts = getQueuedFinanceDrafts();
  const existingIdx = drafts.findIndex(
    (d) =>
      d.tenantId === params.tenantId &&
      d.branchId === params.branchId &&
      d.commandName === 'post_installment_payment_atomic' &&
      d.idempotencyKey === params.idempotencyKey
  );
  const nextEntry: QueuedFinanceCommandDraft = {
    id: existingIdx >= 0 ? drafts[existingIdx].id : `fin_inst_draft_${Date.now()}`,
    projectRef: SUPABASE_PROJECT_REF,
    tenantId: params.tenantId,
    branchId: params.branchId,
    actorId: params.actorId,
    commandName: 'post_installment_payment_atomic',
    idempotencyKey: params.idempotencyKey,
    payload: {
      patientId: params.patientId,
      installmentId: params.installmentId,
      amountToman: params.amountToman,
      expectedPaidMonths: params.expectedPaidMonths,
      businessDate: params.businessDate,
      description: params.description || null,
      providerStaffId: params.providerStaffId || null,
    },
    createdAt: existingIdx >= 0 ? drafts[existingIdx].createdAt : new Date().toISOString(),
  };
  if (existingIdx >= 0) drafts[existingIdx] = nextEntry;
  else drafts.push(nextEntry);
  saveQueuedFinanceDrafts(drafts);
}

/**
 * Single authoritative atomic server command for installment payment + schedule advancement.
 * Never mutates `installments` separately on the client; offline requests are queued unconfirmed
 * without advancing local installment state.
 */
export async function postInstallmentPaymentCommand(
  input: PostInstallmentPaymentInput,
  client: typeof rawSupabase = rawSupabase
): Promise<FinanceCommandResult<PostInstallmentSuccessData>> {
  const actor = resolveFinanceActor(input.actorContext);
  if (actor.role !== 'manager' && actor.role !== 'secretary') {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'RBAC_PAYMENT_FORBIDDEN',
      messageFa: 'فقط مدیر کلینیک یا منشی مجاز به ثبت دریافت قسط است.',
    };
  }

  if (!input.patientId?.trim() || !input.installmentId?.trim()) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'INSTALLMENT_SCOPE_REQUIRED',
      messageFa: 'شناسه بیمار و قسط برای ثبت تراکنش یکپارچه الزامی است.',
    };
  }

  const parsedAmount = parseExactTomanAmount(input.amountInput, { allowZero: false });
  if (!parsedAmount.ok) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: parsedAmount.errorCode,
      messageFa: parsedAmount.messageFa,
    };
  }

  const expectedPaidMonths = Math.max(0, Math.trunc(Number(input.expectedPaidMonths ?? 0)));
  const businessDate = input.businessDate || todayGregorian();

  if (input.closedBusinessDates?.includes(businessDate)) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'PERIOD_CLOSED',
      messageFa: 'روز مالی انتخاب‌شده بسته شده است؛ ثبت قسط بدون بازگشایی مجاز نیست.',
    };
  }

  const idempotencyKey =
    input.idempotencyKey?.trim() ||
    `inst_${actor.tenantId}_${actor.branchId}_${input.installmentId}_m_${expectedPaidMonths + 1}`;

  const scopedKey = `${actor.tenantId}:${actor.branchId}:post_installment_payment_atomic:${idempotencyKey}`;
  const payloadHash = hashPayloadDeterministic({
    patientId: input.patientId,
    installmentId: input.installmentId,
    amount: parsedAmount.amount,
    expectedPaidMonths,
    businessDate,
  });

  // Prevent simultaneous concurrent payment of the same installment cycle
  const installmentInFlightLock = `${actor.tenantId}:${actor.branchId}:installment_lock:${input.installmentId}`;
  if (inFlightCommandLocks.has(scopedKey) || inFlightCommandLocks.has(installmentInFlightLock)) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'CONCURRENT_IN_FLIGHT_DUPLICATE',
      messageFa: 'درخواست پرداخت برای این قسط در حال پردازش است؛ از ثبت هم‌زمان و تکراری جلوگیری شد.',
    };
  }

  const existing = readIdempotencyRecord(scopedKey);
  if (existing) {
    if (existing.actorId !== actor.actorId) {
      return {
        resolution: 'rejected',
        ok: false,
        errorCode: 'IDEMPOTENCY_ACTOR_MISMATCH',
        messageFa: 'کلید یکتای پرداخت قسط متعلق به کاربر دیگری است.',
      };
    }
    if (existing.payloadHash !== payloadHash) {
      return {
        resolution: 'rejected',
        ok: false,
        errorCode: 'IDEMPOTENCY_PAYLOAD_CONFLICT',
        messageFa: 'کلید یکتای قسط با مبلغ یا جزئیات متفاوت تکرار شده است.',
      };
    }
    return { ...existing.response, idempotentReplay: true };
  }

  inFlightCommandLocks.add(scopedKey);
  inFlightCommandLocks.add(installmentInFlightLock);

  try {
    const rpcRes = await (client as any).rpc('post_installment_payment_atomic', {
      p_tenant_id: actor.tenantId,
      p_branch_id: actor.branchId,
      p_patient_id: input.patientId,
      p_installment_id: input.installmentId,
      p_amount_toman: parsedAmount.amount,
      p_business_date: businessDate,
      p_idempotency_key: idempotencyKey,
      p_expected_paid_months: expectedPaidMonths,
      p_description: input.description || `دریافت قسط شماره ${expectedPaidMonths + 1}`,
      p_provider_staff_id: input.providerStaffId || null,
    });

    if (rpcRes?.error) {
      if (isFinanceNetworkError(rpcRes.error)) {
        queueInstallmentPaymentDraft({
          tenantId: actor.tenantId,
          branchId: actor.branchId,
          actorId: actor.actorId,
          idempotencyKey,
          patientId: input.patientId,
          installmentId: input.installmentId,
          amountToman: parsedAmount.amount,
          expectedPaidMonths,
          businessDate,
          description: input.description,
          providerStaffId: input.providerStaffId,
        });
        return {
          resolution: 'queued',
          ok: false,
          errorCode: 'OFFLINE_QUEUED_UNCONFIRMED',
          messageFa:
            'اتصال اینترنت برقرار نیست؛ درخواست پرداخت قسط در صف آفلاین ذخیره شد و وضعیت قسط تا تایید سرور تغییر نمی‌کند.',
        };
      }

      const msg = String(rpcRes.error.message || '');
      return {
        resolution: 'rejected',
        ok: false,
        errorCode: msg.includes('MINA_FIN_') ? msg.split(':')[0] : 'SERVER_RPC_REJECTED',
        messageFa: msg || 'ثبت یکپارچه پرداخت قسط توسط سرور رد شد و وضعیت قسط بدون تغییر ماند.',
      };
    }

    if (hasZeroAffectedRows(rpcRes) || !rpcRes?.data?.ok) {
      return {
        resolution: 'unknown',
        ok: false,
        errorCode: 'UNVERIFIED_SERVER_RESPONSE',
        messageFa: 'پاسخ قطعی سرور برای پرداخت قسط دریافت نشد؛ وضعیت قسط تغییر داده نشد.',
      };
    }

    const d = rpcRes.data;
    const success: FinanceCommandResult<PostInstallmentSuccessData> = {
      resolution: 'confirmed',
      ok: true,
      idempotentReplay: Boolean(d.idempotentReplay),
      messageFa: 'پرداخت قسط و بروزرسانی جدول اقساط به‌صورت یکپارچه در سرور ثبت شد.',
      data: {
        paymentId: d.paymentId,
        transactionId: d.transactionId,
        journalEntryId: d.journalEntryId,
        installmentId: String(d.installmentId || input.installmentId),
        amountToman: Number(d.amountToman ?? parsedAmount.amount),
        allocatedAmountToman: Number(d.allocatedAmountToman ?? 0),
        unappliedCreditToman: Number(d.unappliedCreditToman ?? parsedAmount.amount),
        newPaidAmount: Number(d.newPaidAmount ?? 0),
        newPaidMonths: Number(d.newPaidMonths ?? expectedPaidMonths + 1),
        nextDueDate: d.nextDueDate ? String(d.nextDueDate) : null,
        installmentStatus: d.installmentStatus === 'completed' ? 'completed' : 'active',
        currency: CURRENCY_CONTRACT,
      },
    };

    writeIdempotencyRecord(scopedKey, {
      key: idempotencyKey,
      commandName: 'post_installment_payment_atomic',
      actorId: actor.actorId,
      payloadHash,
      tenantId: actor.tenantId,
      branchId: actor.branchId,
      response: success,
      recordedAt: new Date().toISOString(),
    });

    return success;
  } catch (err) {
    if (isFinanceNetworkError(err)) {
      queueInstallmentPaymentDraft({
        tenantId: actor.tenantId,
        branchId: actor.branchId,
        actorId: actor.actorId,
        idempotencyKey,
        patientId: input.patientId,
        installmentId: input.installmentId,
        amountToman: parsedAmount.amount,
        expectedPaidMonths,
        businessDate,
        description: input.description,
        providerStaffId: input.providerStaffId,
      });
      return {
        resolution: 'queued',
        ok: false,
        errorCode: 'OFFLINE_QUEUED_UNCONFIRMED',
        messageFa:
          'دستگاه آفلاین است؛ پرداخت قسط در صف ذخیره شد و تا تایید سرور وضعیت قسط تغییر نمی‌کند.',
      };
    }

    return {
      resolution: 'unknown',
      ok: false,
      errorCode: 'NETWORK_AMBIGUOUS',
      messageFa: 'پاسخ سرور نامشخص بود؛ پیش از تلاش مجدد وضعیت اقساط را بررسی کنید.',
    };
  } finally {
    inFlightCommandLocks.delete(scopedKey);
    inFlightCommandLocks.delete(installmentInFlightLock);
  }
}
