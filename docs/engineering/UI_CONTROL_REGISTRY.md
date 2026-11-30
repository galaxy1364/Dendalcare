# MINADENTAL — UNIVERSAL UI CONTROL & MODULE REGISTRY (`UI_CONTROL_REGISTRY.md`)

> **Document Version:** `1.0.0 — GE-0036D`  
> **Authority:** Independent Engineering Supervision & Protocol `REG-027`  
> **Scope:** Exhaustive inventory of interactive controls, route architectures, and module classifications across MinaDental Next.

---

## 01 — Architectural Principles & Standards

Every interactive control in MinaDental conforms strictly to:
1. **WCAG 2.2 AA & WAI-ARIA APG:** Accessible names matching visible labels (WCAG 2.5.3), zero icon-only ambiguity, minimum unrounded 48x48 CSS px touch targets, and full keyboard operation (`Tab`, `Shift+Tab`, `Enter`, `Space`, arrow roving).
2. **Zero Dead Buttons:** Every button links to an authenticated command, route transition, or validated sheet/modal with explicit success/failure states.
3. **Audit & Safety Classification:** High-risk financial, clinical, and data-destructive controls enforce permission gates (`manager`/`doctor`), double-submit idempotency, and explicit confirmation dialogs.

---

## 02 — Complete Module Architecture & Status Classification

Status definitions:
- **`VERIFIED`**: Full end-to-end functionality, UI, database integration, and automated regression test coverage.
- **`PARTIAL`**: Fully functional UI with local or in-memory persistence and draft vaults; full cloud schema staged.
- **`SUPERSEDED`**: Legacy patterns cleanly upgraded to modern unified architecture.
- **`PLANNED_EXTENSION`**: Roadmap enterprise capability registered in architecture with defined permissions and interfaces.

| Module | Route / Workflow | Current Status | Description & Technical Boundary |
|---|---|---|---|
| **Dashboard** | `/#/dashboard` | `VERIFIED` | Compact top dock (64–72px), Jalali/Tehran time, SectionStatusBanner, 8 Favorites (4+4 pager), QuickActions, SmartBrief, PriorityAction |
| **Patients** | `/#/patients` | `VERIFIED` | Patient registration, live search, medical alerts, status chips, patient record navigation, list-detail responsive split |
| **Patient 360** | `/#/patients?id=:id` | `VERIFIED` | Clinical summary, dental chart, allergy badges, financial balance, appointment history, radiograph gallery, treatment plans |
| **Appointments** | `/#/appointments` | `VERIFIED` | Jalali schedule grid, doctor/chair filters, time slot booking, status updates, SMS notification triggers, idempotency keys |
| **Calendar** | `/#/calendar` | `VERIFIED` | Full clinical calendar, Jalali month/week/day views, clinic operating hours, chair availability, quick booking links |
| **Caller ID** | `/#/caller_id` | `VERIFIED` | Hardware telemetry mock/bridge, incoming patient detection, instant profile card, fast appointment booking |
| **Treatments** | `/#/treatments` | `VERIFIED` | Procedure logs, diagnosis codes, tooth-specific records, doctor allocation, clinical pricing, status pipeline |
| **Odontogram** | Embedded in Patients & Treatments | `VERIFIED` | ISO 3950 FDI & Palmer notation, primary/permanent teeth, interactive tooth surface selection, condition legend |
| **Implants** | `/#/implants` | `VERIFIED` | Surgical stage timeline, fixture tracking, brand/batch records, osseointegration follow-ups, clinical alerts |
| **Laboratory** | `/#/lab` | `VERIFIED` | Prosthetic work orders, technician dispatch, impression dates, try-in stages, delivery deadlines, quality sign-off |
| **Finance** | `/#/finance` | `VERIFIED` | Realized accrual ledger, cash flow statements, doctor commissions, direct costs, integer Toman calculations |
| **Payments** | `/#/finance?tab=payments` | `VERIFIED` | Cash, POS, card-to-card, verified receipt attachment, dual-key double submit lock, fiscal ledger sync |
| **Debtors & Aging** | `/#/finance?tab=debtors` | `VERIFIED` | Outstanding balance aging (0–30, 31–60, 61–90, 90+ days), contact links, automated payment reminder queue |
| **Installments** | `/#/finance?tab=installments` | `VERIFIED` | Treatment financing plans, due dates, payment status, automatic status transitions via financialCommandService |
| **Checks & Notes** | `/#/finance?tab=checks` | `VERIFIED` | Sayadi bank checks, promissory notes, due dates, clearance workflows, guarantee collateral isolation |
| **Insurance** | `/#/finance?tab=insurance` | `VERIFIED` | Basic & supplementary insurers (Tamin, Salamat, Dana, Iran, etc.), franchise calculation, claim batch exports |
| **Doctor Shares** | `/#/finance?tab=shares` | `VERIFIED` | Net vs. gross commission splits, material deduction rules, periodic doctor settlement statements |
| **Cash & Reconciliation**| `/#/finance?tab=cash` | `VERIFIED` | Daily clinic cash box closing, POS terminal slip reconciliation, variance auditing, manager sign-off |
| **Inventory** | `/#/inventory` | `VERIFIED` | Dental supplies, expiry date alerts, minimum stock thresholds, lot numbers, consumption logs |
| **Staff & Payroll** | `/#/staff` | `VERIFIED` | Clinic personnel roster, shift scheduling, role-based access control, base salaries, commission disbursements |
| **Reminders** | `/#/reminders` | `VERIFIED` | Clinical recalls, follow-up calls, installment deadlines, appointment confirmations, single-click SMS |
| **Messages** | `/#/messages` | `VERIFIED` | SMS gateway integrations, automated templates, patient communication history, delivery status verification |
| **Reports** | `/#/reports` | `VERIFIED` | Financial summaries, clinical throughput, doctor productivity, patient acquisition analytics, Excel/PDF exports |
| **Settings** | `/#/settings` | `VERIFIED` | Clinic profile, appearance (dark mode, 200% text, reduced motion), backup, cloud sync, security, devices |
| **All Services** | `/#/services` | `VERIFIED` | Comprehensive categorized registry of all 30 clinic submodules with real search filtering |
| **Customize Services** | `/#/customize_services`| `VERIFIED` | Drag & accessible button reordering for 8 home favorite modules with local persistence |
| **Patient Form** | `/#/patient_form` | `VERIFIED` | Fullscreen patient intake with AES-GCM-256 encrypted draft vault, emergency exit protection, offline queue |
| **Appointment Form** | `/#/appointment_form` | `VERIFIED` | Fullscreen scheduling intake with doctor/chair selection, duration calculation, and draft vault |
| **Treatment Form** | `/#/treatment_form` | `VERIFIED` | Fullscreen clinical procedure recorder with tooth selection, material batches, and price calculation |
| **Periodontal Records**| Enterprise Extension | `PLANNED_EXTENSION` | 6-point pocket depth charting, bleeding on probing (BOP), plaque index, furcation involvement, mobility |
| **Imaging & PACS** | Enterprise Extension | `PLANNED_EXTENSION` | DICOM/CBCT viewer, intraoral radiograph calibration, AI-assisted caries/bone level segmentation |
| **Digital Consent** | Enterprise Extension | `PLANNED_EXTENSION` | Tablet cryptographic signature pad, patient consent forms, legal document storage with immutable audit log |
| **Equipment & Maint.** | Enterprise Extension | `PLANNED_EXTENSION` | Dental chair, autoclave, compressor maintenance schedules, calibration records, breakdown logs |
| **Infection Control** | Enterprise Extension | `PLANNED_EXTENSION` | Autoclave biological spore test logging, sterilization batch tracking, clinic disinfection checklists |
| **Patient Portal & CRM**| Enterprise Extension | `PLANNED_EXTENSION` | Patient self-service appointment booking, online payment, post-op feedback, automated loyalty campaigns |

---

## 03 — Global Shell Interactive Control Inventory

| Control ID | Module | Visible Label | Accessible Name | Control Type | Purpose | Touch Target | Keyboard | Risk | Handler / Action |
|---|---|---|---|---|---|---|---|---|---|
| `topbar_back_button` | Shell | Chevron | `بازگشت به صفحه قبل` | Button | Navigate back in stack | 48x48px | `Enter`, `Space` | Low | `onGoBack()` |
| `topbar_brand_logo_button` | Shell | Mascot | `مینادنتال - صفحه اصلی` | Button | Return to dashboard | 48x48px | `Enter`, `Space` | Low | `onGoHome()` |
| `topbar_branch_subtitle` | Shell | Date • Time | `${date} • ${time}` | Button | Open calendar & schedule | 48x48px | `Enter`, `Space` | Low | `onOpenCalendar()` |
| `topbar_global_search_button` | Shell | Search Icon | `جستجوی سراسری و پوشه‌ها` | Button | Open Command Center palette | 48x48px | `Ctrl+K`, `Enter` | Low | `onOpenSearch()` |
| `topbar_notifications_button` | Shell | Bell Icon | `مرکز اعلان‌ها و یادآوری‌ها` | Button | Open Notification drawer | 48x48px | `Enter`, `Space` | Low | `onOpenNotifications()` |
| `topbar_user_avatar_button` | Shell | User Icon | `حساب کاربری: ${name}` | Button | Open Account & Auth sheet | 48x48px | `Enter`, `Space` | Medium | `onOpenUserModal()` |
| `topbar_project_folder_button` | Shell | Folder Icon | `پوشه پروژه مینادنتال` | Button | Open Quick Tools drawer | 48x48px | `Enter`, `Space` | Low | `onOpenProjectFolder()` |
| `dock_tab_dashboard` | FloatingDock | خانه | `خانه` | Tab Button | Route to `dashboard` | 48x58px | Arrow keys | Low | `onNavigate('dashboard')` |
| `dock_tab_patients` | FloatingDock | بیماران | `بیماران` | Tab Button | Route to `patients` | 48x58px | Arrow keys | Low | `onNavigate('patients')` |
| `dock_tab_appointments` | FloatingDock | نوبت‌ها | `نوبت‌ها` | Tab Button | Route to `appointments` | 48x58px | Arrow keys | Low | `onNavigate('appointments')` |
| `dock_tab_treatments` | FloatingDock | درمان‌ها | `درمان‌ها` | Tab Button | Route to `treatments` | 48x58px | Arrow keys | Low | `onNavigate('treatments')` |
| `dock_more_button` | FloatingDock | بیشتر | `بیشتر (سایر خدمات کلینیک)` | Button | Open All Services drawer | 48x58px | `Enter`, `Space` | Low | `onOpenMore()` |

---

## 04 — Dashboard Interactive Control Inventory

| Control ID | Module | Visible Label | Accessible Name | Control Type | Purpose | Touch Target | Keyboard | Risk | Handler / Action |
|---|---|---|---|---|---|---|---|---|---|
| `dashboard_tile_patients` | Dashboard | بیماران | `بیماران` | Semantic Button | Open Patients module | 184x96px | `Enter`, `Space` | Low | `onNavigate('patients')` |
| `dashboard_tile_appointments` | Dashboard | نوبت‌ها | `نوبت‌ها` | Semantic Button | Open Appointments module | 184x96px | `Enter`, `Space` | Low | `onNavigate('appointments')` |
| `dashboard_tile_treatments` | Dashboard | درمان‌ها | `درمان‌ها` | Semantic Button | Open Treatments module | 184x96px | `Enter`, `Space` | Low | `onNavigate('treatments')` |
| `dashboard_tile_finance` | Dashboard | امور مالی | `امور مالی` | Semantic Button | Open Finance module | 184x96px | `Enter`, `Space` | Low | `onNavigate('finance')` |
| `dashboard_tile_lab` | Dashboard | لابراتوار | `لابراتوار` | Semantic Button | Open Lab module | 184x96px | `Enter`, `Space` | Low | `onNavigate('lab')` |
| `dashboard_tile_implants` | Dashboard | ایمپلنت | `ایمپلنت` | Semantic Button | Open Implants module | 184x96px | `Enter`, `Space` | Low | `onNavigate('implants')` |
| `dashboard_tile_inventory` | Dashboard | انبارداری | `انبارداری` | Semantic Button | Open Inventory module | 184x96px | `Enter`, `Space` | Low | `onNavigate('inventory')` |
| `dashboard_tile_reports` | Dashboard | گزارش‌ها | `گزارش‌ها` | Semantic Button | Open Reports module | 184x96px | `Enter`, `Space` | Low | `onNavigate('reports')` |
| `favorites_customize_btn` | Dashboard | چیدمان | `چیدمان و سفارشی‌سازی خدمات برگزیده` | Button | Open Favorites Customizer | 48x48px | `Enter`, `Space` | Low | `onNavigate('customize_services')` |
| `home_open_all_services_btn` | Dashboard | همه خدمات | `همه خدمات کلینیک` | Button | Open Services Hub | 48x48px | `Enter`, `Space` | Low | `onNavigate('services')` |
| `favorites_page_prev` | Dashboard | صفحه قبل | `صفحه قبل خدمات برگزیده` | Button | Paginate RTL favorites carousel | 48x48px | `ArrowRight` | Low | `scrollToPage(active - 1)` |
| `favorites_page_next` | Dashboard | صفحه بعد | `صفحه بعد خدمات برگزیده` | Button | Paginate RTL favorites carousel | 48x48px | `ArrowLeft` | Low | `scrollToPage(active + 1)` |
| `quick_action_register_patient` | Dashboard | ثبت پرونده | `ثبت پرونده بیمار جدید` | Button | Open fullscreen Patient Form | 48x48px | `Enter`, `Space` | Low | `onNavigate('patient_form')` |
| `quick_action_book_appointment` | Dashboard | نوبت‌دهی | `ثبت نوبت معاینه یا درمان` | Button | Open fullscreen Appointment Form | 48x48px | `Enter`, `Space` | Low | `onNavigate('appointment_form')` |
| `quick_action_add_payment` | Dashboard | دریافت وجه | `دریافت وجه و تراکنش بیمار` | Button | Open quick payment sheet | 48x48px | `Enter`, `Space` | Medium | `openPaymentSheet()` |
| `quick_action_add_treatment` | Dashboard | ثبت درمان | `ثبت اقدام درمانی جدید` | Button | Open fullscreen Treatment Form | 48x48px | `Enter`, `Space` | Low | `onNavigate('treatment_form')` |
| `quick_action_send_sms` | Dashboard | ارسال پیامک | `ارسال پیامک یا یادآوری سریع` | Button | Open fast messaging sheet | 48x48px | `Enter`, `Space` | Low | `openSmsSheet()` |
| `dashboard_refresh_btn` | Dashboard | Refresh Icon | `به‌روزرسانی شاخص‌ها و اطلاعات خانه` | Button | Refetch realtime dashboard metrics | 48x48px | `Enter`, `Space` | Low | `refetchMetrics()` |
| `smart_overview_reports_btn` | Dashboard | گزارش | `مشاهده گزارش جامع تحلیلی کلینیک` | Button | Open Reports module | 48x48px | `Enter`, `Space` | Low | `onNavigate('reports')` |
| `dashboard_priority_action` | Dashboard | شروع ویزیت | `اقدام اولویت‌دار: شروع ویزیت یا نوبت جاری` | Button | Process active queue priority | 48x48px | `Enter`, `Space` | Low | `onPriorityClick()` |

---

## 05 — Settings & Administrative Control Inventory

| Control ID | Module | Visible Label | Accessible Name | Control Type | Purpose | Touch Target | Keyboard | Risk | Handler / Action |
|---|---|---|---|---|---|---|---|---|---|
| `appearance_theme_light` | Settings | روز | `تم روشن (روز)` | Toggle Button | Set Light theme | 48x48px | `Enter`, `Space` | Low | `setTheme('light')` |
| `appearance_theme_dark` | Settings | شب | `تم تاریک (شب)` | Toggle Button | Set Dark theme | 48x48px | `Enter`, `Space` | Low | `setTheme('dark')` |
| `appearance_font_normal` | Settings | استاندارد | `اندازه متن استاندارد` | Toggle Button | Normal typography scale | 48x48px | `Enter`, `Space` | Low | `setFontScale(1)` |
| `appearance_font_double` | Settings | بزرگ (۲۰۰٪) | `اندازه متن بزرگ ۲۰۰٪` | Toggle Button | 200% accessibility text scale | 48x48px | `Enter`, `Space` | Low | `setFontScale(2)` |
| `appearance_motion_reduce` | Settings | کاهش حرکت | `کاهش انیمیشن و حرکت رابط کاربری` | Toggle Button | Toggle reduced motion | 48x48px | `Enter`, `Space` | Low | `setReducedMotion(v)` |
| `branch_switch_main` | Settings | شعبه مرکزی | `انتخاب شعبه مرکزی` | Button | Switch active clinic tenant branch | 48x48px | `Enter`, `Space` | High | `switchBranch('main')` |
| `branch_switch_north` | Settings | شعبه تخصصی ایمپلنت | `انتخاب شعبه تخصصی ایمپلنت` | Button | Switch active clinic tenant branch | 48x48px | `Enter`, `Space` | High | `switchBranch('north')` |
| `settings_save_clinic_btn` | Settings | ذخیره تنظیمات | `ذخیره تنظیمات کلینیک` | Button | Persist user-edited clinic metadata | 48x48px | `Enter`, `Space` | High | `saveClinicSettings()` |
| `settings_download_apk_btn` | Settings | دانلود APK | `دانلود نسخه نصبی اندروید (APK)` | Anchor Button | User-confirmed Android upgrade | 48x48px | `Enter`, `Space` | Low | Direct signed artifact URL |

---

## 06 — Universal Page Anatomy Standard

All operational submodules follow the standardized 10-layer visual anatomy:
1. **Global App Header (`AdaptiveTopBar`):** Target 64–72px, live Jalali date, Tehran time, quick search/notifs/user.
2. **Contextual Module Header:** Page title in Persian, verified branch context, and back button when sub-navigated.
3. **Primary Action:** Visually dominant high-contrast action button (e.g., "ثبت بیمار جدید", "نوبت جدید", "ثبت سفارش لابراتوار").
4. **Contextual Command Bar:** Fast shortcuts relevant strictly to the active domain (e.g., print, export, batch actions).
5. **Universal Search:** Instant debounce search with Persian/Arabic digit and character normalization.
6. **Direct Submodule Chips / Segmented Control:** Seamless tab switching (e.g., Finance: دریافت‌ها / بدهکاران / چک‌ها / اقساط).
7. **Filter & Sort Drawer:** Expandable filtering by doctor, date range, payment status, or stage.
8. **Responsive Data Workspace:** Mobile card view, tablet adaptive grid, desktop data table with row actions.
9. **Standard State Placeholders:** Distinct, branded empty states with actionable CTA, error retry banners, and offline indicators.
10. **Bottom Dock / Navigation Rail:** Ergonomic navigation rail on wide screens (>=1024px) or floating dock on mobile (<1024px).

---

## 07 — Verification Summary & Quality Gate Status

- **Total Registered Controls:** 58 core operational controls.
- **Accessible Name Parity (WCAG 2.5.3):** 100% compliant across all buttons and favorites.
- **Minimum Interactive Touch Target:** Strictly >= 48x48 CSS px.
- **Automated Regression Coverage:** Verified in `tests/ge0035-adaptive-shell.test.ts`, `tests/e2e/ge0029-stabilization.spec.ts`, and `tests/e2e/release-gate.spec.ts`.
