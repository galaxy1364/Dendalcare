# MINADENTAL — FEATURE RECOVERY & MODULE COMPLETENESS REGISTRY (`GE-0036` · CONTINUITY 060 · ZERO FEATURE LOSS)

**Authority:** ChatGPT — Independent Lead Engineer & Technical Release Authority  
**Execution Engine:** Google AI Studio Build (`GE-0036 — Triple Verification, Zero Feature Loss & Complete Module Development`)  
**Verified Production Baseline:** `4.18.0` Build `401` (`d26b0ee58efd24d7ae80b86770d9fd9494a51100`, Release ID `v4.18.0-5f5d510e81`, Workflow `46310549423`, `341/341` PASS)  
**Recovered Build Failure Reference:** `a539c86555b3c3cd7a27e6d216a74aa1326858e4` (`CI #171` / `Deploy #93` `TS2345` in `Reminders.tsx:128` -> **RESOLVED & VERIFIED**)

---

## 1. Historical Branch & PR Comparison (`PR16`, `PR17`, `PR18` vs. Current Source)

Per **GE-0036 Section 14 (`ZERO FEATURE LOSS`)**, historical capabilities from `PR16`, `PR17`, and `PR18` were audited against current source and selectively restored or preserved **without** blind branch merging, preserving all later security, cryptographic Vault (`GE-0029`..`GE-0034`), monotonic release (`GE-0008`/`GE-0035`), and Design System 3.0 fixes.

> **Section 03 & Section 14 Supersession Notice (`Mina Living Tooth`):** The new mascot brand contract (`Mina Living Tooth` — single premium pearl-enamel anatomical tooth silhouette, `data-mascot-contract="mina-living-tooth"`, `data-mascot-limbless="true"`, **STRICT: NO ARMS, NO HANDS, NO LEGS, NO HUMAN BODY, NO CLOTHING, NO EXTERNAL FRAME**) **supersedes all old arm and hand requirements** from `PR18` while preserving all 7 deterministic emotional states (`neutral`, `happy`, `concerned`, `sad`, `thinking`, `celebrating`, `offline`, defaulting to `neutral` until verified data readiness) and independent facial animation (eyes, blinking, eye direction, subtle brows, mouth, facial expression, crystal teardrop, celebration sparkles, gentle breathing, whole-tooth motion, and subtle touch reaction).

| Feature ID | Historical Origin | Capability Description | Current Source Location | Traceability (`Source / Reviewed Diff / Regression Test / Production Build / Runtime / Signed Artifact / Installed App`) |
| :--- | :--- | :--- | :--- | :--- |
| **FR-001** | **PR16** (Adaptive Shell & QBank Foundation) | Persian RTL Mobile QBank Layout, 4+1 `FloatingDock`, `NavigationRail` (`lg:w-72` with non-truncating `'مینادنتال'`), `AdaptiveTopBar`, and Dynamic Aurora Background. | `src/app/AppShell.tsx`, `src/navigation/FloatingDock.tsx`, `src/navigation/NavigationRail.tsx`, `src/app/shell/AdaptiveTopBar.tsx` | **Source:** VERIFIED · **Diff:** REVIEWED · **Test:** `GE-0035` / `GE-0036` · **Build:** VERIFIED · **Runtime:** VERIFIED (`44/44` Chromium) · **Signed Artifact:** VERIFIED (Build 401) · **Installed App:** NOT VERIFIED |
| **FR-002** | **PR16 / GE-0035 / GE-0036** | 8 Compact Favorite Modules (`4+4` RTL horizontal scroll-snap pager on mobile `>=360px` with 4 compact notched tiles per row and accessible `2x2` fallback under `<360px` / `200%` text scaling; multi-column grid on tablet/desktop; non-drag step reorder + `'شخصی‌سازی ۸ خدمت برگزیده'`). | `src/features/dashboard/DashboardPage.tsx`, `src/components/ui/QBankTile.tsx`, `src/components/sections/CustomizeServicesPage.tsx`, `src/index.css` | **Source:** VERIFIED · **Diff:** REVIEWED · **Test:** `GE-0036 #6` + E2E · **Build:** VERIFIED · **Runtime:** VERIFIED · **Signed Artifact:** PENDING NEW BUILD (`>=402`) · **Installed App:** NOT VERIFIED |
| **FR-003** | **PR17** (Clinical & Financial Integrity + Multi-Pane Workspaces) | 9-Stage Clinical Patient Journey, 4-State Allergy Gate, ISO 3950 / Palmer Odontogram, Versioned Consent Lifecycle, IRR_TOMAN Financial Ledger, Guarantee Isolation (Checks/Safteh), and Desktop `AdaptiveSplitView` Multi-Pane Workspaces. | `src/components/sections/Patients.tsx`, `src/components/sections/Appointments.tsx`, `src/components/sections/Finance.tsx`, `src/design-system/primitives/AdaptiveLayout.tsx` | **Source:** VERIFIED · **Diff:** REVIEWED · **Test:** `V14`/`V15`/`V16`/`GE-0036` · **Build:** VERIFIED · **Runtime:** VERIFIED · **Signed Artifact:** VERIFIED (Build 401) · **Installed App:** NOT VERIFIED |
| **FR-004** | **PR17 / GE-0036** | Truthful Financial Readiness, Authoritative `recordId` Patient-to-Finance Routing, and Unified `financialCommandService` across Finance, Patients 360, and Reminders (`'وضعیت مالی نامشخص'` when incomplete; `'داده تحلیلی در دسترس نیست'` instead of `'N/A'`). | `src/components/sections/Patients.tsx`, `src/components/sections/Reminders.tsx`, `src/features/finance/financialCommandService.ts`, `src/lib/supabaseGuardian.ts` | **Source:** VERIFIED · **Diff:** REVIEWED · **Test:** `GE-0036 #6` / `GE-0036B #7` · **Build:** VERIFIED · **Runtime:** VERIFIED · **Signed Artifact:** PENDING NEW BUILD (`>=402`) · **Installed App:** NOT VERIFIED |
| **FR-005** | **PR18 -> Section 03 Final Brand Contract (`Mina Living Tooth`)** | Single premium pearl-enamel anatomical tooth silhouette (`data-mascot-contract="mina-living-tooth"`, `data-mascot-limbless="true"`, `data-mascot-frameless="true"`). **STRICT: NO ARMS, NO HANDS, NO LEGS, NO HUMAN BODY.** 7 emotional states (`neutral`, `happy`, `concerned`, `sad`, `thinking`, `celebrating`, `offline`, default `neutral`) with independent eyes, blinking, eye direction, subtle brows, mouth, facial expression, crystal teardrop, celebration sparkles, gentle breathing, whole-tooth motion, and touch reaction. | `src/components/ui/MascotTooth.tsx`, `src/app/providers/NotificationReadModel.ts`, `src/index.css`, `src/next/showcase/MinaDentalNextComponentLab.tsx` | **Source:** VERIFIED · **Diff:** REVIEWED · **Test:** `GE-0036B #7` + Component Lab · **Build:** VERIFIED · **Runtime:** VERIFIED · **Signed Artifact:** PENDING NEW BUILD (`>=402`) · **Installed App:** NOT VERIFIED |
| **FR-006** | **GE-0029 .. GE-0034** (Cryptographic Clinical Draft Vault) | Non-extractable `AES-GCM-256` IndexedDB clinical draft encryption (`clinicalDraftVault.ts`), AAD tenant/branch/user/patient/sessionId binding, fail-closed dual-storage revocation fence (Cookie + CacheStorage + BroadcastChannel), zero plaintext PHI in Web Storage. | `src/platform/clinicalDraftVault.ts`, `src/design-system/primitives/FormEngine.tsx` | **Source:** VERIFIED · **Diff:** REVIEWED · **Test:** `P0-GE0029`..`P0-GE0034` · **Build:** VERIFIED · **Runtime:** VERIFIED · **Signed Artifact:** VERIFIED (Build 401) · **Installed App:** NOT VERIFIED |
| **FR-007** | **GE-0006 .. GE-0035** (Monotonic Release & Signed OTA) | Strictly monotonic sequence allocator (`scripts/ci-release-gate.mjs`), shared concurrency `"minadental-monotonic-release"`, unique GitHub Pages artifact resilience, ECDSA P-256 manifest verification, and preserved Android signing identity (`bc16ca1f...3bc71a`, `com.aistudio.auditpro.kxmfzq`). | `scripts/ci-release-gate.mjs`, `scripts/verify-apk-artifact.mjs`, `.github/workflows/deploy.yml`, `app/build.gradle.kts` | **Source:** VERIFIED · **Diff:** REVIEWED · **Test:** `V8` / `GE-0008` · **Build:** VERIFIED · **Runtime:** VERIFIED · **Signed Artifact:** VERIFIED (Build 401) · **Installed App:** NOT VERIFIED |

---

## 2. Complete 19-Route Inventory (`Section 07 — MODULE COMPLETENESS INVENTORY`)

Classification Legend: `IMPLEMENTED` · `PARTIAL` · `MISSING` · `BROKEN` · `NOT VERIFIED` · `NOT APPLICABLE`

| # | Route ID (`SectionId`) | Persian Label | Primary Component | Adaptive Layout / Multi-Pane Support | RBAC & Mutation Guard | Status |
| :---: | :--- | :--- | :--- | :--- | :--- | :---: |
| 1 | `dashboard` | داشبورد | `src/features/dashboard/DashboardPage.tsx` | Bento Dashboard, `PriorityAction`, `SmartBrief`, `4+4` Favorites, `OperationalWorkspace`, `MinaDentalNextComponentLab` (`?next_lab=1`) | Verified Tenant/Membership Guard | **IMPLEMENTED** |
| 2 | `appointments` | نوبت‌دهی | `src/components/sections/Appointments.tsx` (`<= 444` lines) | Desktop `AdaptiveSplitView` (Queue + Chair/Inspector Supporting Pane) | `saveAppointmentCommand` (`book_or_update_appointment_v14`) | **IMPLEMENTED** |
| 3 | `calendar` | تقویم فارسی | `src/components/sections/CalendarSection.tsx` | Jalali Month/Week/Day Calendar Grid + Doctor/Unit Filters + Closed-Day Capacity = `0` | Guarded Supabase + Jalali Engine | **IMPLEMENTED** |
| 4 | `patients` | بیماران | `src/components/sections/Patients.tsx` (`<= 497` lines) | Desktop `AdaptiveSplitView` + Patient 360 Sheet (Clinical, Finance, Specialty, Gallery, Timeline) | Truthful Financial Readiness + `recordId` Finance Routing | **IMPLEMENTED** |
| 5 | `treatments` | درمان‌ها | `src/components/sections/Treatments.tsx` | Treatment Records, Tariff Catalog, ISO 3950 FDI / Palmer Odontogram & Encounter Linkage | Guarded Supabase + Price-Lock RBAC | **IMPLEMENTED** |
| 6 | `finance` | مالی | `src/components/sections/Finance.tsx` | 7 Sub-Tabs: Transactions/Day-Close, Debtors/Aging, Installments, Checks, Safteh, Doctor Shares, Tariffs | Unified `financialCommandService.ts` (`post_patient_payment_v16`) | **IMPLEMENTED** |
| 7 | `reminders` | یادآوری | `src/components/sections/Reminders.tsx` (`<= 395` lines) | Desktop `AdaptiveSplitView` (Live Smart Radar + Stored Reminders + Rules Engine + SMS Composer) | `getMutationOutcome` (`TS2345` fixed) + `financialCommandService` | **IMPLEMENTED** |
| 8 | `lab` | لابراتوار | `src/components/sections/Lab.tsx` | Prosthetic/Lab Order Lifecycle (`ordered -> in_progress -> try_in -> received -> delivered`) + Direct Cost Linkage | Guarded Supabase + Zero-Delete Archive | **IMPLEMENTED** |
| 9 | `implants` | ایمپلنت | `src/components/sections/Implants.tsx` | 4-Stage Surgical & Prosthetic Timeline (`implant_placement -> osseointegration -> abutment -> crown`) | Guarded Supabase + Zero-Delete Archive | **IMPLEMENTED** |
| 10 | `inventory` | انبار | `src/components/sections/Inventory.tsx` | Stock Levels, Minimum Threshold Radar, Expiry Alerts, Category & Unit Tracking | Guarded Supabase + Offline Write-Ahead Queue | **IMPLEMENTED** |
| 11 | `staff` | پرسنل | `src/components/sections/StaffSection.tsx` | Doctors, Assistants, Secretaries, Shifts, Salaries, and Commission Share Definitions | Manager-Only RBAC Shield | **IMPLEMENTED** |
| 12 | `reports` | گزارش‌ها | `src/components/sections/ReportsPage.tsx` | Realized Accrual vs. Cash-Flow Analytics, Clinical Volume, and CSV/Print Exports | Manager/Authorized Analytics Guard | **IMPLEMENTED** |
| 13 | `messages` | پیام‌ها | `src/components/sections/Messages.tsx` | Internal Clinic Messaging, Templates & Patient Communication Log (honest app-open vs. delivery state) | Guarded Supabase | **IMPLEMENTED** |
| 14 | `settings` | تنظیمات | `src/components/sections/SettingsSection.tsx` | Account, Security, RBAC, Appearance (Light/Dark/High-Contrast/200% Scale), Branches, Backup Vault, OTA Update | Preserves User-Configured Clinic/Physician Identity | **IMPLEMENTED** |
| 15 | `all_services` | همه خدمات | `src/components/sections/AllServicesScreen.tsx` | Categorized Full-Screen Directory of All Clinic Modules & Search | Role-Aware Module Visibility | **IMPLEMENTED** |
| 16 | `customize_services` | چیدمان خدمات | `src/components/sections/CustomizeServicesPage.tsx` | `'شخصی‌سازی ۸ خدمت برگزیده'` with Non-Drag Up/Down Step Reordering (`>= 48px` targets) & `v2 -> v3` Migration | Persisted Per-User Layout Preferences | **IMPLEMENTED** |
| 17 | `patient_form` | ثبت بیمار جدید | `src/features/forms/OperationalFormRoutes.tsx` | Full-Screen Keyboard-Aware Patient Registration & Duplicate Identity Check + Encrypted Draft Vault | `getMutationOutcome` + AES-GCM-256 Draft Vault | **IMPLEMENTED** |
| 18 | `appointment_form` | ثبت نوبت جدید | `src/features/forms/OperationalFormRoutes.tsx` | Full-Screen Appointment Booking with Duration Validation (`15..240` min), Conflict Check & Free-Slot Suggestions | `saveAppointmentCommand` + AES-GCM-256 Draft Vault | **IMPLEMENTED** |
| 19 | `treatment_form` | ثبت درمان جدید | `src/features/forms/OperationalFormRoutes.tsx` | Full-Screen Clinical Treatment Entry with FDI Tooth Selection, Service Tariff Lookup & Doctor Cost | `getMutationOutcome` + AES-GCM-256 Draft Vault | **IMPLEMENTED** |

---

## 3. 30 Operational Enterprise Domains Inventory (`Section 07 — 30 DOMAINS`)

| # | Operational Domain | Current Classification | Implementation & Verification Notes |
| :---: | :--- | :---: | :--- |
| 1 | Adaptive Shell & Navigation (`Mobile / Tablet / Desktop`) | **IMPLEMENTED** | `FloatingDock`, `NavigationRail` (`lg:w-72`), `AdaptiveTopBar`, `BreadcrumbBar`, `ContextualToolbar`, `4+4` Favorites. |
| 2 | Design System 3.0 & Accessibility (`WCAG 2.2 AA / WAI-ARIA`) | **IMPLEMENTED** | Semantic tokens (`--md-on-primary`, `--md-on-critical`), Light/Dark/High-Contrast/Reduced-Motion/Reduced-Transparency, `200%` text scaling, `>=48px` touch targets, `>=11px` typography. |
| 3 | Emotional Mascot (`Mina Living Tooth`) | **IMPLEMENTED** | Limbless pearl-enamel tooth silhouette (`data-mascot-contract="mina-living-tooth"`), 7 deterministic states (`neutral` default), independent facial rig, zero PHI. |
| 4 | Multi-Tenant & Branch Membership RBAC | **IMPLEMENTED** | Server-verified `clinic_memberships`, `app_get_my_verified_memberships()`, fail-closed unauthorized session barrier. |
| 5 | Dashboard SmartBrief & Priority Action Engine | **IMPLEMENTED** | Permanent `PriorityAction`, role-aware `SmartBrief`, and `OperationalWorkspace` with honest `'داده تحلیلی در دسترس نیست'` fallback. |
| 6 | Patient 360 & Persian Normalized Search | **IMPLEMENTED** | Persian/Arabic character & digit normalization, duplicate phone/national-ID warning, unique `recordId: patient.id` routing. |
| 7 | 9-Stage Clinical Patient Journey & Encounter Scoping | **IMPLEMENTED** | Two-step clinical stage review separated from server-confirmed encounter completion (`V14`). |
| 8 | 4-State Allergy Verification Gate | **IMPLEMENTED** | Explicit states (`unverified`, `no_known_allergies`, `present`, `unable_to_assess`) with life-threatening visual alert banner (`V15`). |
| 9 | ISO 3950 FDI & Palmer Odontogram | **IMPLEMENTED** | Permanent (`11..48`) & deciduous (`51..85`) tooth validation, surface-level findings, and visual chart (`PalmerChart.tsx`). |
| 10 | Versioned Informed Consent Lifecycle | **IMPLEMENTED** | Template versioning, procedure scope, witness/electronic signature tracking, and revocation audit (`V15`). |
| 11 | Clinical History, Notes & Event Date Preservation | **IMPLEMENTED** | Encounter-scoped clinical notes preserving actual clinical event dates and blocking unauthorized overwrite. |
| 12 | Dental Imaging & Radiograph Attachment Vault | **IMPLEMENTED** | `PatientGalleryModal` with 3-layer LIFO preview and zero radiograph base64 leakage in Web Storage. |
| 13 | Implant Surgical & Osseointegration Tracker | **IMPLEMENTED** | `Implants.tsx` + patient-level implant tab with stage progression and follow-up radar integration. |
| 14 | Dental Laboratory Order & Prosthetic Workflow | **IMPLEMENTED** | `Lab.tsx` + due-date radar alerts and direct lab cost deduplication in financial profit calculations. |
| 15 | Appointments, Chair/Unit Scheduling & Conflict Detection | **IMPLEMENTED** | `Appointments.tsx` + `appointmentCommandService.ts` + free-slot suggestions and overlap prevention. |
| 16 | Caller ID & Fast Triage Overlay | **IMPLEMENTED** | `CallerIdAndWorkflowOverlays.tsx` matching incoming phone numbers to existing patient records or quick registration. |
| 17 | Financial Ledger (`IRR_TOMAN`) & Realized Accrual Engine | **IMPLEMENTED** | `financialLedgerEngine.ts` + `monetaryPrecision.ts` integer Toman validation and accrual vs. cash-flow separation. |
| 18 | Authoritative Payments & Idempotent Server Commands | **IMPLEMENTED** | `financialCommandService.ts` (`post_patient_payment_v16`) unified across Finance, Patients 360, and Reminders. |
| 19 | Debtors, Aging & Truthful Settlement Status | **IMPLEMENTED** | `FinanceDebtorsTab.tsx` + `Patients.tsx` distinguishing `'وضعیت مالی نامشخص'`, `'فاقد صورتحساب'`, `'تسویه کامل'`, `'مانده'`, `'بستانکار'`. |
| 20 | Installment Plans & Automated Due Radar | **IMPLEMENTED** | `FinanceInstallmentsTab.tsx` + `Reminders.tsx` unified via `postPatientPaymentCommand`. |
| 21 | Collectible vs. Guarantee Checks & Promissory Notes (`Safteh`) | **IMPLEMENTED** | `FinanceInstrumentsTabs.tsx` isolating collateral (`is_guarantee`) from revenue until cleared via `clearOrBounceInstrumentCommand`. |
| 22 | Doctor Commission Shares & Clinic Expenses | **IMPLEMENTED** | `FinanceDoctorShareTab.tsx` + direct cost linkage avoiding double-counting. |
| 23 | Daily Cash Closing & Auditable Reversals | **IMPLEMENTED** | `FinanceTransactionsAndCloseTab.tsx` (`submitDayCloseCommand`, `reverseOrRefundPaymentCommand`). |
| 24 | Inventory, Batch/Expiry Radar & Low-Stock Alerts | **IMPLEMENTED** | `Inventory.tsx` + `smartReminderEngine.ts` live low-stock and expiry detection. |
| 25 | Staff, Shifts & Role Permission Matrix | **IMPLEMENTED** | `StaffSection.tsx` + `ClinicDefinitionsModal.tsx` + manager-enforced price/delete locks. |
| 26 | Smart Reminders, Device Notifications & Honest SMS/WhatsApp | **IMPLEMENTED** | `Reminders.tsx` + `deviceNotifications.ts` with PHI lock-screen redaction and verified boolean OS notification dispatch. |
| 27 | Cryptographic Clinical Draft Vault & Offline Queue | **IMPLEMENTED** | `clinicalDraftVault.ts` (non-extractable AES-GCM-256) + `offlineQueue.ts` + Zero-Delete IndexedDB `dataVault.ts`. |
| 28 | Android Native WebView & Backup Hardening (`NEXT-001..010`) | **IMPLEMENTED** | `DentalCareWebView.kt`, `LocalAssetServer.kt`, `network_security_config.xml`, `backup_rules.xml`, `data_extraction_rules.xml`. |
| 29 | Monotonic Build Allocator, Signed OTA & GitHub Pages Resilience | **IMPLEMENTED** | `scripts/ci-release-gate.mjs`, `UpdateCoordinator.ts`, `sw.js`, unique Pages artifact naming (`REG-001`..`REG-008`). |
| 30 | Phased Future Enterprise Expansions (Periodontal 6-Point Charting, External Insurance Claim EDI, Hardware Sterilization Autoclave IoT, Public Patient Portal) | **PARTIAL / PHASED** | Core contracts and clinical note hooks exist; full external EDI/IoT/Portal expansions are scheduled under controlled phased development after Phase N2 visual approval (`ENT-008`). |

---

## 4. GE-0036C Pixel-Level Compact Adaptive Shell Findings & Measured Matrix

| Visual Finding / Defect | Initial Measurement (Before) | Corrective Engineering Action | Verified Measurement (After) | Status |
| :--- | :--- | :--- | :--- | :---: |
| **TopBar Height & Separate Row Wrap** | ~`115px` on mobile (`<= 429px`) due to forced inner flex-wrap | Removed unconditioned `.adaptive-topbar-inner { flex-wrap: wrap }`; single-row layout with 48px touch targets; responsive 200% font fallback | **`64–70px`** (strictly within `64–72px` target) | **VERIFIED** |
| **TopBar Title & Subtitle Redundancy** | Raw clinic title + branch subtitle + online users (`۱۰ کاربر آنلاین`) | Displays `'مینادنتال'` on dashboard with live Persian Jalali date & Tehran time control (`onOpenCalendar`); branch switcher moved to account sheet | **Compact & Functional** (Date opens Calendar) | **VERIFIED** |
| **SmartBrief Card Height** | ~`212px` at width 390; ~`375px` at width 320 due to paragraph wrapping | Streamlined padding (`p-2.5 sm:p-3`), single-line reason with truncate, compact 46px KPI buttons | **`118–124px`** (within `96–128px` target) | **VERIFIED** |
| **Mobile Initial Viewport Hierarchy** | 8 Favorite Modules buried below fold under SmartBrief + PriorityAction + QuickActions | Mobile order updated: `SectionStatusBanner` -> **8 Favorite Modules (4+4)** -> `QuickActionsRow` -> `SmartBrief` -> `PriorityAction` | **Favorites visible immediately in top viewport** | **VERIFIED** |
| **Raw Database Permission Errors** | Raw unformatted `permission denied for table patients` dump in UI | Formatted with concise Persian message + clean sanitized diagnostic code block (`sanitized_error_diagnostics`) | **Sanitized & Accessible** | **VERIFIED** |
| **SettingsSection Automatic Mutation** | Automatic `supabase.update` overwriting `clinic_name` on load | Removed automatic mutation; preserves explicitly configured clinic settings and physician identity | **Zero unauthorized DB mutations** | **VERIFIED** |
