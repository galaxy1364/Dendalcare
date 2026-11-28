# MINADENTAL / DENDALCARE — ARCHITECTURE-FIRST ROADMAP

> **Doctrine:** `ARCHITECTURE FIRST — First the Skeleton, Then the Details.`
> **Canonical Reference:** `galaxy1364/Dendalcare` · `feat/ge0019-adaptive-shell` (PR #17) · Verified HEAD `ecd58331af5d6d5f0264169afa9f475172c1189e`
> **Governance:** Global Engineering Constitution v1.0 · `AGENTS.md` · `GE-0029` / `GE-0030` / `GE-0031` · Non-Regression Policy (preserve Build 308 signing, OTA update engine, clinical/financial truth, and all PR #6–#17 fixes).

---

## Phase P0 — GE-0027 .. GE-0031 Enterprise Foundation Final Stabilization & Independent Audit Correction
- **Objective:** Close every architectural, memory, security, idempotency, layout, accessibility, and bundle performance defect under W3C WCAG 2.2 AA, OWASP, and Playwright quality gates across 3 consecutive full Chromium & WebKit runs prior to ChatGPT & Project Owner approval.
- **Deliverables (Sandbox Status — 100% Complete Locally):**
  - [x] **Task 1 — WebKit `WPEWebProcess` Crash Root-Cause & Fix:** Multiplexed `useRealtimeTable` channels with immediate `removeChannel` teardown, removed `LiveAuroraBackground` GPU layer thrashing, guarded `index.html` concurrent `reg.update()`, aborted in-flight update checks on `pagehide` in `coordinator.ts`, and eliminated redundant same-URL reloads after `setViewportSize`. Peak 6-navigation RSS reduced from `934.0 MB` (`+381.9 MB` leak) to `746.6 MB` (`-187.4 MB`, non-monotonic with GC recovery).
  - [x] **Task 2 — 3 Consecutive Full Verification Runs:** `227/227` Node tests + `39/39` Chromium E2E + `39/39` WebKit E2E passed 3 consecutive times (`0` failures, `0` flaky tests) on the identical frozen build.
  - [x] **Task 3 — Protected AES-GCM 256 Clinical Draft Recovery + Post-Logout Race Fence + Real IDB Failure Detection (GE-0031 #1 & #2):** `clinicalDraftVault.ts` + `clinicalDraftScope.ts` (`extractable: false` WebCrypto `AES-GCM 256`, AAD scope binding, 15m TTL, preserved `clientRequestId`, zero Web Storage PHI, monotonic `purgeEpochCounter` & `inFlightWriteTasks` fence preventing post-logout save race conditions, real IndexedDB failure detection returning `false` and surfacing `protected_draft_idb_error_banner`).
  - [x] **Task 4 — Server-Side RPC Idempotency, Offline Queue Dedup & Real Isolated SQL Database Execution (GE-0031 #3):** `book_or_update_appointment_v14` & `post_patient_payment_v16` disconnect/retry idempotency + real SQL execution in Node's `node:sqlite` (`P0-GE0031 #17`) and live anonymous RLS probe (`v12-verify-remote-db.mjs`) with synthetic data.
  - [x] **Task 5 — `SectionStatusBanner`, `SmartBrief`, `AdaptiveTopBar` & `FloatingDock` Readability at `320px` and `200% Text Scale` (GE-0031 #4):** Zero horizontal overflow across `320..1920px`, unrounded `>= 48.00px` touch targets, zero title/subtitle truncation (`مینادنتال` / `شعبه مرکزی مینادنتال`), and all 5 bottom dock labels (`خانه`, `نوبت‌ها`, `بیماران`, `مالی`, `خدمات`) visible and un-truncated at `320px` and `200% Text Scale`.
  - [x] **Task 6 — 9-Viewport Matrix:** Verified `320, 360, 390, 430, 600, 768, 1024, 1440, 1920` px (`scrollWidth <= clientWidth + 1`, unrounded `>= 48px` touch targets).
  - [x] **Task 7 — Real Settings UI Appearance Matrix:** Light/Dark (`appearance_theme_dark`), RTL (`dir="rtl"`), Safe Area, Keyboard, Reduced Motion (`appearance_motion_reduce`), and 200% Text Scaling (`appearance_font_double`) with reload persistence.
  - [x] **Task 8 — `axe-core` WCAG 2.2 AA, Accessibility Tree, Visual Regression & Performance Profiling:** `0` critical/serious violations in `@axe-core/playwright` (Light & Dark, Chromium & WebKit), `ariaSnapshot` verification, Before/After PNG screenshots (`artifacts-ge0029/before-screenshots/` & `after-screenshots/`), and Playwright `trace.zip` artifacts.
  - [x] **Task 9 — Bundle Splitting & Production Optimization:** Forced production `NODE_ENV` in `vite.config.ts` build + `manualChunks` (`vendor-react`, `vendor-supabase`, `vendor-icons`) + SW `modulePreloadScripts`. Main bundle `< 435 kB` with 0 chunks > 500 kB and 5/5 `verify:assets` PASS.
  - [x] **Task 10 — Full Source Snapshot ZIP Archive & SHA-256 Checksum (GE-0031 #5):** Generated `minadental-ge0031-full-source-snapshot.zip` with complete source tree, test configs, migrations, 3-run raw logs, traces, screenshots, and zero PHI/secrets.
  - [ ] **PENDING:** ChatGPT independent audit of GE-0031 deliverables, selective port onto PR #17 (`ecd58331af5d6d5f0264169afa9f475172c1189e`), CI run on GitHub Actions, and explicit Project Owner sign-off.

---

## Phase P1 — Single-Source Design System & Feature-View Dark Mode Parity
- **Status:** `BLOCKED / NOT STARTED` (strictly held until GE-0031 P0 passes ChatGPT independent audit and Project Owner approval)
- **Planned Scope:**
  - [ ] Migrate remaining secondary clinical/financial feature views (`src/features/*`, `src/components/sections/*`) off legacy inline hex colors onto semantic `--md-*` tokens & True Dark Mode parity
  - [ ] Physical device RTL Safe Area Edge-to-Edge certification across iPhone, iPad, Android, Windows/macOS Desktop, and PWA

---

## Phase P2 — Component Architecture, Command Palette, Motion & Living Dental Mascot
- **Status:** `NOT STARTED`
- **Planned Scope:**
  - [ ] Standardized reusable component library (Cards, Data Tables, Empty/Loading/Error/Success states, Skeleton loaders)
  - [ ] Keyboard-first Command Palette (`Ctrl+K` / `Cmd+K`) integrated with `overlayStack`
  - [ ] Controlled Motion System honoring `prefers-reduced-motion`
  - [ ] Living Dental Mascot full deterministic state machine driven by verified clinical/task state

---

## Phase P3 — Asset Pipeline Cleanup & Multi-Platform Release Certification
- **Status:** `NOT STARTED`
- **Planned Scope:**
  - [ ] Resolve build-time relative font path warnings (`../fonts/vazirmatn-*.woff2`) in CSS pipeline
  - [ ] Full multi-platform release certification preserving RSA-4096 Android signing identity (alias `upload`)
