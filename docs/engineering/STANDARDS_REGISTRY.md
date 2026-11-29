# MINADENTAL — GLOBAL ENGINEERING STANDARDS REGISTRY (`STANDARDS_REGISTRY.md`)

> **Version:** `054` (`Build 401 Verified Live — 2026-11-29`)  
> **Policy:** All standards below are active engineering verification targets and architectural baselines. Never claim formal third-party regulatory certification where independent accreditation has not been performed.

---

## 1. UI, Accessibility, Design Tokens & Adaptive Ergonomics

| Standard / Specification | Scope in MinaDental | Enforced Engineering Target & Evidence |
|---|---|---|
| **WCAG 2.2 Level AA** | Text contrast (`>= 4.5:1` normal, `>= 3.0:1` large/UI), non-text contrast, focus visibility, `200%` text magnification without loss of content/functionality, target size | Unrounded relative luminance engine (`wcagMath.ts === colors.ts === accessibility.ts`); `--md-on-primary` & `--md-on-critical` tokens; `320px..1920px` + `200%` font scale E2E tests (`P0-GE0027 #6/#7`, `GE-0035 #2/#5`) |
| **W3C WAI-ARIA APG 1.2** | Modal dialogs (`role="dialog"`, `role="alertdialog"`), roving tabindex & typeahead (`ContextMenu`), form error linkage (`aria-invalid`, `aria-describedby`, `aria-errormessage`, `role="alert"`), landmark regions | Centralized Overlay Engine (`3`-layer LIFO inert stack), `ContextMenu` arrow/Home/End/typeahead support, SSR form contract (`P0-GE0027 #2/#5/#8`, `P0-GE0028 #13`) |
| **DTCG (Design Tokens Community Group)** | Single Source of Truth semantic tokens for color, elevation, spacing, typography, motion, breakpoints, and z-index | Unified token architecture (`src/design-system/` & `src/index.css`), High-Contrast Light/Dark, Reduced Motion, Reduced Transparency (`P0-GE0027 #9`, `GE-0035 #2`) |
| **Apple HIG / Material 3 Adaptive / Microsoft Fluent** | Cross-platform adaptive shell ergonomics across Android (`Note8 -> S26 Ultra`), iPhone, iPad, and Windows desktop (`Compact`, `Medium`, `Expanded`) | `48 CSS px` minimum interactive touch targets, Edge-to-Edge safe-area insets, mobile `FloatingDock` (`4` tabs + All Services), tablet/desktop expandable `NavigationRail` (`80px` collapsed vertical header / `268px` expanded), canonical list-detail layouts (`GE-0003 #4`, `GE-0008 #5`, `GE-0035 #3/#5`) |
| **Persian RTL & Jalali Localization** | Native right-to-left layout, Jalali calendar arithmetic, bundled Vazirmatn typography, integer Toman currency | Logical/physical RTL safe-area rules, Persian/Arabic digit normalization (`۰-۹`, `٠-٩`), valid magic-byte bundled `woff2`/`ttf` fonts (`V9-05`, `GE-0003 #5`) |

---

## 2. Clinical, Dental & Healthcare Data Standards

| Standard / Specification | Scope in MinaDental | Enforced Engineering Target & Evidence |
|---|---|---|
| **ISO 3950 (Dentistry — Designation System for Teeth)** | Unambiguous permanent and deciduous tooth numbering and surface identification alongside Palmer notation | Validated FDI two-digit and Palmer quadrant odontogram charting (`PalmerChart`), preventing ambiguous tooth IDs in treatment plans and encounters (`REG-017`) |
| **HL7 FHIR-Aligned Encounter & Allergy Semantics** | Structured clinical encounters, explicit allergy verification states, problem/procedure history, and audit attribution | Four explicit allergy states (`unknown`, `none_known`, `has_allergy`, `needs_review`), encounter-scoped clinical records, two-step stage review vs. server-confirmed completion (`MASTER_PROTOCOL.md`, `tests/clinic-audit.test.mjs`) |
| **ISO 14971 & IEC 62304 Principles (Clinical Risk Control)** | Software hazard mitigation for clinical data entry, draft recovery, and destructive action prevention | Fail-closed dirty form protection across all 6 exit paths, mandatory two-step clinical confirmation, explicit `migration_required` alerts instead of silent `42703` column-stripping, zero fabricated patient data (`REG-014`, `REG-018`, `REG-023`) |

---

## 3. Application, Mobile & API Security Standards

| Standard / Specification | Scope in MinaDental | Enforced Engineering Target & Evidence |
|---|---|---|
| **OWASP ASVS v4.0 / OWASP Top 10** | Authentication, session binding, access control, cryptographic storage at rest, input validation | PostgreSQL `FORCE ROW LEVEL SECURITY`, zero `anon` table access, server-verified `app_get_my_verified_memberships()` RBAC, non-extractable AES-GCM-256 `clinicalDraftVault` with composite AAD (`REG-009` .. `REG-013`) |
| **OWASP MASVS / Google Play Developer Policy** | Android WebView host security, APK signing verification, least-privilege permissions, zero Dynamic Code Loading (DCL) | Pinned official upload certificate (`bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`), `--forbid-debug-signing`, zero `REQUEST_INSTALL_PACKAGES`, HTTPS + `PK\x03\x04` APK verification (`REG-005`, `REG-006`) |
| **OWASP API Security Top 10** | Broken Object/Function Level Authorization (BOLA/BFLA), replay/duplication protection, tenant isolation | Tenant + branch RLS predicates on all 14 tables, server-side RPC idempotency (`book_or_update_appointment_v14`, `post_patient_payment_v16`), stale request cancellation (`REG-013`, `REG-016`) |
| **NIST Cryptographic & Key Management Guidelines** | Authenticated encryption for offline clinical drafts and signed OTA manifests | WebCrypto `AES-GCM` (256-bit non-extractable keys, 96-bit random IV, authenticated AAD) and `ECDSA P-256` + `SHA-256` release manifest verification (`GE-0006 #3`, `P0-GE0032 #18`) |
| **ISO/IEC 27001, ISO/IEC 27701 & GDPR/HIPAA Privacy Principles** | PHI minimization, session termination erasure, secret scanning, audit trail integrity | Zero PHI in plaintext Web Storage or logs, multi-channel logout cryptographic erasure + revocation sentinels, CI secret leak scan & `npm audit --omit=dev --audit-level=high` (`REG-009` .. `REG-012`, `REG-025`) |

---

## 4. Software Quality & Performance Targets

| Standard / Metric | Target Threshold | Verification Mechanism |
|---|---|---|
| **ISO/IEC 25010 (Software Product Quality)** | Functional suitability, reliability, usability, security, maintainability, portability | `341/341` automated verification suite (`68` standalone + `185` production + `88` cross-browser Playwright E2E) + modular shell (`AppShell.tsx <= 300` lines) |
| **Core Web Vitals — LCP (Largest Contentful Paint)** | `<= 2.5s` | Pre-bundled local Vazirmatn fonts (`woff2`), atomic pre-cached Service Worker shell, zero render-blocking external font/CDN dependencies (`V9-01` .. `V9-05`) |
| **Core Web Vitals — INP (Interaction to Next Paint)** | `<= 200ms` | Synchronous double-submit locks, `requestAnimationFrame` focus epoch scheduling, lazy route chunking (`OperationalFormRoutes`, `Finance`, `Patients`, `PalmerChart`) |
| **Core Web Vitals — CLS (Cumulative Layout Shift)** | `<= 0.1` | Explicit mascot container bounds (`44-56px`), stable adaptive rail/dock dimensions, deterministic font fallback metrics |
