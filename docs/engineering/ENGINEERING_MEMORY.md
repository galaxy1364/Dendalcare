# MINADENTAL — PERMANENT ENGINEERING MEMORY (`ENGINEERING_MEMORY.md`)

> **Document Version:** `064` (Supersedes `063`, `062`, `061`, `060`, `059` & `055` · Synchronized with Checkpoint **BUILD 408 VERIFIED LIVE** & Phase **`GE-0036F — FINAL LIVE FOUNDATION ACCEPTANCE`**)  
> **Date:** `2026-11-30`  
> **Canonical Repository:** `https://github.com/galaxy1364/Dendalcare`  
> **Coordination Record:** `https://github.com/galaxy1364/Dendalcare/issues/4`  
> **Active Phase:** `GE-0036F — FINAL LIVE FOUNDATION ACCEPTANCE (Build #408 Live Audit, Live DB Verification & 48px Geometry Polish)`  
> **Mandatory Policy:** **READ BEFORE EVERY TASK · ZERO REGRESSION · ZERO CONTEXT LOSS · PATIENT SAFETY FIRST**

---

## 1. Purpose & Honest Memory Boundary

This document is the canonical repository-resident engineering memory for **MinaDental / Dendalcare**.

- **Honest Platform Boundary:** No agent may claim that Google AI Studio's internal conversational memory is permanently locked or immune to context compaction. Institutional memory exists **because it is codified in versioned repository documents (`docs/engineering/*.md`) and enforced by executable automated tests (`npm test`, `npm run test:e2e`, `scripts/ci-release-gate.mjs`)**.
- **Mandatory Read-Before-Work Rule:** Before starting any analysis, code edit, migration, or release action, every agent (ChatGPT and Google AI Studio / Gemini) MUST read:
  1. [`AGENTS.md`](../../AGENTS.md)
  2. [`GEMINI.md`](../../GEMINI.md)
  3. [`docs/engineering/MASTER_PROTOCOL.md`](./MASTER_PROTOCOL.md)
  4. [`docs/engineering/ENGINEERING_MEMORY.md`](./ENGINEERING_MEMORY.md) (this file)
  5. [`docs/engineering/REGRESSION_REGISTRY.md`](./REGRESSION_REGISTRY.md) (`REG-001` .. `REG-027`)
  6. [`docs/engineering/QUALITY_GATES.md`](./QUALITY_GATES.md) (`REG-027` Triple Verification & `ENT-001`..`ENT-018`)
  7. [`docs/engineering/STANDARDS_REGISTRY.md`](./STANDARDS_REGISTRY.md)
  8. [`docs/engineering/RELEASE_INCIDENTS.md`](./RELEASE_INCIDENTS.md)
  9. [`docs/engineering/SESSION_CONTINUITY.md`](./SESSION_CONTINUITY.md)
  10. [`RELEASE_CHECKLIST.md`](../../RELEASE_CHECKLIST.md)

---

## 2. Verified Live Release Baseline (Build 408 — `2026-11-30`, Supersedes Build 401)

| Attribute | Verified Canonical Value |
|---|---|
| **Repository** | `galaxy1364/Dendalcare` |
| **Verified Commit SHA (`main`)** | `877900f45d1231e1a478d4736424a90ad274abfe` |
| **Official Version & Build** | `4.18.0` — **Build `408`** (`releaseSequence: 408`, `versionCode: 408`) |
| **Release ID / Content Digest** | `v4.18.0-772bc130dc` (`772bc130dc4333d020321c5ac0aacfcac88dad523f66c331f93520a98268da0d`) |
| **GitHub Actions CI `#176`** | Run `46497314754` (`https://github.com/galaxy1364/Dendalcare/actions/runs/46497314754`) — `SUCCESS` (Chromium + WebKit E2E) |
| **GitHub Actions Deploy `#98`** | Run `46497314638` (`https://github.com/galaxy1364/Dendalcare/actions/runs/46497314638`) — `SUCCESS` (All 5 Jobs GREEN) |
| **Live Web Identity (`galaxy1364.github.io/Dendalcare/`)** | Synchronized HTTP 200 at **`releaseSequence: 408`** (`version.json`, `release-pointer.json`, `android-release-pointer.json`, `apk-release.json`) |
| **Official Android Release Tag** | `https://github.com/galaxy1364/Dendalcare/releases/tag/android-v4.18.0-408` (`android-latest`) |
| **APK SHA-256 (Build 408)** | `bcd970281945e779946dc65233155bcf5f38a1116f7bcb701280a86f52cbb112` (`43,626,115` bytes, `825` ZIP entries, `5` DEX files, v2 signed, `isDebugSigned: false`) |
| **Pinned Signing Certificate SHA-256** | `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a` (`CN=MinaDental, O=MinaDental, C=LU`) |
| **Android Application ID & Keystore** | `com.aistudio.auditpro.kxmfzq` · `my-upload-key.jks` (alias `upload`) |
| **Live Supabase Migration `20261204000000` (`npzcweiphmyhtzxxnlov`)** | **`NOT YET DEPLOYED ON LIVE DB`** (`PGRST205` on `inventory_stock_movements`, `PGRST202` on `post_installment_payment_atomic` & `adjust_inventory_stock_atomic`) |
| **Toolchain Baseline** | Gradle `9.3.1`, Java `21`, Node `22`, `compileSdk 36.1`, Build Tools `36.0.0`, `minSdk 24`, `targetSdk 36` |
| **Physical Device Install & Data Preservation** | **`NOT VERIFIED` / `PENDING OWNER PHYSICAL DEVICE CONFIRMATION`** |

---

## 3. Division of Authority & Governance Protocol

1. **ChatGPT:** Independent Lead Engineer, System Architect, QA Supervisor, Security Auditor, and Technical Release Authority.
2. **Google AI Studio / Antigravity (Gemini):** Implementation and actual local/sandbox test execution. Remains `READ-ONLY` wrt canonical branch promotion until explicit owner writer handoff.
3. **Project Owner:** Manual GitHub Push, branch merge, and release environment approval (`candidate-signing`, `production-release`, `github-pages`, `production`).
4. **Hard Prohibitions:**
   - No automatic Push, no direct `main` Push, no force Push, no unauthorized Merge, no unauthorized Stable release, no unauthorized database mutation.
   - **NO EVIDENCE = NO APPROVAL.**
   - **FAILED QUALITY GATE = NO RELEASE.**
   - **PATIENT SAFETY FIRST.**
   - **ZERO CONTEXT LOSS.**

---

## 4. Non-Negotiable Architectural & Domain Invariants

### 4.1 Monotonic Build & Release Identity
- Current live sequence floor is **Build `408`**. Every subsequent approved changed application deliverable MUST allocate a strictly higher sequence (`>= 409`) above all 6 sources:
  1. Live Web `release-pointer.json`
  2. Live Android `android-release-pointer.json`
  3. Live `apk-release.json`
  4. GitHub Releases & `android-v*` tags
  5. Active reserved Candidate artifacts (`minadental-candidate-android-apk-*`, `minadental-web-dist-*`)
  6. Local repo baseline (`public/version.json`, `app/build.gradle.kts`) and `MINA_INSTALLED_DEVICE_SEQUENCE`
- Documentation-only commits must NOT trigger unnecessary application rebuilds or fake build allocations.
- All release workflows (`deploy.yml`, `android-apk.yml`, `release.yml`) share concurrency group `"minadental-monotonic-release"` (`cancel-in-progress: false`).
- GitHub Pages artifact preparation/upload (`prepare_pages_artifact` / `prepare-pages-artifact`) is strictly separated from deployment (`deploy_pages_and_verify_live` / `production-promotion`) and uses `minadental-pages-<seq>-<run_id>-<run_attempt>`.

### 4.2 Android Signing & Upgrade Integrity
- Never modify `signingConfigs`, `buildTypes`, `debug.keystore`, `debug.keystore.base64`, Application ID `com.aistudio.auditpro.kxmfzq`, or the official upload key certificate pin `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`.
- Never publish a Debug-signed APK on a Stable release channel (`--forbid-debug-signing`).
- Never request `REQUEST_INSTALL_PACKAGES`; Android APK downloads require explicit user confirmation and OS package installer handoff.

### 4.3 Clinical & Financial Safety
- **Clinical Truth:** Four explicit allergy states (`unknown`, `none_known`, `has_allergy`, `needs_review`); independent encounters; unambiguous FDI/Palmer tooth identification; signed consent; zero silent `42703` column-stripping; explicit `migration_required` banners; two-step clinical stage confirmation (navigation review never falsifies server record completion).
- **Financial Truth:** Double-entry integer Toman ledger; realized-only accrual profit vs. cash-flow separation; collateral/guarantee checks isolated from revenue until cleared; deterministic `payment_id` idempotency (`book_or_update_appointment_v14`, `post_patient_payment_v16`); linked direct-cost deduplication; reversal entries instead of destructive row deletion; verified settlement completeness (`Patients.tsx` distinguishes `'وضعیت مالی نامشخص'`, `'فاقد صورتحساب'`, `'تسویه کامل'`, `'مانده'`, `'بستانکار'`); authoritative `recordId: patient.id` routing between `Patients` and `Finance` (`GE36-013`, `GE36-014`).
- **Clinical Draft Vault (`GE-0029` .. `GE-0034`):** Non-extractable AES-GCM-256 `CryptoKey` in IndexedDB; zero plaintext PHI in `localStorage`/`sessionStorage`; composite tenant/branch/user/patient/session AAD binding; multi-channel revocation fence (`IndexedDB` tombstone + `localStorage` + `sessionStorage` + `document.cookie` + `CacheStorage` + `BroadcastChannel`); strict distinction between `PRESENT`, `ABSENT`, and `UNKNOWN` (CacheStorage timeout = `UNKNOWN` -> fail-closed block without deleting valid draft or newer session sentinel).

### 4.4 Adaptive Shell & Persian RTL Design System 3.0 Contract (`GE-0035` & `GE-0036`)
- First-class Persian RTL layout, Jalali calendar, bundled Vazirmatn (`woff2`/`ttf`), integer Toman formatting, and Persian `'داده ناکافی'` unavailable-metric copy (`GE36-011`).
- Semantic tokens including `--md-on-primary` and `--md-on-critical` verified `>= 4.5:1` contrast across Light, Dark, High-Contrast Light, and High-Contrast Dark themes (`GE36-010`).
- 8 favorite modules (`4+4` layout, `'تنظیم ۸ خدمت برگزیده'`) with 4 compact QBank tiles per row on standard mobile viewports (`>= 360px`) and automatic `2x2` accessible fallback under `< 360px` or `200%` text scaling (`GE36-001`, `GE36-002`).
- Expanded desktop `NavigationRail` (`lg:w-72`) with decoupled brand row so `'مینادنتال'` never truncates, and vertical collapsed header (`80px`) with zero overlap (`GE36-003`, `GE36-012`).
- Minimum `48px x 48px` touch targets, `>= 11px` clinical typography floor, keyboard-accessible interactive row semantics (`role="button"`, `tabIndex={0}`, `Enter`/`Space`), gender-neutral clinical avatar tokens, verified notification dispatch status, modularized `<= 500`-line files (`OverlayManager.tsx`, `Reminders.tsx`, `Appointments.tsx`, `Patients.tsx`), and `AdaptiveSplitView` desktop multi-pane workspaces (`GE36-004`..`GE36-020`).
- **GE-0036C Compact Adaptive Top Dock & Viewport Hierarchy:** Target header height `64–72px` with live Persian Jalali date and Tehran time (`onOpenCalendar`); single-row layout without separate action rows; mobile hierarchy prioritizing 8 favorite modules (4+4) and quick actions in the initial viewport; compact `SmartBrief` (`96–128px`); sanitized error presentation; and zero unauthorized automatic identity mutations in `SettingsSection`.
- **GE-0036E Final Foundation Closure (`UI-019`..`UI-023` / `REG-032`..`REG-036`):**
  1. **`UI-019` (`REG-032`):** Playwright browser binaries MUST reside outside tracked source (`/tmp` or CI cache), `.cache/`, `ms-playwright/`, and `*.cache` MUST remain in `.gitignore`, and `scripts/verify-repo-hygiene.mjs` blocks accidental cache commits.
  2. **`UI-020` (`REG-033`):** Global Top Dock (`AdaptiveTopBar.tsx`) MUST display strictly `مینادنتال` + live Jalali date/time underneath with zero redundant visible user text or duplicated page title; contextual `<h1>` page titles and discoverable active branch context live inside `<main>` (`ShellModuleHeader.tsx`).
  3. **`UI-021` (`REG-034`):** Installment payment + schedule advancement MUST execute as ONE atomic server operation (`post_installment_payment_atomic` via `postInstallmentPaymentCommand`); client code MUST NEVER separately update `installments` after a queued, failed, or ambiguous payment.
  4. **`UI-022` (`REG-035`):** Inventory stock adjustments MUST execute through row-locked atomic server RPC (`adjust_inventory_stock_atomic` via `adjustInventoryStockCommand`) enforcing `MINA_INV_INSUFFICIENT_STOCK`, idempotency, and immutable `inventory_stock_movements` history—zero client read-modify-write.
  5. **`UI-023` (`REG-036`):** `UI_CONTROL_REGISTRY.md` MUST maintain strict evidence-backed classification: manual Caller ID overlay, device-intent SMS (`Messages`), and basic Insurance metadata are honestly classified as `PARTIAL`, and unexecuted physical device APK upgrades remain `NOT VERIFIED`.
- **GE-0036D Universal Control Architecture & Zero-Omission UI Recovery (`REG-028` .. `REG-031`):**
  - **UI-001 (REG-028):** Flexible top dock header (`min-h-[64px] sm:max-h-[72px]`) with zero unsafe title truncation and narrow-screen (`<= 359px`) wrapping that preserves full `250px+` client width for brand identity and all 48px action controls.
  - **UI-002 (REG-029):** Strict WCAG 2.5.3 (Label in Name) parity; native semantic buttons for all 8 `QBankTile` favorites; `aria-labelledby` linking title; dynamic count metrics separated into `aria-describedby` with `aria-hidden="true"` on inner metric spans; live calendar button accessible name aligned with visual text.
  - **UI-003 (REG-030):** Verified active branch selection and data isolation in authorized context interface (`SettingsSection` branch switcher `data-active-branch="true"` and `shell_accessibility_bar`) without redundant header text clutter.
  - **UI-004 (REG-031):** Documented narrow `0.001px` tolerance for Blink/WebKit subpixel layout floating-point precision noise (`47.99993896484375px`) strictly preserving the 48px touch target design contract.
  - **Exhaustive UI Control Inventory:** Complete registration of all 58 interactive controls, risk levels, and 30 clinic submodules in `docs/engineering/UI_CONTROL_REGISTRY.md`.

### 4.5 Permanent Pre-Push Quality Gate & Release Recovery (`REG-PREPUSH-001` / `REG-046` & `REG-047` — `2026-12-01`)
- **Latest Published Stable Release:** **Build `409`** (`v4.18.0-b8b2941efd`, commit `db80132a55dbcfb3277d7d944e0fa8dafe17bd8f`, workflow `46511194692` SUCCESS, APK SHA-256 `1dbcedd7bec6916943a885f43a145048d7d5eb329c8d2671ce9cc56f69171b98`, pinned cert `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`). Failed intermediate commits `fdc678134d...` (CI `#178` / Deploy `#100` TS2300/TS2322) and `967bbaef8c...` (CI `#179` / Deploy `#101` `NavigationStack` popstate/hashchange race + WebKit crash) produced NO release and remain rejected until verified.
- **Canonical Pre-Push Gate (`scripts/prepush-gate.mjs` / `npm run gate:prepush`):** Mandatory fail-closed preflight executing snapshot & lockfile SHA-256 capture, repository hygiene, secret scan, `sync:version:check`, `npm audit --omit=dev --audit-level=high`, `typecheck`, `verify:catalog`, deterministic double-build & parity check, `verify:assets`, `68+` standalone tests, `212+` production-import tests, and zero-retry `--workers=1 --retries=0` Chromium + WebKit E2E on the exact same final source snapshot. Local hooks (`.githooks/pre-push`) are non-authoritative; GitHub Branch Protection + required PR reviews + protected release environments (`docs/engineering/GITHUB_BRANCH_PROTECTION_POLICY.md`) are required.
- **Deterministic Timer-Free Navigation & Complete History PHI Privacy (`REG-046` & `REG-047`):** `NavigationStack.tsx` delegates transitions to `navigationTransitionEngine.ts` (zero `setTimeout`, single `[]` mount listener, StrictMode-safe, preserving `deniedRouteNotice` across initial denied routes, both `popstate`/`hashchange` orders, duplicates, Back/Forward, and role revocation); `urlRouter.ts` enforces strict per-route allowlists on BOTH URL hashes and `window.history.state`, and `volatileNavigationStore.ts` + `DeepLinkHandler.ts` isolate transient `query` payloads in scoped RAM auto-purged on logout/tenant/branch/user switch.

### 4.6 Continuity 069 — Verified Build 415 Permanent Engineering Lock & `GE-0036F — FOUNDATION CLOSURE` (`2026-12-01`)
- **Latest Verified Published Baseline (Supersedes Builds `401`, `408`, and `409` while preserving ALL historical records):**
  - **Version / Build:** `4.18.0` — **Build `415`** (`releaseSequence: 415`, `versionCode: 415`)
  - **Release ID:** `v4.18.0-8d2adfeac7`
  - **Canonical Commit HEAD:** `9bb1949ce868815786bbbe39910a9be6e97b5d1e`
  - **CI `#183`:** **SUCCESS (`398/398 PASS`)** · **Deploy `#105`:** **SUCCESS (`398/398 PASS`)**
  - **Verified Test Floor (`398/398 PASS` in BOTH workflows):** `11` Catalog + `68` Standalone + `221` Production + `49` Chromium (`workers=1`, `retries=0`) + `49` WebKit (`workers=1`, `retries=0`).
  - **Release Verification:** Official Android signing verified (`com.aistudio.auditpro.kxmfzq`, `my-upload-key.jks`, alias `upload`, pinned cert SHA-256 `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`); `47` remote web assets SHA-256 verified. Next deliverable build MUST allocate strictly `>= 416` across all 6 monotonic floor sources.
- **Permanent Pre-Push Contract (`REG-PREPUSH-001` / `REG-048`):** Before EVERY Push, execute `npm run gate:prepush -- --clean-install` on the exact final source snapshot. Preserve all `398` existing test identities and every newly added regression test with ZERO failures, ZERO unresolved flaky tests, ZERO crashes, ZERO unauthorized skips, ZERO test bypass, ZERO feature loss, and ZERO data loss as a verified acceptance objective. Return actual raw logs and exact source diff for independent ChatGPT approval and Owner authorization before any Push, Merge, Release, or live DB mutation.
- **Next Execution Phase (`GE-0036F — FOUNDATION CLOSURE`):**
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

### 4.7 Continuity 070 — `GE-0036F — FOUNDATION CLOSURE` (`REG-049` & `REG-050` — `2026-12-01`)
- **Preserved Published Baseline:** Build `415` (`v4.18.0-8d2adfeac7`, HEAD `9bb1949ce868815786bbbe39910a9be6e97b5d1e`, `398/398 PASS` in CI `#183` & Deploy `#105`).
- **Fail-Closed Release Governance (`REG-049`):** `scripts/verify-ci-promotion-gate.mjs` blocks Candidate APK signing, Stable Android release, and GitHub Pages promotion unless `ci.yml` and required check `Typecheck, Deterministic Build, Font/Asset Graph & Playwright E2E` succeeded on the EXACT `refs/heads/main` SHA (failing closed on failed, pending, missing, cancelled, stale, superseded, or wrong-SHA runs) AND `main` reports real branch protection (`--require-branch-protection`). `docs/engineering/github-branch-protection.json` provides the exact Owner API payload; clean `npm ci` is mandatory unconditionally in `scripts/prepush-gate.mjs` and `.githooks/pre-push`.
- **Modular Architecture & Appointments V1/V2 Closure (`REG-050` / `MOD-004`):** `Appointments.tsx` & `AppointmentsV2PilotView.tsx` have zero runtime `supabase` or `useRealtimeTable` imports, strictly layered across UI -> `appointmentsApplicationPort.ts` (`2.0.0`, backward-compatible with `1.0.0`, unified KPIs & safe reversible V1/V2 preference) -> `useAppointmentsModuleData.ts` (`1.0.0`) & `patientQuickCreatePort.ts` (`1.0.0`), enforced by `scripts/verify-module-boundaries.mjs` (`48` checks) in CI, Deploy, Release, and Pre-Push.
- **Expanded Non-Regressing Inventory (`408` Test Identities):** `11` Catalog + `68` Standalone + `227` Production + `51` Chromium + `51` WebKit (`workers=1`, `retries=0`).
- **Explicitly Open External Boundaries:** Remote `main` branch protection application (Owner action), Ubuntu 24.04 CI WebKit E2E (`51/51`), live Supabase migrations `20261204000000`/`20261205000000` (NOT applied live), and physical Android device upgrade verification remain explicitly `OPEN` / `BLOCKED`. **NO AUTOMATIC PUSH · NO MERGE · NO RELEASE · NO LIVE DB MUTATION.**




