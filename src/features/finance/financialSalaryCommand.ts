/**
 * MinaDental GE-0036F.02 — Authoritative Atomic Staff Salary & Reversal Command (MOD-001)
 *
 * Eliminates split `staff_salaries.update` + `finance_transactions.insert` client writes.
 * Enforces manager-only RBAC, exact integer IRR_TOMAN arithmetic, closed-period lock,
 * in-flight concurrency guard, idempotency replay, offline queue, and honest absent-RPC handling.
 */
import { rawSupabase, SUPABASE_PROJECT_REF } from '@/lib/supabaseCore';
import { hasZeroAffectedRows } from '@/lib/supabaseGuardian';
import { todayGregorian } from '@/lib/jalali';
import { CURRENCY_CONTRACT, parseExactTomanAmount } from './monetaryPrecision';
import type {
  FinanceActorContext,
  FinanceCommandResult,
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

export interface PostStaffSalaryPaymentInput {
  salaryId: string;
  staffId: string;
  payYear: number;
  payMonth: number;
  baseSalary: number | string;
  bonus: number | string;
  deductions: number | string;
  shareAmount: number | string;
  currentStatus?: string | null;
  paymentMethod?: 'cash' | 'card' | 'transfer' | 'check';
  businessDate?: string;
  description?: string;
  idempotencyKey?: string;
  closedBusinessDates?: string[];
  actorContext?: FinanceActorContext;
}

export interface PostStaffSalarySuccessData {
  salaryId: string;
  transactionId?: string;
  journalEntryId?: string;
  amountToman: number;
  debitTotalToman: number;
  creditTotalToman: number;
  payDate: string;
  status: 'paid';
  currency: typeof CURRENCY_CONTRACT;
}

export interface ReverseStaffSalaryInput {
  salaryId: string;
  businessDate?: string;
  reason: string;
  idempotencyKey?: string;
  actorContext?: FinanceActorContext;
}

export interface ReverseStaffSalarySuccessData {
  salaryId: string;
  reversalTransactionId?: string;
  journalEntryId?: string;
  reversedAmountToman: number;
  status: 'pending';
  currency: typeof CURRENCY_CONTRACT;
}

export function isRpcMissingError(err: unknown): boolean {
  const code = String((err as any)?.code || '');
  const msg = String((err as any)?.message || '').toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    msg.includes('could not find the function') ||
    (msg.includes('function') && msg.includes('does not exist'))
  );
}

export function computeExactSalaryNetToman(parts: {
  baseSalary: number | string;
  bonus: number | string;
  deductions: number | string;
  shareAmount: number | string;
}): { ok: true; totalToman: number } | { ok: false; errorCode: string; messageFa: string } {
  const base = parseExactTomanAmount(parts.baseSalary, { allowZero: true });
  const bonus = parseExactTomanAmount(parts.bonus, { allowZero: true });
  const deductions = parseExactTomanAmount(parts.deductions, { allowZero: true });
  const share = parseExactTomanAmount(parts.shareAmount, { allowZero: true });

  if (!base.ok || !bonus.ok || !deductions.ok || !share.ok) {
    return {
      ok: false,
      errorCode: 'INVALID_SALARY_COMPONENT',
      messageFa: 'اجزای حقوق (پایه، پاداش، کسورات و سهم) باید اعداد صحیح و معتبر به تومان باشند.',
    };
  }

  const net = base.amount + bonus.amount - deductions.amount + share.amount;
  if (!Number.isSafeInteger(net) || net <= 0) {
    return {
      ok: false,
      errorCode: 'NON_POSITIVE_SALARY_NET',
      messageFa: 'خالص قابل پرداخت حقوق باید بزرگ‌تر از صفر تومان باشد.',
    };
  }

  return { ok: true, totalToman: net };
}

export function queueOperationalFinanceDraft(
  commandName: 'post_staff_salary_payment_atomic' | 'post_general_ledger_transaction_atomic',
  params: {
    tenantId: string;
    branchId: string;
    actorId: string;
    idempotencyKey: string;
    payload: Record<string, unknown>;
  }
) {
  const drafts = getQueuedFinanceDrafts();
  const existingIdx = drafts.findIndex(
    (d) =>
      d.tenantId === params.tenantId &&
      d.branchId === params.branchId &&
      d.commandName === commandName &&
      d.idempotencyKey === params.idempotencyKey
  );
  const nextEntry: QueuedFinanceCommandDraft = {
    id: existingIdx >= 0 ? drafts[existingIdx].id : `fin_op_draft_${Date.now()}`,
    projectRef: SUPABASE_PROJECT_REF,
    tenantId: params.tenantId,
    branchId: params.branchId,
    actorId: params.actorId,
    commandName,
    idempotencyKey: params.idempotencyKey,
    payload: params.payload,
    createdAt: existingIdx >= 0 ? drafts[existingIdx].createdAt : new Date().toISOString(),
  };
  if (existingIdx >= 0) drafts[existingIdx] = nextEntry;
  else drafts.push(nextEntry);
  saveQueuedFinanceDrafts(drafts);
}

/**
 * MOD-001: Single authoritative atomic command for staff salary payment + double-entry ledger posting.
 */
export async function postStaffSalaryPaymentCommand(
  input: PostStaffSalaryPaymentInput,
  client: typeof rawSupabase = rawSupabase
): Promise<FinanceCommandResult<PostStaffSalarySuccessData>> {
  const actor = resolveFinanceActor(input.actorContext);
  if (actor.role !== 'manager') {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'RBAC_SALARY_MANAGER_ONLY',
      messageFa: 'پرداخت حقوق و ثبت سند هزینه پرسنل فقط با دسترسی مدیر کلینیک مجاز است.',
    };
  }

  if (!input.salaryId?.trim() || !input.staffId?.trim()) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'SALARY_SCOPE_REQUIRED',
      messageFa: 'شناسه سند حقوق و پرسنل برای ثبت پرداخت یکپارچه الزامی است.',
    };
  }

  if (input.currentStatus === 'paid') {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'SALARY_ALREADY_PAID',
      messageFa: 'این سند حقوق قبلاً پرداخت شده است؛ پرداخت مجدد مجاز نیست.',
    };
  }

  const netCalc = computeExactSalaryNetToman({
    baseSalary: input.baseSalary,
    bonus: input.bonus,
    deductions: input.deductions,
    shareAmount: input.shareAmount,
  });
  if (!netCalc.ok) {
    return { resolution: 'rejected', ok: false, errorCode: netCalc.errorCode, messageFa: netCalc.messageFa };
  }

  const businessDate = input.businessDate || todayGregorian();
  if (input.closedBusinessDates?.includes(businessDate)) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'PERIOD_CLOSED',
      messageFa: 'روز مالی انتخاب‌شده بسته شده است؛ پرداخت حقوق بدون بازگشایی مجاز نیست.',
    };
  }

  const paymentMethod = input.paymentMethod || 'transfer';
  const idempotencyKey =
    input.idempotencyKey?.trim() ||
    `sal_${actor.tenantId}_${actor.branchId}_${input.salaryId}_${input.payYear}_${input.payMonth}`;

  const scopedKey = `${actor.tenantId}:${actor.branchId}:post_staff_salary_payment_atomic:${idempotencyKey}`;
  const salaryLock = `${actor.tenantId}:${actor.branchId}:salary_lock:${input.salaryId}`;
  const payloadHash = hashPayloadDeterministic({
    salaryId: input.salaryId,
    amountToman: netCalc.totalToman,
    businessDate,
    paymentMethod,
  });

  if (inFlightCommandLocks.has(scopedKey) || inFlightCommandLocks.has(salaryLock)) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'CONCURRENT_IN_FLIGHT_DUPLICATE',
      messageFa: 'درخواست پرداخت این حقوق در حال پردازش است؛ از ثبت هم‌زمان و تکراری جلوگیری شد.',
    };
  }

  const existing = readIdempotencyRecord(scopedKey);
  if (existing) {
    if (existing.actorId !== actor.actorId) {
      return {
        resolution: 'rejected',
        ok: false,
        errorCode: 'IDEMPOTENCY_ACTOR_MISMATCH',
        messageFa: 'کلید یکتای پرداخت حقوق متعلق به کاربر دیگری است.',
      };
    }
    if (existing.payloadHash !== payloadHash) {
      return {
        resolution: 'rejected',
        ok: false,
        errorCode: 'IDEMPOTENCY_PAYLOAD_CONFLICT',
        messageFa: 'کلید یکتای پرداخت حقوق با مبلغ یا روش پرداخت متفاوت تکرار شده است.',
      };
    }
    return { ...existing.response, idempotentReplay: true };
  }

  inFlightCommandLocks.add(scopedKey);
  inFlightCommandLocks.add(salaryLock);

  const description = input.description?.trim() || `حقوق ${input.payYear}/${input.payMonth}`;
  const draftPayload = {
    salaryId: input.salaryId,
    staffId: input.staffId,
    payYear: input.payYear,
    payMonth: input.payMonth,
    baseSalary: input.baseSalary,
    bonus: input.bonus,
    deductions: input.deductions,
    shareAmount: input.shareAmount,
    paymentMethod,
    businessDate,
    description,
  };

  try {
    const rpcRes = await (client as any).rpc('post_staff_salary_payment_atomic', {
      p_tenant_id: actor.tenantId,
      p_branch_id: actor.branchId,
      p_salary_id: input.salaryId,
      p_expected_amount_toman: netCalc.totalToman,
      p_business_date: businessDate,
      p_payment_method: paymentMethod,
      p_idempotency_key: idempotencyKey,
      p_description: description,
    });

    if (rpcRes?.error) {
      if (isFinanceNetworkError(rpcRes.error)) {
        queueOperationalFinanceDraft('post_staff_salary_payment_atomic', {
          tenantId: actor.tenantId,
          branchId: actor.branchId,
          actorId: actor.actorId,
          idempotencyKey,
          payload: draftPayload,
        });
        return {
          resolution: 'queued',
          ok: false,
          errorCode: 'OFFLINE_QUEUED_UNCONFIRMED',
          messageFa: 'اتصال اینترنت برقرار نیست؛ درخواست پرداخت حقوق در صف آفلاین ذخیره شد و وضعیت حقوق تا تایید سرور تغییر نمی‌کند.',
        };
      }
      if (isRpcMissingError(rpcRes.error)) {
        return {
          resolution: 'rejected',
          ok: false,
          errorCode: 'RPC_NOT_DEPLOYED',
          messageFa: 'فرمان اتمیک پرداخت حقوق در سرور مستقر نیست (مهاجرت 20261205000000 لازم است)؛ برای جلوگیری از مغایرت مالی، ثبت دوگانه سمت کلاینت انجام نشد.',
        };
      }
      const msg = String(rpcRes.error.message || '');
      return {
        resolution: 'rejected',
        ok: false,
        errorCode: msg.includes('MINA_FIN_') ? msg.split(':')[0] : 'SERVER_RPC_REJECTED',
        messageFa: msg || 'پرداخت حقوق توسط سرور رد شد و وضعیت سند بدون تغییر ماند.',
      };
    }

    if (hasZeroAffectedRows(rpcRes) || !rpcRes?.data?.ok) {
      return {
        resolution: 'unknown',
        ok: false,
        errorCode: 'UNVERIFIED_SERVER_RESPONSE',
        messageFa: 'پاسخ قطعی سرور برای پرداخت حقوق دریافت نشد؛ پیش از تلاش مجدد دفتر کل را بررسی کنید.',
      };
    }

    const d = rpcRes.data;
    const confirmedAmount = Number(d.amountToman ?? netCalc.totalToman);
    const success: FinanceCommandResult<PostStaffSalarySuccessData> = {
      resolution: 'confirmed',
      ok: true,
      idempotentReplay: Boolean(d.idempotentReplay),
      messageFa: 'پرداخت حقوق و ثبت سند دوطرفه دفتر کل به‌صورت یکپارچه در سرور تایید شد.',
      data: {
        salaryId: String(d.salaryId || input.salaryId),
        transactionId: d.transactionId ? String(d.transactionId) : undefined,
        journalEntryId: d.journalEntryId ? String(d.journalEntryId) : undefined,
        amountToman: confirmedAmount,
        debitTotalToman: confirmedAmount,
        creditTotalToman: confirmedAmount,
        payDate: String(d.payDate || businessDate),
        status: 'paid',
        currency: CURRENCY_CONTRACT,
      },
    };

    writeIdempotencyRecord(scopedKey, {
      key: idempotencyKey,
      commandName: 'post_staff_salary_payment_atomic',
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
      queueOperationalFinanceDraft('post_staff_salary_payment_atomic', {
        tenantId: actor.tenantId,
        branchId: actor.branchId,
        actorId: actor.actorId,
        idempotencyKey,
        payload: draftPayload,
      });
      return {
        resolution: 'queued',
        ok: false,
        errorCode: 'OFFLINE_QUEUED_UNCONFIRMED',
        messageFa: 'دستگاه آفلاین است؛ درخواست پرداخت حقوق در صف ذخیره شد و تا تایید سرور تغییری اعمال نمی‌شود.',
      };
    }
    return {
      resolution: 'unknown',
      ok: false,
      errorCode: 'NETWORK_AMBIGUOUS',
      messageFa: 'وضعیت تایید پرداخت حقوق نامشخص است؛ پیش از تلاش مجدد وضعیت سند را بررسی کنید.',
    };
  } finally {
    inFlightCommandLocks.delete(scopedKey);
    inFlightCommandLocks.delete(salaryLock);
  }
}

/**
 * Manager-only salary payment reversal preserving accounting history.
 */
export async function reverseStaffSalaryPaymentCommand(
  input: ReverseStaffSalaryInput,
  client: typeof rawSupabase = rawSupabase
): Promise<FinanceCommandResult<ReverseStaffSalarySuccessData>> {
  const actor = resolveFinanceActor(input.actorContext);
  if (actor.role !== 'manager') {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'RBAC_SALARY_REVERSAL_MANAGER_ONLY',
      messageFa: 'برگشت سند پرداخت حقوق فقط با دسترسی مدیر کلینیک مجاز است.',
    };
  }
  if (!input.salaryId?.trim() || !input.reason?.trim()) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'REVERSAL_REASON_REQUIRED',
      messageFa: 'شناسه سند حقوق و دلیل برگشت سند الزامی است.',
    };
  }

  const businessDate = input.businessDate || todayGregorian();
  const idempotencyKey =
    input.idempotencyKey?.trim() || `sal_rev_${actor.tenantId}_${actor.branchId}_${input.salaryId}_${Date.now()}`;

  try {
    const rpcRes = await (client as any).rpc('reverse_staff_salary_payment_atomic', {
      p_tenant_id: actor.tenantId,
      p_branch_id: actor.branchId,
      p_salary_id: input.salaryId,
      p_business_date: businessDate,
      p_reason: input.reason.trim(),
      p_idempotency_key: idempotencyKey,
    });

    if (rpcRes?.error) {
      if (isRpcMissingError(rpcRes.error)) {
        return {
          resolution: 'rejected',
          ok: false,
          errorCode: 'RPC_NOT_DEPLOYED',
          messageFa: 'فرمان برگشت اتمیک حقوق روی سرور مستقر نیست (مهاجرت 20261205000000 لازم است).',
        };
      }
      return {
        resolution: 'rejected',
        ok: false,
        errorCode: 'SERVER_REVERSAL_REJECTED',
        messageFa: String(rpcRes.error.message || 'برگشت سند حقوق توسط سرور رد شد.'),
      };
    }

    if (hasZeroAffectedRows(rpcRes) || !rpcRes?.data?.ok) {
      return {
        resolution: 'unknown',
        ok: false,
        errorCode: 'UNVERIFIED_REVERSAL_RESPONSE',
        messageFa: 'پاسخ قطعی سرور برای برگشت حقوق دریافت نشد.',
      };
    }

    return {
      resolution: 'confirmed',
      ok: true,
      idempotentReplay: Boolean(rpcRes.data.idempotentReplay),
      messageFa: 'سند برگشت حقوق با حفظ تاریخچه دفتر کل با موفقیت ثبت شد.',
      data: {
        salaryId: String(rpcRes.data.salaryId || input.salaryId),
        reversalTransactionId: rpcRes.data.reversalTransactionId ? String(rpcRes.data.reversalTransactionId) : undefined,
        journalEntryId: rpcRes.data.journalEntryId ? String(rpcRes.data.journalEntryId) : undefined,
        reversedAmountToman: Number(rpcRes.data.reversedAmountToman || 0),
        status: 'pending',
        currency: CURRENCY_CONTRACT,
      },
    };
  } catch {
    return {
      resolution: 'unknown',
      ok: false,
      errorCode: 'REVERSAL_AMBIGUOUS',
      messageFa: 'پاسخ سرور برای برگشت سند حقوق نامشخص بود.',
    };
  }
}
