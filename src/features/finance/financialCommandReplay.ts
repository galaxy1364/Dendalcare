/**
 * MinaDental — Authoritative Offline Finance Queue Replay Orchestrator
 * Extracted to keep financialCommandService.ts strictly <= 500 lines (`FIN-25`).
 */
import { rawSupabase, SUPABASE_PROJECT_REF } from '@/lib/supabaseCore';
import { todayGregorian } from '@/lib/jalali';
import type {
  ChargeAllocationInput,
  FinanceActorContext,
  FinanceCommandResult,
  PostPatientPaymentInput,
  PostPaymentSuccessData,
  QueuedFinanceCommandDraft,
} from './financialCommandTypes';
import {
  getQueuedFinanceDrafts,
  resolveFinanceActor,
  saveQueuedFinanceDrafts,
} from './financialCommandStore';
import { postInstallmentPaymentCommand } from './financialInstallmentCommand';
import {
  postGeneralFinanceTransactionCommand,
  postStaffSalaryPaymentCommand,
} from './financialOperationalCommands';

export async function executeQueuedFinanceReplay(
  postPatientPayment: (
    input: PostPatientPaymentInput,
    client: typeof rawSupabase
  ) => Promise<FinanceCommandResult<PostPaymentSuccessData>>,
  actorContext?: FinanceActorContext,
  client: typeof rawSupabase = rawSupabase
): Promise<{ replayed: number; blocked: number; remaining: number; errorCode?: string }> {
  const actor = resolveFinanceActor(actorContext);
  const drafts = getQueuedFinanceDrafts();
  if (drafts.length === 0) return { replayed: 0, blocked: 0, remaining: 0 };

  if (actor.sessionStatus === 'unauthorized' || actor.role === 'unauthorized') {
    return {
      replayed: 0,
      blocked: drafts.length,
      remaining: drafts.length,
      errorCode: 'UNAUTHORIZED_MEMBERSHIP_REPLAY_BLOCKED',
    };
  }

  let replayed = 0;
  let blocked = 0;
  const keep: QueuedFinanceCommandDraft[] = [];

  for (const d of drafts) {
    if (d.projectRef !== SUPABASE_PROJECT_REF || d.tenantId !== actor.tenantId || d.branchId !== actor.branchId) {
      blocked += 1;
      keep.push(d);
      continue;
    }
    if (d.commandName === 'post_patient_payment_v16') {
      const r = await postPatientPayment(
        {
          patientId: String(d.payload.patientId || ''),
          amountInput: Number(d.payload.amountToman || 0),
          paymentMethod: (d.payload.paymentMethod as any) || 'cash',
          businessDate: String(d.payload.businessDate || todayGregorian()),
          allocations: Array.isArray(d.payload.allocations) ? (d.payload.allocations as ChargeAllocationInput[]) : [],
          idempotencyKey: d.idempotencyKey,
          actorContext,
        },
        client
      );
      if (r.resolution === 'confirmed') replayed += 1;
      else keep.push(d);
    } else if (d.commandName === 'post_installment_payment_atomic') {
      const r = await postInstallmentPaymentCommand(
        {
          patientId: String(d.payload.patientId || ''),
          installmentId: String(d.payload.installmentId || ''),
          amountInput: Number(d.payload.amountToman || 0),
          expectedPaidMonths: Number(d.payload.expectedPaidMonths ?? 0),
          businessDate: String(d.payload.businessDate || todayGregorian()),
          description: d.payload.description ? String(d.payload.description) : undefined,
          providerStaffId: d.payload.providerStaffId ? String(d.payload.providerStaffId) : null,
          idempotencyKey: d.idempotencyKey,
          actorContext,
        },
        client
      );
      if (r.resolution === 'confirmed') replayed += 1;
      else keep.push(d);
    } else if (d.commandName === 'post_staff_salary_payment_atomic') {
      const r = await postStaffSalaryPaymentCommand(
        {
          salaryId: String(d.payload.salaryId || ''),
          staffId: String(d.payload.staffId || ''),
          payYear: Number(d.payload.payYear || 0),
          payMonth: Number(d.payload.payMonth || 0),
          baseSalary: Number(d.payload.baseSalary || 0),
          bonus: Number(d.payload.bonus || 0),
          deductions: Number(d.payload.deductions || 0),
          shareAmount: Number(d.payload.shareAmount || 0),
          paymentMethod: (d.payload.paymentMethod as any) || 'transfer',
          businessDate: String(d.payload.businessDate || todayGregorian()),
          description: d.payload.description ? String(d.payload.description) : undefined,
          idempotencyKey: d.idempotencyKey,
          actorContext,
        },
        client
      );
      if (r.resolution === 'confirmed') replayed += 1;
      else keep.push(d);
    } else if (d.commandName === 'post_general_ledger_transaction_atomic') {
      const r = await postGeneralFinanceTransactionCommand(
        {
          txType: d.payload.txType === 'expense' ? 'expense' : 'income',
          category: String(d.payload.category || 'other'),
          amountInput: Number(d.payload.amountToman || 0),
          businessDate: String(d.payload.businessDate || todayGregorian()),
          paymentMethod: (d.payload.paymentMethod as any) || 'card',
          description: d.payload.description ? String(d.payload.description) : undefined,
          idempotencyKey: d.idempotencyKey,
          actorContext,
        },
        client
      );
      if (r.resolution === 'confirmed') replayed += 1;
      else keep.push(d);
    } else {
      keep.push(d);
    }
  }

  saveQueuedFinanceDrafts(keep);
  return { replayed, blocked, remaining: keep.length };
}
