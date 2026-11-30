/**
 * MinaDental GE-0036E — Independent Acceptance & Final Foundation Closure Test Suite
 *
 * Verifies:
 *  - UI-019 / REG-032: Repository hygiene (zero .cache/ms-playwright in workspace, .gitignore exclusions, verifier script)
 *  - UI-020 / REG-033: Final Top Dock (مینادنتال + live Jalali date, zero redundant user/page-title in dock, contextual title + branch badge inside <main>)
 *  - UI-021 / REG-034: Atomic Installment Payment RPC & client command (idempotency, concurrency, partial failure, offline queue & replay, zero split client updates)
 *  - UI-022 / REG-035: Atomic Inventory Stock Adjustment RPC & client command (simultaneous adjustments, insufficient stock, duplicate submission, conflict, audit trail)
 *  - UI-023 / REG-036: Honest Feature Classification in UI_CONTROL_REGISTRY.md & FEATURE_RECOVERY_REGISTRY.md + permanent memory records
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  postInstallmentPaymentCommand,
  replayQueuedFinanceCommands,
  getQueuedFinanceDrafts,
  resetFinanceCommandRuntimeForTest,
} from '@/features/finance/financialCommandService';
import {
  adjustInventoryStockCommand,
  resetInventoryCommandRuntimeForTest,
} from '@/features/inventory/inventoryCommandService';

export interface Ge0036eTestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const ROOT = process.cwd();

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function readSource(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

async function runCase(name: string, fn: () => void | Promise<void>): Promise<Ge0036eTestResult> {
  try {
    await fn();
    return { name, passed: true };
  } catch (err) {
    return { name, passed: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function runAllGe0036eIntegrityAndHygieneTests(): Promise<Ge0036eTestResult[]> {
  const results: Ge0036eTestResult[] = [];

  results.push(
    await runCase(
      'GE-0036E #1 (UI-019 / REG-032): Repository hygiene excludes .cache/ms-playwright and keeps browser binaries outside workspace',
      async () => {
        const gitignore = readSource('.gitignore');
        assert(gitignore.includes('.cache/'), '.gitignore must exclude .cache/');
        assert(gitignore.includes('ms-playwright/'), '.gitignore must exclude ms-playwright/');
        assert(
          !fs.existsSync(path.join(ROOT, '.cache/ms-playwright')),
          'Workspace must NOT contain .cache/ms-playwright binaries'
        );
        assert(
          !fs.existsSync(path.join(ROOT, 'ms-playwright')),
          'Workspace must NOT contain ms-playwright binaries'
        );

        const hygieneMod = await import('../scripts/verify-repo-hygiene.mjs');
        const report = hygieneMod.checkRepositoryHygiene(ROOT);
        assert(
          report.ok && report.errors.length === 0,
          `verify-repo-hygiene.mjs must pass cleanly (errors: ${report.errors.join('; ')})`
        );
      }
    )
  );

  results.push(
    await runCase(
      'GE-0036E #2 (UI-020 / REG-033): Final Top Dock shows مینادنتال + live Persian date only; contextual title & branch live inside <main>',
      () => {
        const topBar = readSource('src/app/shell/AdaptiveTopBar.tsx');
        assert(topBar.includes("'مینادنتال'"), 'AdaptiveTopBar must always render مینادنتال brand title');
        assert(
          topBar.includes('toJalaliShortStr') && topBar.includes('getTehranTimeStr'),
          'AdaptiveTopBar must render live Jalali date underneath brand'
        );
        assert(
          !topBar.includes('topbar_user_identity_badge'),
          'UI-020: AdaptiveTopBar must remove redundant visible user text badge'
        );
        assert(
          !topBar.includes('section.label'),
          'UI-020: AdaptiveTopBar must not display redundant page-title text in global dock'
        );

        const moduleHeader = readSource('src/app/shell/ShellModuleHeader.tsx');
        assert(
          moduleHeader.includes('data-testid="contextual_module_title"') &&
            moduleHeader.includes('data-testid="contextual_branch_badge"'),
          'UI-020: ShellModuleHeader must render contextual_module_title and contextual_branch_badge inside module content'
        );
        assert(
          moduleHeader.includes('min-h-[48px]'),
          'UI-020: Contextual branch badge button must preserve >=48px accessible touch target'
        );

        const appShell = readSource('src/app/AppShell.tsx');
        assert(
          appShell.includes('<ShellModuleHeader'),
          'UI-020: AppShell must mount ShellModuleHeader inside <main>'
        );
        const appShellLines = appShell.split('\n').length;
        assert(appShellLines <= 300, `GE-0005 #1: AppShell.tsx must remain <= 300 lines (got ${appShellLines})`);
      }
    )
  );

  results.push(
    await runCase(
      'GE-0036E #3 (UI-021 / REG-034): Atomic Installment Payment — zero split client updates, idempotency, concurrency, partial failure & offline replay',
      async () => {
        // 1. Static source verification: zero split .from('installments').update in any payment caller
        for (const rel of [
          'src/components/sections/Reminders.tsx',
          'src/features/finance/FinanceInstallmentsTab.tsx',
          'src/features/patients/PatientFinanceAndSpecialtyTabs.tsx',
        ]) {
          const src = readSource(rel);
          assert(
            src.includes('postInstallmentPaymentCommand'),
            `UI-021: ${rel} must use authoritative postInstallmentPaymentCommand`
          );
          assert(
            !src.includes(".from('installments').update"),
            `UI-021: ${rel} must NEVER perform split client-side installments.update`
          );
        }

        // 2. SQL migration security & atomicity contract
        const sql = readSource('supabase/migrations/20261204000000_ge0036e_atomic_installment_and_inventory_rpcs.sql');
        assert(
          sql.includes('CREATE OR REPLACE FUNCTION public.post_installment_payment_atomic') &&
            sql.includes("SET search_path = ''") &&
            sql.includes('FOR UPDATE') &&
            sql.includes('REVOKE ALL ON FUNCTION public.post_installment_payment_atomic') &&
            sql.includes('GRANT EXECUTE ON FUNCTION public.post_installment_payment_atomic'),
          'UI-021: SQL migration must define hardened SECURITY DEFINER post_installment_payment_atomic with FOR UPDATE and least-privilege grants'
        );

        // 3. Executable runtime tests against an atomic mock server ledger
        resetFinanceCommandRuntimeForTest();
        const actorContext = {
          userId: 'user-manager-1',
          sessionStatus: 'authenticated_verified' as const,
          serverVerifiedRole: 'manager',
          tenantId: 'tenant-1',
          branchId: 'branch-1',
        };

        const dbState = {
          installments: {
            'inst-1': { paidMonths: 1, totalMonths: 4, paidAmount: 2_000_000, totalAmount: 8_000_000, status: 'active' },
          },
          payments: [] as Array<{ id: string; key: string; amount: number }>,
          seenKeys: new Map<string, any>(),
          failMode: null as null | 'network' | 'partial_db_error',
          delayMs: 0,
        };

        const mockClient = {
          rpc: async (fnName: string, args: Record<string, any>) => {
            assert(fnName === 'post_installment_payment_atomic', `Unexpected RPC: ${fnName}`);
            if (dbState.delayMs > 0) {
              await new Promise((r) => setTimeout(r, dbState.delayMs));
            }
            if (dbState.failMode === 'network') {
              return { data: null, error: { message: 'TypeError: Failed to fetch' } };
            }
            if (dbState.failMode === 'partial_db_error') {
              return {
                data: null,
                error: { message: 'MINA_FIN_CONCURRENCY_CONFLICT: simulated atomic rollback' },
              };
            }
            const key = String(args.p_idempotency_key);
            if (dbState.seenKeys.has(key)) {
              const prev = dbState.seenKeys.get(key);
              if (prev.amount !== args.p_amount_toman) {
                return { data: null, error: { message: 'MINA_FIN_IDEMPOTENCY_CONFLICT' } };
              }
              return { data: { ...prev.response, idempotentReplay: true }, error: null };
            }
            const inst = dbState.installments[args.p_installment_id as 'inst-1'];
            if (inst.paidMonths !== args.p_expected_paid_months) {
              return { data: null, error: { message: 'MINA_FIN_CONCURRENCY_CONFLICT' } };
            }
            // Atomic commit
            inst.paidMonths += 1;
            inst.paidAmount += Number(args.p_amount_toman);
            if (inst.paidMonths >= inst.totalMonths) inst.status = 'completed';
            const paymentId = `pay-${dbState.payments.length + 1}`;
            dbState.payments.push({ id: paymentId, key, amount: Number(args.p_amount_toman) });
            const response = {
              ok: true,
              idempotentReplay: false,
              paymentId,
              installmentId: args.p_installment_id,
              amountToman: args.p_amount_toman,
              allocatedAmountToman: args.p_amount_toman,
              unappliedCreditToman: 0,
              newPaidAmount: inst.paidAmount,
              newPaidMonths: inst.paidMonths,
              nextDueDate: '2026-12-30',
              installmentStatus: inst.status,
            };
            dbState.seenKeys.set(key, { amount: args.p_amount_toman, response });
            return { data: response, error: null };
          },
        } as any;

        // 3a. Partial failure leaves installment completely untouched
        dbState.failMode = 'partial_db_error';
        const failedRes = await postInstallmentPaymentCommand(
          {
            patientId: 'pat-1',
            installmentId: 'inst-1',
            amountInput: 2_000_000,
            expectedPaidMonths: 1,
            idempotencyKey: 'key-fail-1',
            actorContext,
          },
          mockClient
        );
        assert(failedRes.resolution === 'rejected' && !failedRes.ok, 'Partial server failure must reject');
        assert(dbState.installments['inst-1'].paidMonths === 1, 'Partial failure must NOT advance installment paidMonths');
        assert(dbState.payments.length === 0, 'Partial failure must NOT create payment record');

        // 3b. Offline network error queues draft WITHOUT advancing installment
        dbState.failMode = 'network';
        const queuedRes = await postInstallmentPaymentCommand(
          {
            patientId: 'pat-1',
            installmentId: 'inst-1',
            amountInput: 2_000_000,
            expectedPaidMonths: 1,
            idempotencyKey: 'key-offline-m2',
            actorContext,
          },
          mockClient
        );
        assert(queuedRes.resolution === 'queued' && !queuedRes.ok, 'Offline failure must return queued');
        assert(dbState.installments['inst-1'].paidMonths === 1, 'Queued offline payment must NEVER advance installment');
        assert(getQueuedFinanceDrafts().length === 1, 'Offline installment command must be queued');

        // 3c. Offline replay commits atomically ONCE and drains queue
        dbState.failMode = null;
        const replaySummary = await replayQueuedFinanceCommands(actorContext, mockClient);
        assert(
          replaySummary.replayed === 1 && replaySummary.remaining === 0,
          `Offline replay must commit 1 atomic installment draft and empty queue (got ${JSON.stringify(replaySummary)})`
        );
        assert(dbState.installments['inst-1'].paidMonths === 2, 'Replay must atomically advance paidMonths to 2');
        assert(dbState.payments.length === 1, 'Replay must create exactly 1 payment');

        // 3d. Idempotent duplicate replay returns ok without double-charging
        const dupRes = await postInstallmentPaymentCommand(
          {
            patientId: 'pat-1',
            installmentId: 'inst-1',
            amountInput: 2_000_000,
            expectedPaidMonths: 1,
            idempotencyKey: 'key-offline-m2',
            actorContext,
          },
          mockClient
        );
        assert(dupRes.ok && dupRes.idempotentReplay === true, 'Duplicate key with identical payload must replay idempotently');
        assert(dbState.installments['inst-1'].paidMonths === 2 && dbState.payments.length === 1, 'Idempotent replay must NOT double-advance installment');

        // 3e. Same idempotency key with mutated amount must be rejected
        const conflictRes = await postInstallmentPaymentCommand(
          {
            patientId: 'pat-1',
            installmentId: 'inst-1',
            amountInput: 3_000_000,
            expectedPaidMonths: 1,
            idempotencyKey: 'key-offline-m2',
            actorContext,
          },
          mockClient
        );
        assert(
          conflictRes.resolution === 'rejected' && conflictRes.errorCode === 'IDEMPOTENCY_PAYLOAD_CONFLICT',
          'Mutated payload with same idempotencyKey must be rejected'
        );

        // 3f. Concurrent simultaneous submissions on same installment: second is blocked in-flight
        dbState.delayMs = 25;
        const [c1, c2] = await Promise.all([
          postInstallmentPaymentCommand(
            {
              patientId: 'pat-1',
              installmentId: 'inst-1',
              amountInput: 2_000_000,
              expectedPaidMonths: 2,
              idempotencyKey: 'key-concurrent-a',
              actorContext,
            },
            mockClient
          ),
          postInstallmentPaymentCommand(
            {
              patientId: 'pat-1',
              installmentId: 'inst-1',
              amountInput: 2_000_000,
              expectedPaidMonths: 2,
              idempotencyKey: 'key-concurrent-b',
              actorContext,
            },
            mockClient
          ),
        ]);
        assert(c1.ok && c1.resolution === 'confirmed', 'First concurrent call must confirm');
        assert(
          !c2.ok && c2.errorCode === 'CONCURRENT_IN_FLIGHT_DUPLICATE',
          'Second simultaneous call on same installment must be blocked with CONCURRENT_IN_FLIGHT_DUPLICATE'
        );
        assert(dbState.installments['inst-1'].paidMonths === 3 && dbState.payments.length === 2, 'Concurrent double-click must advance installment only once');
        resetFinanceCommandRuntimeForTest();
      }
    )
  );

  results.push(
    await runCase(
      'GE-0036E #4 (UI-022 / REG-035): Atomic Inventory Stock Adjustment — simultaneous adjustments, insufficient stock, duplicate submission & audit history',
      async () => {
        // 1. Static source verification: Inventory.tsx has zero read-modify-write quantity update
        const invSrc = readSource('src/components/sections/Inventory.tsx');
        assert(
          invSrc.includes('adjustInventoryStockCommand'),
          'UI-022: Inventory.tsx must use adjustInventoryStockCommand'
        );
        assert(
          !invSrc.includes(".from('inventory').update({ quantity"),
          'UI-022: Inventory.tsx must NEVER perform client-side read-modify-write quantity updates'
        );
        assert(
          invSrc.includes('inventory_stock_error'),
          'UI-022: Inventory.tsx must surface inline role="alert" error state for rejected stock adjustments'
        );

        const sql = readSource('supabase/migrations/20261204000000_ge0036e_atomic_installment_and_inventory_rpcs.sql');
        assert(
          sql.includes('CREATE TABLE IF NOT EXISTS public.inventory_stock_movements') &&
            sql.includes('FORCE ROW LEVEL SECURITY') &&
            sql.includes('CREATE OR REPLACE FUNCTION public.adjust_inventory_stock_atomic') &&
            sql.includes('MINA_INV_INSUFFICIENT_STOCK'),
          'UI-022: SQL migration must create RLS-enforced inventory_stock_movements and atomic adjust_inventory_stock_atomic RPC'
        );

        // 2. Runtime tests with serialized atomic mock RPC (simulates PostgreSQL FOR UPDATE row lock)
        resetInventoryCommandRuntimeForTest();
        const actorContext = {
          userId: 'user-assistant-1',
          sessionStatus: 'authenticated_verified' as const,
          serverVerifiedRole: 'assistant',
          tenantId: 'tenant-1',
          branchId: 'branch-1',
        };

        const store = {
          stock: { 'item-gloves': 5, 'item-empty': 0 } as Record<string, number>,
          movements: [] as Array<{ id: string; key: string; itemId: string; prev: number; delta: number; next: number }>,
        };

        const mockClient = {
          rpc: async (fnName: string, args: Record<string, any>) => {
            assert(fnName === 'adjust_inventory_stock_atomic', `Unexpected RPC: ${fnName}`);
            await new Promise((r) => setTimeout(r, 5));
            const key = String(args.p_idempotency_key);
            const existing = store.movements.find((m) => m.key === key);
            if (existing) {
              if (existing.itemId !== args.p_item_id || existing.delta !== args.p_delta) {
                return { data: null, error: { message: 'MINA_INV_IDEMPOTENCY_CONFLICT' } };
              }
              return {
                data: {
                  ok: true,
                  idempotentReplay: true,
                  movementId: existing.id,
                  itemId: existing.itemId,
                  previousQuantity: existing.prev,
                  newQuantity: existing.next,
                  delta: existing.delta,
                },
                error: null,
              };
            }
            const cur = store.stock[args.p_item_id];
            const next = cur + Number(args.p_delta);
            if (next < 0) {
              return {
                data: null,
                error: { message: `MINA_INV_INSUFFICIENT_STOCK: available ${cur}, delta ${args.p_delta}` },
              };
            }
            store.stock[args.p_item_id] = next;
            const mv = {
              id: `mv-${store.movements.length + 1}`,
              key,
              itemId: args.p_item_id,
              prev: cur,
              delta: Number(args.p_delta),
              next,
            };
            store.movements.push(mv);
            return {
              data: {
                ok: true,
                idempotentReplay: false,
                movementId: mv.id,
                itemId: mv.itemId,
                previousQuantity: cur,
                newQuantity: next,
                delta: mv.delta,
              },
              error: null,
            };
          },
        } as any;

        // 2a. Simultaneous -1 adjustments from stock 5 -> must both succeed atomically to stock 3 with 2 audit movements
        const [s1, s2] = await Promise.all([
          adjustInventoryStockCommand(
            { itemId: 'item-gloves', delta: -1, idempotencyKey: 'inv-sim-1', actorContext },
            mockClient
          ),
          adjustInventoryStockCommand(
            { itemId: 'item-gloves', delta: -1, idempotencyKey: 'inv-sim-2', actorContext },
            mockClient
          ),
        ]);
        assert(s1.ok && s2.ok, 'Both distinct simultaneous adjustments must confirm');
        assert(store.stock['item-gloves'] === 3, `Simultaneous -1 adjustments from 5 must yield 3 (got ${store.stock['item-gloves']})`);
        assert(store.movements.length === 2, 'Audit history must record both simultaneous movements');

        // 2b. Insufficient stock rejection preserves stock & audit history
        const lowRes = await adjustInventoryStockCommand(
          { itemId: 'item-empty', delta: -1, idempotencyKey: 'inv-low-1', actorContext },
          mockClient
        );
        assert(
          !lowRes.ok && lowRes.errorCode === 'MINA_INV_INSUFFICIENT_STOCK',
          'Decrementing 0 stock must reject with MINA_INV_INSUFFICIENT_STOCK'
        );
        assert(store.stock['item-empty'] === 0 && store.movements.length === 2, 'Insufficient stock failure must preserve existing stock and audit log');

        // 2c. Duplicate submission with same idempotencyKey replays without double decrement
        const dupInv = await adjustInventoryStockCommand(
          { itemId: 'item-gloves', delta: -1, idempotencyKey: 'inv-sim-1', actorContext },
          mockClient
        );
        assert(dupInv.ok && dupInv.idempotentReplay === true, 'Duplicate stock key must replay idempotently');
        assert(store.stock['item-gloves'] === 3 && store.movements.length === 2, 'Duplicate submission must NOT decrement stock twice');

        // 2d. Conflict on same key with different delta rejects
        const conflictInv = await adjustInventoryStockCommand(
          { itemId: 'item-gloves', delta: -2, idempotencyKey: 'inv-sim-1', actorContext },
          mockClient
        );
        assert(
          !conflictInv.ok && conflictInv.errorCode === 'IDEMPOTENCY_PAYLOAD_CONFLICT',
          'Reusing stock idempotencyKey with different delta must reject'
        );

        // 2e. Zero / non-integer delta and unauthenticated actor rejected
        const zeroDelta = await adjustInventoryStockCommand({ itemId: 'item-gloves', delta: 0, actorContext }, mockClient);
        const unauthRes = await adjustInventoryStockCommand(
          {
            itemId: 'item-gloves',
            delta: 1,
            actorContext: { sessionStatus: 'unauthenticated', serverVerifiedRole: null },
          },
          mockClient
        );
        assert(!zeroDelta.ok && zeroDelta.errorCode === 'INVALID_STOCK_DELTA', 'Zero delta must be rejected');
        assert(!unauthRes.ok && unauthRes.errorCode === 'RBAC_INVENTORY_FORBIDDEN', 'Unauthenticated stock adjustment must be rejected');

        resetInventoryCommandRuntimeForTest();
      }
    )
  );

  results.push(
    await runCase(
      'GE-0036E #5 (UI-023 / REG-036): Honest feature classification & permanent memory registration (UI-019..UI-023)',
      () => {
        const ctrlReg = readSource('docs/engineering/UI_CONTROL_REGISTRY.md');
        // Caller ID must be honestly classified as PARTIAL, never VERIFIED hardware
        const callerRow = ctrlReg.split('\n').find((line) => line.includes('| **Caller ID** |'));
        assert(Boolean(callerRow), 'UI_CONTROL_REGISTRY.md must contain Caller ID row');
        assert(
          callerRow!.includes('`PARTIAL`') && !callerRow!.includes('| `VERIFIED` |'),
          'UI-023: Caller ID must be classified PARTIAL (never VERIFIED hardware)'
        );
        assert(
          ctrlReg.includes('NOT VERIFIED') && ctrlReg.includes('Messages') && ctrlReg.includes('Insurance'),
          'UI-023: UI_CONTROL_REGISTRY.md must honestly distinguish VERIFIED, PARTIAL, and NOT VERIFIED entries'
        );

        const regSrc = readSource('docs/engineering/REGRESSION_REGISTRY.md');
        for (const id of ['REG-032', 'REG-033', 'REG-034', 'REG-035', 'REG-036', 'UI-019', 'UI-020', 'UI-021', 'UI-022', 'UI-023']) {
          assert(regSrc.includes(id), `REGRESSION_REGISTRY.md must record ${id}`);
        }

        const memSrc = readSource('docs/engineering/ENGINEERING_MEMORY.md');
        assert(
          memSrc.includes('`063`') && memSrc.includes('GE-0036E') && memSrc.includes('UI-019') && memSrc.includes('UI-023'),
          'ENGINEERING_MEMORY.md must be synchronized to Version 063 with GE-0036E invariants'
        );

        const contSrc = readSource('docs/engineering/SESSION_CONTINUITY.md');
        assert(
          contSrc.includes('`063`') && contSrc.includes('88 total tests across 4 files') && contSrc.includes('GE-0036E'),
          'SESSION_CONTINUITY.md must record 88 vs 28 reconciliation and GE-0036E truth table'
        );
      }
    )
  );

  return results;
}
