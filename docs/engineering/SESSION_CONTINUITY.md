# MINADENTAL — SESSION CONTINUITY & HANDOFF LEDGER (`SESSION_CONTINUITY.md`)

> **Continuity Version:** `064` (Supersedes `063`)  
> **Date:** `2026-11-30`  
> **Current Checkpoint:** **`BUILD 408 VERIFIED LIVE (CI #176 + DEPLOY #98)` + `GE-0036F LIVE AUDIT & 48PX GEOMETRY POLISH IN SANDBOX`**  
> **Active Phase:** `GE-0036F — FINAL LIVE FOUNDATION ACCEPTANCE (preserving GE-0036E UI-019..UI-023 / REG-032..REG-036)`  
> **Canonical Coordination Issue:** `https://github.com/galaxy1364/Dendalcare/issues/4`

---

## 1. Verified Live Release Identity (Build `408`)

- **Canonical GitHub `main` Live Commit:** `877900f45d1231e1a478d4736424a90ad274abfe`
- **Published Build (`releaseSequence` / `versionCode`):** **`408`** (`4.18.0`, Release ID `v4.18.0-772bc130dc`)
- **APK SHA-256:** `bcd970281945e779946dc65233155bcf5f38a1116f7bcb701280a86f52cbb112` (`43,626,115` bytes, `825` ZIP entries, `5` DEX files, APK Sig v2, `isDebugSigned: false`)
- **Pinned Signing Certificate SHA-256:** `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a` (`com.aistudio.auditpro.kxmfzq`)
- **Release URLs:**
  - `https://github.com/galaxy1364/Dendalcare/releases/tag/android-v4.18.0-408`
  - `https://github.com/galaxy1364/Dendalcare/releases/tag/android-latest`
  - `https://github.com/galaxy1364/Dendalcare/releases/download/android-latest/MinaDental-android.apk`
- **Synchronized Live Web Identity (`https://galaxy1364.github.io/Dendalcare/`):** `version.json`, `release-pointer.json`, `android-release-pointer.json`, and `apk-release.json` all verified HTTP 200 at **`releaseSequence: 408`**.
- **CI `#176` (`46497314754`) & Deploy `#98` (`46497314638`):** Both `SUCCESS` including full `ubuntu-24.04` Chromium + WebKit E2E (`88` tests total across 4 spec files). Raw log archive endpoint returned `HTTP 403` without GitHub auth token; full per-job & per-step API summaries verified publicly.
- **Next Approved Deliverable Monotonic Floor:** Strictly **`>= 409`** (NO build bump and NO automatic push performed during `GE-0036F` audit).

---

## 2. Live Supabase Database Verification (`npzcweiphmyhtzxxnlov`)

Read-only/unauthenticated forensic probes against `https://npzcweiphmyhtzxxnlov.supabase.co` (zero production data mutated):
- `GET /rest/v1/patients` -> `HTTP 401` (`42501: permission denied for table patients`) — deployed & anon fail-closed.
- `GET /rest/v1/inventory` -> `HTTP 401` (`42501: permission denied for table inventory`) — deployed & anon fail-closed.
- `GET /rest/v1/inventory_stock_movements` -> **`HTTP 404 / PGRST205`** (`Could not find the table 'public.inventory_stock_movements' in the schema cache`).
- `POST /rest/v1/rpc/post_installment_payment_atomic` & `adjust_inventory_stock_atomic` -> **`HTTP 404 / PGRST202`**.
- **Honest Verdict:** Migration `supabase/migrations/20261204000000_ge0036e_atomic_installment_and_inventory_rpcs.sql` is **NOT YET DEPLOYED** to live Supabase `npzcweiphmyhtzxxnlov`. Live synthetic RPC concurrency/idempotency/rollback execution against live Supabase is **`BLOCKED (NOT DEPLOYED + NO AUTHENTICATED DB CREDENTIALS IN SANDBOX)`** pending authorized owner DB migration apply.

---

## 3. E2E Test Coverage Reconciliation (`88` Full Baseline vs. Historical `28` Report)

`./node_modules/.bin/playwright test --list` confirms **88 total tests across 4 files** (`44` Chromium + `44` WebKit). ZERO historical tests deleted, excluded, or weakened (and reconciled against the historical `28` Chromium-only miscount from GE-0036D):

| Spec File | Tests / Browser | Chromium | WebKit | Combined |
|---|---:|---:|---:|---:|
| `tests/e2e/ge0029-stabilization.spec.ts` | 8 | 8 | 8 | 16 |
| `tests/e2e/ge0035-adaptive-shell.spec.ts` | 4 | 4 | 4 | 8 |
| `tests/e2e/p0-enterprise-foundation.spec.ts` | 7 | 7 | 7 | 14 |
| `tests/e2e/release-gate.spec.ts` | 25 | 25 | 25 | 50 |
| **TOTAL** | **44** | **44** | **44** | **88** |

---

## 4. Explicit Truth Table (`GATE A` / `GATE B` / `GATE C` — `GE-0036E` & `GE-0036F`)

| Verification Gate | Status | Details / Next Owner |
|---|---|---|
| **GATE A — Developer** (`sync:version:check`, `verify-repo-hygiene`, `typecheck`, `npm test`) | **`PASS`** | Zero TypeScript errors; all standalone + production tests PASS; repo hygiene clean (`.cache/` absent) |
| **GATE B — Clean Production** (`npm run build && npm run verify:assets`, Android `compile_applet`) | **`PASS`** | 52/52 local asset URLs HTTP 200 across `dist`, `gh-pages-dist`, `android-www`; Android APK build succeeds |
| **GATE C — Real User (Chromium Real Browser E2E + Live UI/UX Walkthrough)** | **`PASS (44/44)`** | All 44 Chromium tests + `artifacts-ge0036f/` multi-viewport screenshots + `.webm` real-user interaction videos verified |
| **GATE C — Real User (WebKit Real Browser E2E)** | **`PASS ON CI #176 / DEPLOY #98 (Build #408)` · `BLOCKED IN SANDBOX`** | Runs on `ubuntu-24.04` GitHub Actions (`CI #176` & `Deploy #98` GREEN); local sandbox lacks GTK-4/WebKit libs |
| **Live Supabase Atomic RPC Deployment (`20261204000000`)** | **`NOT DEPLOYED / BLOCKED`** | Live DB probe confirmed `PGRST205`/`PGRST202` on `npzcweiphmyhtzxxnlov`; owner must apply migration & run synthetic SQL verification |
| **Physical Android Device Install & Upgrade (`Build #408` / Next `>= #409`)** | **`NOT VERIFIED` (`PENDING OWNER`)** | Requires physical Android device confirmation & independent ChatGPT approval before any next release |

---

## 5. `GE-0036F` Surgical UI/UX Geometry Fixes (No Unnecessary Redesign)

Based on live 19-route Build `#408` geometry inspection (`390px`, `320px+200%`, `768px`, `1440px`), the following real touch-target & compactness defects were surgically fixed while preserving the validated Build `#408` foundation:
1. `SmartBrief.tsx`: Tightened padding (`p-2 sm:p-2.5`, `mt-1.5`) to stay within `<= 128px` compact target on `390px` mobile while raising `smart_brief_insight_btn` and 3 KPI buttons to `min-h-[48px]`.
2. `ModuleChipPager.tsx`: Upgraded search toggle, filter chips, prev/next buttons, and pagination dot hit targets to `>= 48px` with `aria-current`.
3. `StaffSection.tsx`: Upgraded add staff button (`staff_add_button`) from `36×36px` to `48×48px` with explicit `aria-label`.
4. `Messages.tsx`: Upgraded `messages_search_toggle`, filter chips, and `messages_compose_btn` from `28–36px` to `>= 48px`.
5. `ReportsPage.tsx`: Upgraded refresh button (`40px`) and `huddle_day_*` tabs (`32px`) to `>= 48px`.
6. `SettingsSection.tsx`: Upgraded `branch_switch_*` (`30.5px`), `manual_check_and_install_update_btn` (`36px`), `native_store_update_btn`, `مدیریت تعاریف` (`28px`), `settings_open_install_modal_btn` (`28px`), and `settings_download_apk_btn` to `min-h-[48px]`.
7. `AllServicesScreen.tsx`: Upgraded `services_search_input` height from `16px` to `min-h-[48px]` with explicit `aria-label`.
8. `JalaliDatePicker.tsx`: Upgraded date trigger (`42px`) & footer buttons to `min-h-[48px]` and added explicit `type="button"` / `aria-label` to calendar controls.
9. `Inventory.tsx`: Upgraded horizontal filter chips (`30px`) and clear-search control to `>= 48px`.
