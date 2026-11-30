/**
 * MinaDental GE-0036E — Authoritative Atomic Inventory Stock Command Service (UI-022 / REG-035)
 *
 * Replaces unsafe client-side read-modify-write (`currentQty + delta` followed by `.update()`)
 * with an atomic, row-locked, idempotent PostgreSQL RPC (`adjust_inventory_stock_atomic`)
 * that enforces non-negative stock and records immutable audit movements.
 */
import { rawSupabase } from '@/lib/supabaseCore';
import { hasZeroAffectedRows } from '@/lib/supabaseGuardian';
import {
  getActiveBranchId,
  getActiveTenantId,
  getRuntimeAuthStatus,
  getRuntimeServerVerifiedRole,
  type AuthStatus,
} from '@/services/authentication/authService';
import { resolveStrictMembershipRole } from '@/services/permissions/accessControl';

export type InventoryCommandResolution = 'confirmed' | 'rejected' | 'network_error' | 'unknown';

export interface InventoryActorContext {
  userId?: string | null;
  localRole?: string | null;
  serverVerifiedRole?: string | null;
  sessionStatus?: AuthStatus;
  tenantId?: string;
  branchId?: string;
}

export interface AdjustInventoryStockInput {
  itemId: string;
  delta: number;
  reason?: string;
  idempotencyKey?: string;
  actorContext?: InventoryActorContext;
}

export interface AdjustInventoryStockData {
  movementId?: string;
  itemId: string;
  previousQuantity: number;
  newQuantity: number;
  delta: number;
}

export interface InventoryCommandResult<T = AdjustInventoryStockData> {
  resolution: InventoryCommandResolution;
  ok: boolean;
  idempotentReplay?: boolean;
  errorCode?: string;
  messageFa: string;
  data?: T;
}

interface StoredInvIdempotencyRecord {
  key: string;
  actorId: string;
  itemId: string;
  delta: number;
  response: InventoryCommandResult<AdjustInventoryStockData>;
}

const inFlightKeyLocks = new Set<string>();
const idempotencyMemoryCache = new Map<string, StoredInvIdempotencyRecord>();

export function resetInventoryCommandRuntimeForTest() {
  inFlightKeyLocks.clear();
  idempotencyMemoryCache.clear();
}

function resolveInventoryActor(ctx?: InventoryActorContext) {
  const sessionStatus = ctx?.sessionStatus ?? getRuntimeAuthStatus();
  const serverVerifiedRole = ctx?.serverVerifiedRole ?? getRuntimeServerVerifiedRole();
  const role = resolveStrictMembershipRole({
    sessionStatus,
    localRole: ctx?.localRole ?? null,
    serverVerifiedRole,
  });
  return {
    role,
    sessionStatus,
    actorId: ctx?.userId || `role:${role}`,
    tenantId: ctx?.tenantId || getActiveTenantId(),
    branchId: ctx?.branchId || getActiveBranchId(),
  };
}

function isInventoryNetworkError(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message || err || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('offline') ||
    msg.includes('timeout') ||
    msg.includes('load failed')
  );
}

/**
 * Authoritative atomic stock adjustment command.
 * - Rejects non-integer or zero delta
 * - Rejects unauthorized roles
 * - Serializes duplicate submissions with the same idempotencyKey
 * - Delegates stock arithmetic and non-negative validation exclusively to PostgreSQL FOR UPDATE RPC
 */
export async function adjustInventoryStockCommand(
  input: AdjustInventoryStockInput,
  client: typeof rawSupabase = rawSupabase
): Promise<InventoryCommandResult<AdjustInventoryStockData>> {
  const actor = resolveInventoryActor(input.actorContext);
  if (
    actor.role !== 'manager' &&
    actor.role !== 'secretary' &&
    actor.role !== 'dentist' &&
    actor.role !== 'assistant'
  ) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'RBAC_INVENTORY_FORBIDDEN',
      messageFa: 'برای تغییر موجودی انبار باید با حساب مجاز کلینیک وارد شوید.',
    };
  }

  if (!input.itemId || !input.itemId.trim()) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'ITEM_ID_REQUIRED',
      messageFa: 'شناسه کالای انبار الزامی است.',
    };
  }

  if (!Number.isSafeInteger(input.delta) || input.delta === 0) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'INVALID_STOCK_DELTA',
      messageFa: 'مقدار تغییر موجودی باید عدد صحیح غیرصفر باشد.',
    };
  }

  const idempotencyKey =
    input.idempotencyKey?.trim() ||
    `inv_${actor.tenantId}_${actor.branchId}_${input.itemId}_${input.delta}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const scopedKey = `${actor.tenantId}:${actor.branchId}:adjust_inventory_stock_atomic:${idempotencyKey}`;

  if (inFlightKeyLocks.has(scopedKey)) {
    return {
      resolution: 'rejected',
      ok: false,
      errorCode: 'CONCURRENT_IN_FLIGHT_DUPLICATE',
      messageFa: 'این درخواست تغییر موجودی در حال پردازش است؛ از ثبت تکراری جلوگیری شد.',
    };
  }

  const cached = idempotencyMemoryCache.get(scopedKey);
  if (cached) {
    if (cached.actorId !== actor.actorId) {
      return {
        resolution: 'rejected',
        ok: false,
        errorCode: 'IDEMPOTENCY_ACTOR_MISMATCH',
        messageFa: 'کلید یکتای عملیات انبار متعلق به کاربر دیگری است.',
      };
    }
    if (cached.itemId !== input.itemId || cached.delta !== input.delta) {
      return {
        resolution: 'rejected',
        ok: false,
        errorCode: 'IDEMPOTENCY_PAYLOAD_CONFLICT',
        messageFa: 'کلید یکتای عملیات انبار برای کالا یا مقدار متفاوت تکرار شده است.',
      };
    }
    return { ...cached.response, idempotentReplay: true };
  }

  inFlightKeyLocks.add(scopedKey);
  try {
    const rpcRes = await (client as any).rpc('adjust_inventory_stock_atomic', {
      p_tenant_id: actor.tenantId,
      p_branch_id: actor.branchId,
      p_item_id: input.itemId,
      p_delta: input.delta,
      p_idempotency_key: idempotencyKey,
      p_reason: input.reason?.trim() || 'quick_adjustment',
    });

    if (rpcRes?.error) {
      if (isInventoryNetworkError(rpcRes.error)) {
        return {
          resolution: 'network_error',
          ok: false,
          errorCode: 'INVENTORY_NETWORK_ERROR',
          messageFa: 'اتصال با سرور برقرار نیست؛ موجودی انبار تغییر داده نشد. پس از برقراری اتصال مجدداً تلاش کنید.',
        };
      }

      const msg = String(rpcRes.error.message || '');
      if (msg.includes('MINA_INV_INSUFFICIENT_STOCK')) {
        return {
          resolution: 'rejected',
          ok: false,
          errorCode: 'MINA_INV_INSUFFICIENT_STOCK',
          messageFa: 'موجودی کالا در انبار کافی نیست؛ کسر بیش از موجودی مجاز نیست.',
        };
      }
      if (msg.includes('MINA_INV_IDEMPOTENCY_CONFLICT')) {
        return {
          resolution: 'rejected',
          ok: false,
          errorCode: 'MINA_INV_IDEMPOTENCY_CONFLICT',
          messageFa: 'تعارض شناسه یکتای عملیات انبار؛ لطفاً صفحه را تازه‌سازی کنید.',
        };
      }

      return {
        resolution: 'rejected',
        ok: false,
        errorCode: msg.includes('MINA_INV_') ? msg.split(':')[0] : 'SERVER_INVENTORY_REJECTED',
        messageFa: msg || 'تغییر موجودی توسط سرور رد شد.',
      };
    }

    if (hasZeroAffectedRows(rpcRes) || !rpcRes?.data?.ok) {
      return {
        resolution: 'unknown',
        ok: false,
        errorCode: 'UNVERIFIED_INVENTORY_RESPONSE',
        messageFa: 'پاسخ قطعی سرور برای تغییر موجودی دریافت نشد؛ لطفاً موجودی را بررسی کنید.',
      };
    }

    const d = rpcRes.data;
    const result: InventoryCommandResult<AdjustInventoryStockData> = {
      resolution: 'confirmed',
      ok: true,
      idempotentReplay: Boolean(d.idempotentReplay),
      messageFa: 'موجودی انبار به‌صورت اتمیک بروزرسانی و در تاریخچه ثبت شد.',
      data: {
        movementId: d.movementId ? String(d.movementId) : undefined,
        itemId: String(d.itemId || input.itemId),
        previousQuantity: Number(d.previousQuantity ?? 0),
        newQuantity: Number(d.newQuantity ?? 0),
        delta: Number(d.delta ?? input.delta),
      },
    };

    idempotencyMemoryCache.set(scopedKey, {
      key: idempotencyKey,
      actorId: actor.actorId,
      itemId: input.itemId,
      delta: input.delta,
      response: result,
    });

    return result;
  } catch (err) {
    if (isInventoryNetworkError(err)) {
      return {
        resolution: 'network_error',
        ok: false,
        errorCode: 'INVENTORY_NETWORK_ERROR',
        messageFa: 'خطای شبکه؛ موجودی انبار تغییر داده نشد.',
      };
    }
    return {
      resolution: 'unknown',
      ok: false,
      errorCode: 'INVENTORY_AMBIGUOUS',
      messageFa: 'وضعیت تغییر موجودی نامشخص بود؛ لطفاً لیست انبار را بررسی کنید.',
    };
  } finally {
    inFlightKeyLocks.delete(scopedKey);
  }
}
