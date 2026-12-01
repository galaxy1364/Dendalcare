# MINADENTAL / DENDALCARE — ARCHITECTURE-FIRST ENTERPRISE ROADMAP

> **Doctrine:** `ARCHITECTURE FIRST — First the Skeleton, Then the Details.`
> **Canonical Reference:** `galaxy1364/Dendalcare` · Continuity Version `055` · Verified Live Baseline **Build `401`** (`d26b0ee58efd24d7ae80b86770d9fd9494a51100`, Release ID `v4.18.0-5f5d510e81`, Workflow Run `46310549423`, APK SHA-256 `da7335539d45d5e5805c077e01ba7ec2fb10f993bbfc2f9b46506e156fb2baca`)
> **Governance:** Global Engineering Constitution · `AGENTS.md` · `GEMINI.md` · `docs/engineering/MASTER_PROTOCOL.md` · `docs/engineering/ENGINEERING_MEMORY.md` · `docs/engineering/REGRESSION_REGISTRY.md` (`REG-001`..`REG-025`) · Mandatory Monotonic Build & Live Upgrade Policy (`minadental-monotonic-release`).

---

## Verified Live Foundation Baseline — Build `401` (`d26b0ee58efd24d7ae80b86770d9fd9494a51100`)
- **Status:** `VERIFIED LIVE` (`2026-11-29T21:18:32.484Z`)
- **Automated Test Matrix:** `68/68` Standalone + `185+/185+` Production + `44/44` Chromium + `44/44` WebKit (`341+/341+` Total PASS).
- **Android Publication:** Official Release `android-v4.18.0-401` (`android-latest`), APK SHA-256 `da7335539d45d5e5805c077e01ba7ec2fb10f993bbfc2f9b46506e156fb2baca`, Certificate SHA-256 `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a` (`apksigner` v2 verified, `debug: false`).
- **Web Publication:** `45` SHA-256 verified live assets with separated unique GitHub Pages artifact preparation (`minadental-pages-<seq>-<run_id>-<run_attempt>`).
- **Physical Device Install & Data Preservation:** `NOT VERIFIED` (pending Owner physical device confirmation).

---

## Phase 1 — `GE-0036`: Ultimate Global Adaptive Shell · Design System 3.0 & Intelligent Workspace Foundation
- **Active Branch:** `feat/ge0036-intelligent-adaptive-foundation`
- **Deliverables (`GE36-001` .. `GE36-020`):**
  - [x] **`GE36-001` — 4+4 Mobile Favorites Architecture:** 4 compact QBank tiles in one row per page on standard mobile viewports (`>= 360px`) with automatic accessible `2x2` fallback under `< 360px` or `200%` large text scaling (`favorites-mobile-page-grid`).
  - [x] **`GE36-002` — 8-Service Title Alignment:** Updated `'تنظیم ۴ خدمت منتخب'` to `'تنظیم ۸ خدمت برگزیده'` in `shellMetadata.tsx`.
  - [x] **`GE36-003` & `GE36-012` — Desktop Sidebar Brand & 200% Text-Scale Resilience:** Expanded desktop `NavigationRail` (`lg:w-72`) with decoupled brand row so `'مینادنتال'` never truncates, plus `>= 48px` touch targets and wrapping in `ShellStatusBanners.tsx`.
  - [x] **`GE36-004` & `GE36-005` — 48px Minimum Touch Targets:** Upgraded `Patients`, `Finance`, `CalendarSection`, `Appointments`, `Reminders`, and `UnifiedStateView` interactive controls to `>= 48px x 48px`.
  - [x] **`GE36-006` & `GE36-007` — Clinical Typography Floor (`>= 11px`):** Eliminated `7–10px` sub-legible labels across `Patients`, `CalendarSection`, `Appointments`, and `Reminders`.
  - [x] **`GE36-008` — Keyboard & Assistive Technology Semantics:** Added `role="button"`, `tabIndex={0}`, `aria-label`, and `Enter`/`Space` keyboard handlers to all interactive row containers (`Patients`, `FinanceDebtorsTab`, `CalendarSection`, `AppointmentUnitsTimelinePanel`).
  - [x] **`GE36-009` & `GE36-010` — Neutral Clinical Avatar & Token Discipline:** Replaced gender-based pink/green avatar colors with gender-neutral clinical token surfaces.
  - [x] **`GE36-011` — Persian Unavailable-Data Display:** Replaced raw English `'N/A'` with Persian `'داده ناکافی'` across `CompactKPIGrid`, `SmartBrief`, and `ReportsPage`.
  - [x] **`GE36-013` — Verified Financial Settlement Completeness:** Distinguished `'وضعیت مالی نامشخص'`, `'فاقد صورتحساب'`, `'تسویه کامل'`, `'مانده: ... ت'`, and `'بستانکار: ... ت'` in `Patients.tsx`.
  - [x] **`GE36-014` — Authoritative Patient-to-Finance ID Routing:** Routed patient financial focus via `recordId: patient.id` (`focusedPatientId`) instead of ambiguous name-only matching.
  - [x] **`GE36-015` — Verified Notification Dispatch Outcome:** `requestDeviceNotif` and `testDeviceNotif` return verified `Promise<boolean>` permission/dispatch status before displaying user feedback.
  - [x] **`GE36-016` & `GE36-017` — Architectural Modularization (`<= 500` Lines):** Modularized `OverlayManager.tsx` (`97` lines + `src/app/overlays/*`), `Reminders.tsx` (`424` lines + `src/features/reminders/*`), and `Appointments.tsx` (`479` lines + `src/features/appointments/*`).
  - [x] **`GE36-018` — Multi-Pane Desktop Workspaces (`AdaptiveSplitView`):** Integrated `AdaptiveSplitView` supporting panes on desktop (`>= 1024px`) across `Patients` and `Appointments`.
  - [x] **`GE36-019` & `GE36-020` — Roadmap & Engineering Memory Synchronization:** Synchronized `ROADMAP.md` and `docs/engineering/*.md` to Continuity Version `055`.

---

## Upcoming Enterprise Phases (`GE-0037` .. `GE-0044`)
- **`GE-0037`:** Patient 360 Master Workspace & Longitudinal Clinical Timeline.
- **`GE-0038`:** Advanced Odontogram, Periodontal Charting & Chairside Clinical Documentation.
- **`GE-0039`:** Intelligent Scheduling, Multi-Unit Capacity & Chairside Flow Engine.
- **`GE-0040`:** Enterprise Financial Ledger, Claims, Installment & Audit Reconciliation Suite.
- **`GE-0041`:** Specialty Implant & Prosthetic Laboratory Traceability Pipeline.
- **`GE-0042`:** Smart Inventory, Sterilization Lot Tracking & Supply Chain Radar.
- **`GE-0043`:** Executive Analytics, Clinical Quality KPIs & Multi-Branch Intelligence.
- **`GE-0044`:** Multi-Platform Release Certification, Physical Device Upgrade Proof & Offline Resilience.

---

## Continuity 069 — Verified Build `415` Baseline & Active Phase: `GE-0036F — FOUNDATION CLOSURE` (`2026-12-01`)
- **Verified Published Baseline:** Version `4.18.0` · **Build `415`** (`v4.18.0-8d2adfeac7`, HEAD `9bb1949ce868815786bbbe39910a9be6e97b5d1e`) · **CI `#183`: SUCCESS** · **Deploy `#105`: SUCCESS** — **`398/398 PASS` in BOTH workflows** (`11` Catalog + `68` Standalone + `221` Production + `49` Chromium + `49` WebKit; `workers=1`, `retries=0`; official Android signing verified `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`; `47` remote web assets SHA-256 verified).
- **Permanent Pre-Push Contract:** `npm run gate:prepush -- --clean-install` on the exact final source snapshot before EVERY Push, preserving all `398` existing test identities and every newly added regression test (`ZERO` failures, flakes, crashes, unauthorized skips, test bypass, feature loss, or data loss) with independent ChatGPT approval.
- **Active Execution Phase (`GE-0036F — FOUNDATION CLOSURE`):**
  1. Preserve Build `415`.
  2. Complete actual branch protection and mandatory CI enforcement.
  3. Prevent production promotion before successful CI for the exact approved SHA.
  4. Complete mandatory clean-install enforcement.
  5. Preserve every historical regression test.
  6. Continue isolated evolutionary modular architecture.
  7. Complete the V1/V2 appointment pilot.
  8. Complete module capability catalogs and versioned public contracts.
  9. Continue comprehensive UI/UX and visual foundation auditing.
  10. Preserve all clinical, financial, and security safeguards.

