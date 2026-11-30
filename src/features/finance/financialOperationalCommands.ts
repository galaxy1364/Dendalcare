/**
 * MinaDental GE-0036F.02 — Authoritative Atomic General Ledger Transaction Command (MOD-002)
 *
 * Replaces raw `finance_transactions.insert` in CalendarSection.tsx and re-exports
 * atomic salary commands from `financialSalaryCommand.ts` while keeping every finance
 * module strictly <= 500 lines (`FIN-25`).
 */
import { rawSupabase } from '@/lib/supabaseCore';
import { hasZeroAffectedRows } from '@/lib/supabaseGuardian';
import { todayGregorian } from '@/lib/jalali';
import { CURRENCY_CONTRACT, parseExactTomanAmount } from './monetaryPrecision';
import type {
  FinanceActorContext,
  FinanceCommandResult,
} from './financialCommandTypes';
import {
  hashPayloadDeterministic,
  inFlightCommandLocks,
  isFinanceNetworkError,
  readIdempotencyRecord,
  resolveFinanceActor,
  writeIdempotencyRecord,
} from './financialCommandStore';
import {
  isRpcMissingError,
  queueOperationalFinanceDraft,
} from './financialSalaryCommand';

export {
  computeExactSalaryNetToman,
  postStaffSalaryPaymentCommand,
  reverseStaffSalaryPaymentCommand,
  type PostStaffSalaryPaymentInput,
  type PostStaffSalarySuccessData,
  type ReverseStaffSalaryInput,
  type ReverseStaffSalarySuccessData,
} from './financialSalaryCommand';

export const OPERATIONAL_FINANCE_CONTRACT_VERSION = '1.0.0';

export interface PostGeneralLedgerTransactionInput {
  txType: 'income' | 'expense';
  category: string;
  amountInput: string | number;
  businessDate?: string;
  paymentMethod: 'cash' | 'card' | 'transfer' | 'insurance' | 'check';
  description?: string;
  idempotencyKey?: string;
  closedBusinessDates?: string[];
  actorContext?: FinanceActorContext;
}

export interface PostGeneralLedgerSuccessData {
  transactionId?: string;
  journalEntryId?: string;
  txType: 'income' | 'expense';
  amountToman: number;
  debitTotalToman: number;
  creditTotalToman: number;
  businessDate: string;
  currency: typeof CURRENCY_CONTRACT;
}

/**
 * MOD-002: Canonical atomic general ledger income/expense command.
 */
export async function postGeneralFinanceTransactionCommand(
  input: PostGeneralLedgerTransactionInput,
  client: typeof rawSupabase = rawSupabase
): Promise<FinanceCommandResult<PostGeneralLedgerSuccessData>> {
  const actor = resolveFinanceActor(input.actorContext);
  if (actor.role !== 'manager' && actor.role !== 'secretary') {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'RBAC_FINANCE_FORBIDDEN',
      messageFa: 'فقط مدیر کلینیک یا منشی مجاز به ثبت تراکنش مالی در دفتر کل است.',
    };
  }

  if (input.txType !== 'income' && input.txType !== 'expense') {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'INVALID_TX_TYPE',
      messageFa: 'نوع تراکنش مالی باید درآمد یا هزینه باشد.',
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

  const businessDate = input.businessDate || todayGregorian();
  if (input.closedBusinessDates?.includes(businessDate)) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'PERIOD_CLOSED',
      messageFa: 'روز مالی انتخاب‌شده بسته شده است؛ ثبت تراکنش بدون بازگشایی مجاز نیست.',
    };
  }

  const description = input.description?.trim() || 'ثبت از تقویم کلینیک';
  const category = input.category?.trim() || 'other';
  const idempotencyKey =
    input.idempotencyKey?.trim() ||
    `gtx_${actor.tenantId}_${actor.branchId}_${input.txType}_${category}_${parsedAmount.amount}_${businessDate}_${Date.now()}`;

  const scopedKey = `${actor.tenantId}:${actor.branchId}:post_general_ledger_transaction_atomic:${idempotencyKey}`;
  const payloadHash = hashPayloadDeterministic({
    txType: input.txType,
    category,
    amountToman: parsedAmount.amount,
    businessDate,
    paymentMethod: input.paymentMethod,
    description,
  });

  if (inFlightCommandLocks.has(scopedKey)) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'CONCURRENT_IN_FLIGHT_DUPLICATE',
      messageFa: 'این تراکنش مالی در حال ثبت است؛ از ارسال تکراری جلوگیری شد.',
    };
  }

  const existing = readIdempotencyRecord(scopedKey);
  if (existing) {
    if (existing.actorId !== actor.actorId) {
      return {
        resolution: 'rejected',
        ok: false,
        errorCode: 'IDEMPOTENCY_ACTOR_MISMATCH',
        messageFa: 'کلید یکتای تراکنش مالی متعلق به کاربر دیگری است.',
      };
    }
    if (existing.payloadHash !== payloadHash) {
      return {
        resolution: 'rejected',
        ok: false,
        errorCode: 'IDEMPOTENCY_PAYLOAD_CONFLICT',
        messageFa: 'کلید یکتای تراکنش مالی با مبلغ یا مشخصات متفاوت تکرار شده است.',
      };
    }
    return { ...existing.response, idempotentReplay: true };
  }

  inFlightCommandLocks.add(scopedKey);

  const draftPayload = {
    txType: input.txType,
    category,
    amountToman: parsedAmount.amount,
    businessDate,
    paymentMethod: input.paymentMethod,
    description,
  };

  try {
    const rpcRes = await (client as any).rpc('post_general_ledger_transaction_atomic', {
      p_tenant_id: actor.tenantId,
      p_branch_id: actor.branchId,
      p_tx_type: input.txType,
      p_category: category,
      p_amount_toman: parsedAmount.amount,
      p_business_date: businessDate,
      p_payment_method: input.paymentMethod,
      p_description: description,
      p_idempotency_key: idempotencyKey,
    });

    if (rpcRes?.error) {
      if (isFinanceNetworkError(rpcRes.error)) {
        queueOperationalFinanceDraft('post_general_ledger_transaction_atomic', {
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
          messageFa: 'اتصال اینترنت برقرار نیست؛ تراکنش در صف آفلاین ذخیره شد و تا همگام‌سازی جزء اسناد تاییدشده دفتر کل نیست.',
        };
      }
      if (isRpcMissingError(rpcRes.error)) {
        return {
          resolution: 'rejected',
          ok: false,
          errorCode: 'RPC_NOT_DEPLOYED',
          messageFa: 'فرمان اتمیک دفتر کل روی سرور مستقر نیست (مهاجرت 20261205000000 لازم است)؛ برای حفظ توازن حسابداری از ثبت مستقیم بدون سند جلوگیری شد.',
        };
      }
      const msg = String(rpcRes.error.message || '');
      return {
        resolution: 'rejected',
        ok: false,
        errorCode: msg.includes('MINA_FIN_') ? msg.split(':')[0] : 'SERVER_RPC_REJECTED',
        messageFa: msg || 'ثبت تراکنش مالی توسط سرور رد شد.',
      };
    }

    if (hasZeroAffectedRows(rpcRes) || !rpcRes?.data?.ok) {
      return {
        resolution: 'unknown',
        ok: false,
        errorCode: 'UNVERIFIED_SERVER_RESPONSE',
        messageFa: 'پاسخ قطعی سرور برای ثبت تراکنش دریافت نشد؛ پیش از تلاش مجدد دفتر کل را بررسی کنید.',
      };
    }

    const d = rpcRes.data;
    const debitTotalToman = Number(d.debitTotalToman ?? parsedAmount.amount);
    const creditTotalToman = Number(d.creditTotalToman ?? parsedAmount.amount);
    if (debitTotalToman !== creditTotalToman || debitTotalToman !== parsedAmount.amount) {
      return {
        resolution: 'unknown',
        ok: false,
        errorCode: 'JOURNAL_IMBALANCE_DETECTED',
        messageFa: 'پاسخ سرور عدم توازن سند حسابداری نشان می‌دهد؛ لطفاً دفتر کل را بررسی کنید.',
      };
    }

    const success: FinanceCommandResult<PostGeneralLedgerSuccessData> = {
      resolution: 'confirmed',
      ok: true,
      idempotentReplay: Boolean(d.idempotentReplay),
      messageFa: 'تراکنش مالی همراه با سند دوطرفه متوازن در دفتر کل ثبت شد.',
      data: {
        transactionId: d.transactionId ? String(d.transactionId) : undefined,
        journalEntryId: d.journalEntryId ? String(d.journalEntryId) : undefined,
        txType: input.txType,
        amountToman: parsedAmount.amount,
        debitTotalToman,
        creditTotalToman,
        businessDate: String(d.businessDate || businessDate),
        currency: CURRENCY_CONTRACT,
      },
    };

    writeIdempotencyRecord(scopedKey, {
      key: idempotencyKey,
      commandName: 'post_general_ledger_transaction_atomic',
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
      queueOperationalFinanceDraft('post_general_ledger_transaction_atomic', {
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
        messageFa: 'دستگاه آفلاین است؛ تراکنش مالی در صف ذخیره شد (تایید نشده).',
      };
    }
    return {
      resolution: 'unknown',
      ok: false,
      errorCode: 'NETWORK_AMBIGUOUS',
      messageFa: 'وضعیت تایید تراکنش مالی نامشخص است؛ لطفاً فهرست تراکنش‌ها را بررسی کنید.',
    };
  } finally {
    inFlightCommandLocks.delete(scopedKey);
  }
}
