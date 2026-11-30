# MINADENTAL — SESSION CONTINUITY & HANDOFF LEDGER (`SESSION_CONTINUITY.md`)

> **Continuity Version:** `063`  
> **Date:** `2026-11-30`  
> **Current Checkpoint:** **`BUILD 401 VERIFIED LIVE` + `GE-0036E INDEPENDENT ACCEPTANCE CANDIDATE IN SANDBOX`**  
> **Active Phase:** `GE-0036E — INDEPENDENT ACCEPTANCE & FINAL FOUNDATION CLOSURE (UI-019..UI-023 / REG-032..REG-036)`  
> **Canonical Coordination Issue:** `https://github.com/galaxy1364/Dendalcare/issues/4`

---

## 1. Current Verified Checkpoint & Inspected Baseline

- **Canonical GitHub `main` Live Release:** `4.18.0` **Build `401`** (`d26b0ee58efd24d7ae80b86770d9fd9494a51100`, Release ID `v4.18.0-5f5d510e81`, Workflow `46310549423`)
- **Latest Independently Inspected HEAD:** `3bdab490996e2db5d44a655f6687cc089d7e298c`
- **Next Deliverable Monotonic Sequence Requirement:** Strictly `>= 402` on approved release merge (zero automatic push performed in sandbox).

---

## 2. E2E Test Coverage Reconciliation (`88` Full Baseline vs. Previous `28` Report)

`./node_modules/.bin/playwright test --list` confirms **88 total tests across 4 files** (44 per browser project × 2 configured browsers: `chromium` and `webkit`). ZERO historical tests were deleted, excluded, or weakened:

| Spec File | Tests / Browser | Chromium | WebKit | Combined |
|---|---:|---:|---:|---:|
| `tests/e2e/ge0029-stabilization.spec.ts` | 8 | 8 | 8 | 16 |
| `tests/e2e/ge0035-adaptive-shell.spec.ts` | 4 | 4 | 4 | 8 |
| `tests/e2e/p0-enterprise-foundation.spec.ts` (4 viewports + 3) | 7 | 7 | 7 | 14 |
| `tests/e2e/release-gate.spec.ts` (6 viewports + 19) | 25 | 25 | 25 | 50 |
| **TOTAL** | **44** | **44** | **44** | **88** |

**Root Cause of the Previous `28` Discrepancy:**
1. The prior GE-0036D summary miscounted `release-gate.spec.ts` as 9 tests instead of 25 (omitting the 6-viewport loop and 10 historical V7–GE-0007 tests when manually summarizing spec counts) and ran only `--project=chromium`.
2. In the AI Studio Linux sandbox container, Chromium executes all **44/44** tests cleanly using `/tmp/minadental-pw-browsers`, whereas WebKit is **BLOCKED** locally if system GTK-4/GStreamer libraries (`libgtk-4.so.1`, `libgstreamer-1.0.so.0`) or the WebKit binary are absent. WebKit MUST execute on `ubuntu-24.04` GitHub Actions (`deploy.yml`) for full `88/88` CI GREEN before merge/release.

---

## 3. Explicit Truth Table (`GATE A` / `GATE B` / `GATE C` — Honest Status)

| Verification Gate | Status | Details / Next Owner |
|---|---|---|
| **GATE A — Developer** (`npm run sync:version:check`, `npm run typecheck`, `npm test`, `scripts/verify-repo-hygiene.mjs`) | **`PASS`** | Zero TypeScript errors; all standalone + production-import tests (including `GE-0036E` atomic installment, atomic inventory, top dock, repo hygiene & honest registry tests) PASS |
| **GATE B — Clean Production** (`npm run build && npm run verify:assets`, Android `compile_applet`) | **`PASS`** | 52/52 local URLs HTTP 200 across `dist`, `gh-pages-dist`, and `android-www`; Android Gradle compilation succeeds |
| **GATE C — Real User (Chromium Real Browser E2E)** | **`PASS (44/44)`** | All 44 Chromium tests across all 4 spec files + `artifacts-ge0036e/` visual acceptance screenshots verified |
| **GATE C — Real User (WebKit Real Browser E2E)** | **`BLOCKED IN SANDBOX` (Requires `ubuntu-24.04` CI)** | WebKit browser binary / GTK-4 system libraries not present in AI Studio Linux container; runs on GitHub Actions `ubuntu-24.04` |
| **Git Index Cleanup (`git rm -r --cached .cache/ms-playwright`)** | **`PENDING BRANCH EXECUTION (NO .git IN SANDBOX)`** | `.cache/ms-playwright` deleted from workspace & excluded in `.gitignore` + `scripts/verify-repo-hygiene.mjs`; owner/branch workflow must execute `git rm -r --cached .cache/ms-playwright` without rewriting history |
| **Supabase SQL Migration Apply (`20261204000000_ge0036e_atomic_installment_and_inventory_rpcs.sql`)** | **`PENDING AUTHORIZED DB APPLY`** | Migration authored and verified by unit/contract tests; zero unauthorized mutations executed against `npzcweiphmyhtzxxnlov` |
| **Physical Android Device Install & Upgrade (`>= Build 402`) + Data Preservation** | **`NOT VERIFIED` (`PENDING OWNER`)** | Requires approved signed release build and physical device confirmation |

---

## 4. Resolved `GE-0036E` Findings (`UI-019` .. `UI-023` / `REG-032` .. `REG-036`)

1. **`UI-019` (`REG-032`):** Removed `.cache/ms-playwright` from workspace, relocated Playwright browser binaries to `/tmp/minadental-pw-browsers`, added `.cache/`, `ms-playwright/`, `*.cache` to `.gitignore`, and added `scripts/verify-repo-hygiene.mjs`.
2. **`UI-020` (`REG-033`):** Locked `AdaptiveTopBar.tsx` strictly to `مینادنتال` + live Jalali date/time underneath; removed redundant visible user (`topbar_user_identity_badge`) and page-title text from global dock; added `ShellModuleHeader.tsx` inside `<main>` for contextual `<h1>` page titles and discoverable `contextual_branch_badge`.
3. **`UI-021` (`REG-034`):** Replaced split client-side installment payments in `Reminders.tsx`, `FinanceInstallmentsTab.tsx`, and `PatientFinanceAndSpecialtyTabs.tsx` with single authoritative atomic RPC `post_installment_payment_atomic` (`postInstallmentPaymentCommand`); queued/failed payments never advance installment state; offline replay reuses `idempotencyKey` atomically.
4. **`UI-022` (`REG-035`):** Replaced client read-modify-write stock updates in `Inventory.tsx` with row-locked atomic RPC `adjust_inventory_stock_atomic` (`adjustInventoryStockCommand`) + immutable `inventory_stock_movements` audit table + `>= 48px` accessible controls.
5. **`UI-023` (`REG-036`):** Audited and reclassified `UI_CONTROL_REGISTRY.md` honestly with runtime, API/DB, and test evidence (Caller ID, Messages SMS gateway, Insurance, etc. reclassified to `PARTIAL`; physical APK install marked `NOT VERIFIED`).
