# GE-0036F.02 — Reconciled Module Capability Catalog & Data Ownership

- **Observed `main` HEAD:** `db80132a55dbcfb3277d7d944e0fa8dafe17bd8f`
- **Published Baseline Release:** Build `408` (release SHA `877900f45d1231e1a478d4736424a90ad274abfe`)
- **Machine-Validated Companion Manifest:** `docs/architecture/MODULE_MANIFEST.json`
- **Truthfulness Statement:** All table ownership and target capability entries below are **PROPOSED** architectural boundaries reconciled against the current SQL migrations, all **19 registered routes**, `routeRegistry.ts`, and `UI_CONTROL_REGISTRY.md`. Source/manifest parity is **not** live database or physical-device runtime proof. Zero existing tables or rows are renamed or deleted.

---

## Summary Matrix (19 Routes / 20 Bounded Areas)

| Bounded Area | Routes | Evidence | Anchor | Proposed Owns | Public Contracts / Ports |
|---|---|---|---|---|---|
| `dashboard` | `dashboard` | present | `src/features/dashboard/DashboardPage.tsx` | none | `dataStateContract.ts` |
| `patients` | `patients`, `patient_form` | present | `src/components/sections/Patients.tsx` | `patients` | `patientIdentityContract.ts`, `patientQuickCreatePort.ts` (`1.0.0`) |
| `appointments` | `appointments`, `appointment_form` | present | `src/components/sections/Appointments.tsx` + `AppointmentsV2PilotView.tsx` | `appointments` | `appointmentCommandService.ts`, `appointmentsApplicationPort.ts` (`2.0.0`), `useAppointmentsModuleData.ts` (`1.0.0`) |
| `calendar` | `calendar` | present | `src/components/sections/CalendarSection.tsx` | none | `appointmentCommandService.ts`, `financialOperationalCommands.ts`, `reminderCommandService.ts` |
| `treatments` | `treatments`, `treatment_form` | present | `src/components/sections/Treatments.tsx` | `treatments`, `treatment_services` | Phased clinical retention command |
| `lab` | `lab` | partial | `src/components/sections/Lab.tsx` | `lab_orders` | Phased lab command |
| `implants` | `implants` | partial | `src/components/sections/Implants.tsx` | `implants` | Phased implant lot command |
| `finance` | `finance` | partial | `src/components/sections/Finance.tsx` | `payments`, `finance_transactions`, `service_charges`, `journal_entries`, `daily_close_sessions`, `installments`, `checks`, `safteh` | `financialCommandService.ts`, `financialInstallmentCommand.ts`, `financialOperationalCommands.ts` |
| `inventory` | `inventory` | partial | `src/components/sections/Inventory.tsx` | `inventory`, `inventory_stock_movements` | `inventoryCommandService.ts` |
| `staff` | `staff` | partial | `src/components/sections/StaffSection.tsx` | `staff`, `staff_salaries`, `staff_shares` | `financialOperationalCommands.ts` (`postStaffSalaryPaymentCommand`, `reverseStaffSalaryPaymentCommand`) |
| `reminders` | `reminders` | partial | `src/components/sections/Reminders.tsx` | `reminders` | `reminderCommandService.ts`, `deviceNotifications.ts` |
| `messages` | `messages` | partial | `src/components/sections/Messages.tsx` | `messages` | Phased messaging intent/delivery port |
| `reports` | `reports` | partial | `src/features/reports/ReportsPage.tsx` | none | `dataStateContract.ts` |
| `settings` | `settings` | present | `src/components/sections/SettingsSection.tsx` | `clinic_settings`, `advertisements` | Phased settings command |
| `service_directory` | `services`, `customize_services` | present | `src/components/sections/AllServicesScreen.tsx` / `CustomizeServicesPage.tsx` | none | `routeRegistry.ts` |
| `caller_id` | overlay/embedded | partial | `src/app/overlays/CallerIdAndWorkflowOverlays.tsx` | none | `patientIdentityContract.ts` |
| `imaging` | overlay/embedded | partial | `src/components/ui/PatientGalleryModal.tsx` | none | Signed/authorized media access |
| `sterilization` | planned | planned | `planned` | none | Planned immutable sterilization cycle |
| `portal` | planned | planned | `planned` | none | Planned isolated patient auth |
| `intelligence` | planned | planned | `MinaIntelligenceFoundation` | none | Planned human-confirmed provenance |

---

## GE-0036F.02 / Continuity 070 Audit Findings Disposition (`MOD-001` .. `MOD-010`)

| ID | Priority | Disposition | Verification Evidence |
|---|---|---|---|
| **MOD-001** | P0 | **CLOSED (Local Code + Isolated SQL Prepared)** | `StaffSection.tsx` now calls `postStaffSalaryPaymentCommand` (zero split `staff_salaries.update` + `finance_transactions.insert`). Atomic SQL `post_staff_salary_payment_atomic` & `reverse_staff_salary_payment_atomic` prepared in `20261205000000_ge0036f02_atomic_salary_and_ledger_commands.sql` (**NOT applied live**). Absent RPC handled truthfully (`RPC_NOT_DEPLOYED`). |
| **MOD-002** | P0 | **CLOSED (Local Code + Isolated SQL Prepared)** | `CalendarSection.tsx` quick finance routed through `postGeneralFinanceTransactionCommand` (`post_general_ledger_transaction_atomic`), verifying RBAC, closed periods, balanced double-entry journal, idempotency, offline queue, and preserving draft on `rejected`/`unknown`. |
| **MOD-003** | P1 | **CLOSED (Local Code)** | `CalendarSection.tsx` quick reminder routed through `createReminderCommand`, explicitly separating `confirmed` / `queued` / `rejected` / `unknown` and preserving `remForm` on `rejected` or `unknown`. |
| **MOD-004** | P1 | **CLOSED (Appointments 3-Layer Pilot + Automated Boundary Gate)** | `Appointments.tsx` (V1) and `AppointmentsV2PilotView.tsx` (V2) have ZERO direct runtime `supabase` or `useRealtimeTable` imports: data access is isolated in `useAppointmentsModuleData.ts` (`1.0.0`), domain/view-model & safe reversible V1/V2 upgrade/rollback in `appointmentsApplicationPort.ts` (`2.0.0`, backward-compatible with `1.0.0`), and caller-ID patient intake routed via `patientQuickCreatePort.ts` (`1.0.0`). Enforced fail-closed by `scripts/verify-module-boundaries.mjs` in `prepush-gate.mjs`, `ci.yml`, `deploy.yml`, and `release.yml`. |
| **MOD-005** | P1 | **DOCUMENTED FOR PHASED RETENTION AUDIT** | `Treatments.tsx`, `Lab.tsx`, `Implants.tsx`, `Inventory.tsx` direct mutations cataloged in `GE0036F_MODULAR_MONOLITH_PREFLIGHT.md`; clinical archive/reversal migration requires domain owner review per entity. |
| **MOD-006** | P1 | **PARTIAL** | `reminderCommandService.ts` created for `Reminders`; `Messages.tsx` & `SettingsSection.tsx` cross-module boundaries remain cataloged for phased extraction. |
| **MOD-007** | P1 | **CLOSED** | `src/app/navigation/routeRegistry.ts` unifies all 19 routes with automated parity checks while keeping `accessControl.ts` strictly independent as authorization policy. |
| **MOD-008** | P1 | **CLOSED** | `src/navigation/urlRouter.ts` enforces strict non-sensitive allowlist (`recordId`, `subTab`, `date`, allowlisted `f_*` keys) and strips free-text `query` and PHI patterns (phone numbers, national IDs, patient names) from URL hash serialization. |
| **MOD-009** | P1 | **DOCUMENTED** | Large legacy files (`CalendarSection.tsx`, `StaffSection.tsx`, `SettingsSection.tsx`, `OperationalFormRoutes.tsx`) preserved without risky wide rewrite; cohesive split boundaries planned per domain. |
| **MOD-010** | P0 Clinical Go-Live | **BLOCKED ON LIVE DB PARITY (NO AUTO-APPLY)** | Migrations `20261204000000` and `20261205000000` are prepared and NOT applied to live Supabase. Live DB probe & migration ledger reconciliation must run in an isolated authenticated environment before clinical go-live. |
