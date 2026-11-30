# MINADENTAL — GE-0036F.01 MODULAR MONOLITH PREFLIGHT ARCHITECTURE

> **Document ID:** `GE-0036F.01 / TASK-04`  
> **Strategy:** `MINADENTAL NEXT — Modular Monolith with Versioned Public Contracts`  
> **Base Checkpoint:** Build `408` (`877900f45d1231e1a478d4736424a90ad274abfe`; live GitHub `main` inspected at `db80132a55dbcfb3277d7d944e0fa8dafe17bd8f`)  
> **Policy:** Zero premature wide rewrites. Zero unnecessary database schema changes. Zero feature loss. Non-destructive in-place data preservation.

---

## 1. Executive Summary & Target Architectural Style

MinaDental currently operates as a feature-rich React + TypeScript + Vite PWA embedded inside an Android WebView shell (`app/src/main/java/com/example/ui/DentalCareWebView.kt`) backed by Supabase PostgreSQL (RLS + SECURITY INVOKER/DEFINER atomic RPCs).

To safely evolve into **MinaDental Next** without breaking clinical workflows, offline queues, or verified Build `#408` UX, the platform adopts a **Modular Monolith with Versioned Public Contracts**:

1. **Bounded Domain Modules** own their invariants, pure calculations, command services, and data adapters.
2. **Versioned Public Contracts (`v1` / `v2`)** are the ONLY legal cross-module import surface (`src/features/<domain>/*Contract.ts` and `src/lib/*Contract.ts`).
3. **UI Components (`src/components/sections/*`, `src/features/*/views`)** become thin presentation layers that NEVER issue direct `supabase.from(...)` / `supabase.rpc(...)` calls or invent local ad-hoc validation rules.
4. **Zero Premature Microservices / Zero Premature Schema Churn:** Existing PostgreSQL tables, RLS policies, and `localStorage` / encrypted IndexedDB vault keys remain intact; upgrades use additive, reversible, in-place migrations.

---

## 2. Canonical Module Inventory & Data Ownership Matrix

| Bounded Domain Module | Current Source Locations | Authoritative Database Tables / RPCs | Local Persistence Keys Owned | Target Public Contract |
|---|---|---|---|---|
| **1. Shell, Navigation & Routing** | `src/app/AppShell.tsx`, `src/app/shell/*`, `src/navigation/*`, `src/lib/navigationStack.ts`, `src/lib/sections.ts` | None (pure client state) | `minadental_home_services_v3`, `minadental_nav_stack_*` | `NavigationRouteContract v1` |
| **2. Authentication, Tenant & Branch** | `src/services/authentication/authService.ts`, `src/services/permissions/accessControl.ts`, `src/app/providers/AuthProvider.tsx` | `clinic_memberships`, `branches`, Supabase Auth JWT | `minadental_active_branch_id`, `minadental_active_user` | `AuthScopeContract v1` |
| **3. Data Access & Data State** | `src/lib/useRealtimeTable.ts`, `src/lib/dataStateContract.ts`, `src/lib/supabaseGuardian.ts`, `src/lib/dataVault.ts`, `src/services/realtime/realtimeHub.ts` | All tenant-scoped tables (read + realtime subscriptions) | Encrypted IndexedDB vault (`MinaDentalVault`), scoped non-sensitive cache | `DataStateContract v1.0.0` *(Implemented in GE-0036F.01)* |
| **4. Patient Identity & Clinical Record** | `src/components/sections/Patients.tsx`, `src/features/patients/*`, `src/features/clinical-record/*`, `src/features/clinical-journey/*` | `patients`, `patient_documents`, `consents` | None (PHI never stored unencrypted in `localStorage`) | `PatientIdentityContract v1.0.0` *(Implemented in GE-0036F.01)* |
| **5. Scheduling & Appointments** | `src/components/sections/Appointments.tsx`, `src/components/sections/AppointmentForm.tsx`, `src/components/sections/CalendarSection.tsx`, `src/features/appointments/*`, `src/lib/appointments.ts` | `appointments` | Offline mutation queue (`appointments`) | `AppointmentCommandContract v1` |
| **6. Clinical Treatments & Dental Chart** | `src/components/sections/Treatments.tsx`, `src/components/ui/PalmerChart.tsx`, `src/features/treatments/treatmentServices.ts`, `src/features/patients/PatientClinicalTabs.tsx` | `treatments`, `treatment_items`, `dental_charts` | Offline mutation queue (`treatments`) | `TreatmentDomainContract v1` |
| **7. Specialty Clinical (Lab & Implants)** | `src/components/sections/Lab.tsx`, `src/components/sections/Implants.tsx`, `src/features/patients/PatientSpecialtyTabs.tsx` | `lab_orders`, `implants` | Offline mutation queue (`lab_orders`, `implants`) | `SpecialtyClinicalContract v1` |
| **8. Financial Ledger & Atomic Settlement** | `src/components/sections/Finance.tsx`, `src/components/sections/PersonalFinance.tsx`, `src/features/finance/*` | `payments`, `installments`, `checks`, `safteh`, `finance_transactions`, RPC `post_installment_payment_atomic` | Offline finance command queue (`idempotencyKey` preserved) | `FinancialLedgerContract v1` |
| **9. Inventory & Supply Chain** | `src/components/sections/Inventory.tsx`, `src/features/inventory/inventoryCommandService.ts` | `inventory`, `inventory_stock_movements`, RPC `adjust_inventory_stock_atomic` | Offline inventory queue | `InventoryCommandContract v1` |
| **10. Reminders, Alerts & Notification Privacy** | `src/components/sections/Reminders.tsx`, `src/lib/deviceNotifications.ts`, `src/lib/smartReminderEngine.ts`, `public/sw.js` | `reminders` | `minadental_zero_loss_notif_ledger_v1` (`schemaVersion: 2` PHI-free), `minadental_device_notifications_enabled`, `minadental_device_notif_sent_tags_v1` | `NotificationPrivacyContract v2.0.0` *(Implemented in GE-0036F.01)* |
| **11. Staff, Payroll & Clinic Settings** | `src/components/sections/StaffSection.tsx`, `src/components/sections/SettingsSection.tsx`, `src/lib/clinicDefinitions.ts` | `staff`, `clinic_settings`, `branches` | Appearance & haptics preferences | `ClinicConfigContract v1` |
| **12. Messaging & Communications** | `src/components/sections/Messages.tsx`, `src/app/overlays/CallerIdAndWorkflowOverlays.tsx` | `messages` | None | `CommunicationsContract v1` |
| **13. Executive Dashboard & Reports** | `src/features/dashboard/*`, `src/features/reports/*`, `src/services/intelligence/clinicIntelligence.ts` | Read-only aggregations + RPC `get_clinic_dashboard_summary` | None | `DashboardMetricsContract v1` |
| **14. OTA Updates & Native Android Shell** | `src/services/updates/*`, `public/sw.js`, `app/src/main/java/com/example/ui/DentalCareWebView.kt` | Static GitHub Pages pointers (`release-pointer.json`, `android-release-pointer.json`, `version.json`) | `minadental_update_ledger_*` | `UpdateCoordinatorContract v1` |

---

## 3. Route & Navigation Responsibility Audit (Single Source of Truth)

Four files currently participate in routing & navigation; their boundaries MUST remain strictly separated with zero duplicate route tables:

| File | Current Responsibility | Invariant / Preflight Rule |
|---|---|---|
| `src/lib/sections.ts` | Defines `SectionId` metadata (icon, color, Persian label, category) for clinical/operational modules | **Metadata only** — must NOT import UI views or Supabase. |
| `src/lib/navigationStack.ts` | Defines `AppRouteId`, backstack state transitions, and persisted Home favorites (`MAX_SELECTED_HOME_SERVICES = 8`, `v2 -> v3` migration) | **State machine only** — owns home favorite cap & stack history; no direct DOM manipulation. |
| `src/navigation/urlRouter.ts` | Canonical registry `ALL_APP_ROUTES` (19 routes) + bidirectional `#/<route>` hash URL serialization/parsing | **Single URL Route Source of Truth** — all deep links and E2E route checks derive from `ALL_APP_ROUTES`. |
| `src/app/shell/shellMetadata.tsx` | Maps `AppRouteId` -> contextual header label, subtitle, and contextual module actions rendered inside `ShellModuleHeader` (`<main>`) | **Shell presentation contract** — global Top Dock stays strictly `مینادنتال` + live Jalali date; contextual titles live inside `<main>`. |

---

## 4. Direct UI-to-Supabase Coupling Audit (26 Files Inventoried)

Static audit (`grep -rnE 'supabase\.(from|rpc)\(' src`) identified **26 source files** issuing direct database calls. Below is the exact inventory, call count, risk classification, and target domain command owner for phased extraction:

### Tier 1 — High-Priority Extraction (Clinical & Financial Mutations — `GE-0036F.02`)

| File | Direct Calls | Operations | Target Domain Service |
|---|---:|---|---|
| `src/features/patients/PatientSpecialtyTabs.tsx` | 9 | `lab_orders` / `implants` CRUD | `specialtyClinicalCommandService.ts` |
| `src/features/patients/PatientFinanceAndSpecialtyTabs.tsx` | 6 | `checks` / `safteh` / `payments` mutations | `financialCommandService.ts` |
| `src/components/sections/Reminders.tsx` | 6 | `reminders` insert/update/delete | `reminderCommandService.ts` |
| `src/features/finance/FinanceInstrumentsTabs.tsx` | 3 | `checks` / `safteh` / `installments` updates | `financialCommandService.ts` |
| `src/features/finance/FinanceInstallmentsTab.tsx` | 3 | `installments` creation & status updates | `financialCommandService.ts` |
| `src/features/finance/FinanceDebtorsTab.tsx` | 3 | `reminders` auto-generation inserts | `reminderCommandService.ts` |
| `src/components/sections/Patients.tsx` | 2 | `patients` insert / update | `patientCommandService.ts` |
| `src/components/sections/Appointments.tsx` | 1 | Quick new patient insert from Caller ID | `patientCommandService.ts` |
| `src/app/overlays/CallerIdAndWorkflowOverlays.tsx` | 1 | Quick new patient insert from Caller ID overlay | `patientCommandService.ts` |
| `src/features/finance/FinanceTransactionsAndCloseTab.tsx` | 1 | `finance_transactions` insert | `financialCommandService.ts` |
| `src/features/finance/FinanceDoctorShareTab.tsx` | 1 | Doctor settlement `finance_transactions` insert | `financialCommandService.ts` |

### Tier 2 — Medium-Priority Extraction (Operational Modules — `GE-0036F.03`)

| File | Direct Calls | Operations | Target Domain Service |
|---|---:|---|---|
| `src/components/sections/StaffSection.tsx` | 11 | `staff` CRUD & payroll entries | `staffCommandService.ts` |
| `src/components/sections/SettingsSection.tsx` | 6 | `clinic_settings` & `branches` updates | `clinicConfigService.ts` |
| `src/components/sections/Messages.tsx` | 5 | `messages` insert/read/delete | `communicationsCommandService.ts` |
| `src/components/sections/Lab.tsx` | 4 | `lab_orders` CRUD | `specialtyClinicalCommandService.ts` |
| `src/components/sections/Implants.tsx` | 4 | `implants` CRUD | `specialtyClinicalCommandService.ts` |
| `src/components/sections/Inventory.tsx` | 3 | `inventory` create/update/delete (stock delta already atomic via RPC!) | `inventoryCommandService.ts` |
| `src/features/patients/PatientClinicalTabs.tsx` | 2 | `patients` / clinical notes updates | `patientCommandService.ts` |
| `src/app/shell/OperationalFormRoutes.tsx` | 2 | Form route direct writes | Domain command services |
| `src/components/sections/CalendarSection.tsx` | 2 | `appointments` quick mutations | `appointmentCommandService.ts` |
| `src/components/sections/Treatments.tsx` | 1 | `treatments` update | `treatmentServices.ts` |
| `src/components/ui/PalmerChart.tsx` | 1 | Dental chart tooth record save | `treatmentServices.ts` |

### Tier 3 — Authorized Infrastructure & Domain Services (Keep as Approved Data Layer)

| File | Direct Calls | Role |
|---|---:|---|
| `src/features/treatments/treatmentServices.ts` | 5 | Already an isolated domain service (retain & version contract). |
| `src/lib/supabaseGuardian.ts` | 1 | Infrastructure mutation guardian & offline replay engine. |
| `src/lib/smartReminderEngine.ts` | 1 | Smart reminder sync engine. |
| `src/lib/dataVault.ts` | 1 | Encrypted local vault synchronization. |
| `src/lib/cloudSyncEngine.ts` | 1 | Realtime broadcast & cloud sync coordination. |

---

## 5. Versioned Public Contracts Established in `GE-0036F.01`

### 5.1 `NotificationPrivacyContract` (`v2.0.0` — `src/lib/deviceNotifications.ts`)
- **Public Surface Rule:** `sendRealDeviceNotification` ALWAYS uses `buildSafePublicNotificationPayload({ category, domain, urgent, systemEvent })` — caller-supplied patient titles/bodies or `redactPhi: false` can NEVER reach `ServiceWorkerRegistration.showNotification` or `window.Notification`.
- **Opaque Tag Rule:** OS notification tags are hashed into opaque `minadental-<category>-<fnv1a8>` identifiers so even tag strings cannot embed PII.
- **Zero-Loss Ledger Migration (`v1 -> v2`):** `migrateZeroLossLedgerPrivacy()` executes automatically and non-destructively on load, preserving 100% of `alertId`, `status` (`acknowledged` / `snoozed` / `unacknowledged`), `snoozeUntil`, `acknowledgedAt`, `firstSeenAt`, `lastSurfacedAt`, `dueDate`, and `osDispatched` while stripping legacy `patientName`, `patientPhone`, `amount`, and raw patient `title`/`subtitle` in-place.
- **Native Android Boundary (`DentalCareWebView.kt`):** Verified zero native `NotificationManager` / lock-screen PHI posting; `AndroidBridge` exposes only `performHaptic` and `getNativeAppInfo` gated by `isTrustedMainFrameOrigin`.

### 5.2 `PatientIdentityContract` (`v1.0.0` — `src/features/patients/patientIdentityContract.ts`)
- **Digit & Country-Code Normalization:** `normalizeDigitsToAscii()` + `normalizeIranianPhone()` standardize Persian (`۰-۹`), Arabic (`٠-٩`), English (`0-9`), directional marks, separators, and `+98` / `0098` / `98` prefixes to canonical `09xxxxxxxxx` / `0[1-8]xxxxxxxxx` / 8-digit local landline format.
- **Incomplete Phone Guard:** `isCompletePhoneForLookup()` strictly rejects partial prefixes (e.g., `0912`, `۰۹۱۲۳۴۵`).
- **Zero Auto-Selection & Shared-Phone Disambiguation:** `resolvePatientPhoneCandidates()` ALWAYS returns `autoSelectedPatient: null` and `requiresExplicitConfirmation: true`. Shared family/household numbers return `ambiguous_shared_phone` with all matching candidates and require manual candidate selection + explicit independent identity confirmation (`formatIndependentIdentityVerifier`: National ID / File Number / Birth Date) before booking or opening a clinical record.

### 5.3 `DataStateContract` (`v1.0.0` — `src/lib/dataStateContract.ts`)
- **7 Canonical States:** `mapTableStatusToDataState()` maps granular `TableDataStatus` + `isStale` cleanly onto `loading`, `empty`, `ready`, `partial`, `unauthorized`, `offline`, and `error`.
- **Fail-Closed Metric & Empty Guards:**
  - `isDataAccessibleForMetrics(status, isStale)` returns `true` ONLY for non-stale `ready` or `empty`.
  - `shouldRenderTrueEmptyState(status, itemCount, isStale)` returns `true` ONLY when `itemCount === 0` and data is genuinely `empty` or `ready` (non-stale).
  - `combineTableStatuses(statuses)` aggregates composite views fail-closed (`migration_required > unauthorized > locked_offline > error > timeout > offline > partial > loading > ready > empty`).
- **Zero Misleading Zeros / False Settlement:** Enforced across `DashboardPage`/`SmartBrief`, `Appointments`, `Patients`, and `Finance`/`FinanceDebtorsTab`/`FinanceDebtorsSummaryCard`.

---

## 6. Incremental Phased Roadmap (No Premature Rewrite)

| Phase | Scope | Database Schema Impact | Risk Level |
|---|---|---|---|
| **GE-0036F.01 (Current)** | Notification Privacy (`v2.0.0`), Patient Identity Contract (`v1.0.0`), Data State Contract (`v1.0.0`), Modular Monolith Preflight | **ZERO schema changes** | Low (pure additive contracts + UI guards) |
| **GE-0036F.02** | Extract Tier 1 clinical/financial UI Supabase calls into `patientCommandService`, `reminderCommandService`, `specialtyClinicalCommandService`, `financialCommandService` | **ZERO schema changes** (uses existing tables + atomic RPCs once owner applies `20261204000000`) | Low–Medium |
| **GE-0036F.03** | Extract Tier 2 operational UI Supabase calls (`Staff`, `Settings`, `Messages`, `Lab`, `Implants`, `Calendar`) behind typed repositories + add ESLint `no-restricted-imports` rule blocking `@/lib/supabase` direct `.from()` in `src/components/sections/*` | **ZERO schema changes** | Low |
| **GE-0036F.04** | Apply remaining `DataStateContract` banners/guards to secondary sections (`Lab`, `Implants`, `Inventory`, `Messages`, `Staff`, `Treatments`) + unify shared pagination hooks | **ZERO schema changes** | Low |

---

## 7. Data Preservation & Rollback Plan

### 7.1 Zero-Loss Data Preservation Guarantees
1. **Notification Ledger (`minadental_zero_loss_notif_ledger_v1`):** Migrated in-place (`v1 -> v2`) without clearing storage keys. Every existing `acknowledged`, `snoozed` (including `snoozeUntil`), and `unacknowledged` entry survives reload and upgrade.
2. **Offline Queues & Encrypted Vault:** Untouched in `GE-0036F.01`; no IndexedDB store or offline mutation queue format changed.
3. **Database Tables & RLS:** Zero DDL/DML changes executed; zero production records touched.
4. **Build & Signing Identity:** `versionCode` / `releaseSequence`, `com.aistudio.auditpro.kxmfzq`, and pinned certificate `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a` remain untouched.

### 7.2 Instant Deterministic Rollback Procedure
Because `GE-0036F.01` introduces **zero database migrations** and preserves the `minadental_zero_loss_notif_ledger_v1` JSON map shape (only upgrading `title`/`subtitle` to generic strings and adding optional `schemaVersion: 2`), rolling back to Build `#408` (`877900f45d1231e1a478d4736424a90ad274abfe`) requires:
1. Checking out / reverting the `GE-0036F.01` commit on the approved branch (no `git push --force`, no history rewrite).
2. Legacy `v1` code safely reads `v2` ledger entries without throwing (all required `ZeroLossLedgerEntry` fields remain present with valid types).
3. No database down-migration or user localStorage wipe is required.
