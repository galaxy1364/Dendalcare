# MINADENTAL — PERMANENT TRIPLE VERIFICATION & QUALITY GATES (`QUALITY_GATES.md`)

> **Governance ID:** `REG-027 — TRIPLE VERIFICATION & REAL USER GATE`  
> **Continuity Revision:** `060 (2026-11-30)`  
> **Active Enterprise Scope:** `GE-0036` (`ENT-001` through `ENT-018`)  
> **Baseline:** `Build 401` (`d26b0ee58efd24d7ae80b86770d9fd9494a51100`)

---

## 1. Mandatory Triple Verification Architecture (`REG-027`)

Every deliverable code change MUST pass three sequential, evidence-backed verification gates on the **exact same final source snapshot** before independent review and owner manual push. Any failure blocks approval; if an environment limitation prevents execution of a sub-gate, it MUST be reported explicitly as `BLOCKED` or `NOT RUN` (never a fake `PASS`).

### GATE A — Developer Verification Gate
Executed locally / in the development workspace before proposing any handoff:
1. `npm ci` (or verified lockfile dependency integrity)
2. `npm run sync:version:check` (verifies `package.json`, `public/version.json`, and `app/build.gradle.kts` parity with zero `signingConfigs` tampering)
3. `npm run typecheck` (`tsc --noEmit -p tsconfig.app.json` — zero `TS2345` or strict-mode errors; no `any`, `@ts-ignore`, or `@ts-nocheck` workarounds)
4. `npm run build` (atomic production bundle across `dist/`, `gh-pages-dist/`, and `app/src/main/assets/www/`)
5. `npm test` (`68/68` Standalone Node suite + `187/187` Production-Import suite)
6. Dependency & secret scans (`npm audit --omit=dev --audit-level=high` and zero hardcoded credentials/PHI in source)

### GATE B — Clean Production Verification Gate
Executed against a clean production build output:
1. Independent clean environment reproduction of production build (`dist/`, `gh-pages-dist/`, `app/src/main/assets/www/`) and Android native compilation (`compile_applet` / `:app:assembleRelease`)
2. Asset graph & SHA-256 manifest verification (`npm run verify:assets` — 51 local URLs HTTP 200 + 45 SHA-256 manifest assets)
3. Real-browser E2E execution across **Chromium** (`44/44`) and **WebKit** (`44/44` on Ubuntu-24.04 CI; explicitly reported if host OS lacks WebKit libraries)
4. WCAG 2.2 AA accessibility, WAI-ARIA APG keyboard semantics, RTL geometry, and visual regression across `320px..1920px`, Light/Dark/High-Contrast, and `200%` text scaling
5. Performance & security checks (N0 WebView hardening `NEXT-001..NEXT-010`, non-extractable AES-GCM-256 clinical draft vault, RBAC fail-closed guards)

### GATE C — Real User Live Verification Gate
Executed against the actual production preview server using isolated synthetic clinic data:
1. Boot actual production preview (`vite preview` / live preview URL) with isolated synthetic clinic data (zero real patient PHI)
2. Authenticate as authorized test clinic roles and verify unauthenticated fail-closed barriers
3. Navigate like a real user across routes, click interactive controls, type into Persian/numeric inputs, create/edit records, and verify authoritative mutation outcomes (`getMutationOutcome` / `verifyServerMutation`)
4. Refresh and reopen across multi-viewport breakpoints (`320`, `360`, `390`, `430`, `600`, `768`, `1024`, `1440`, `1920`)
5. Verify offline queue recovery, denied permission banners (`42501`), interrupted operations, and 3-layer LIFO overlays
6. Capture real browser screenshots of the Adaptive Shell and the 7-state limbless **Mina Living Tooth** mascot (`neutral`, `happy`, `concerned`, `sad`, `thinking`, `celebrating`, `offline`)

---

## 2. Active Enterprise Controls (`ENT-001` .. `ENT-018`)

| ID | Enterprise Control Domain | Mandatory Acceptance Criteria |
|---|---|---|
| **ENT-001** | Build & Type Safety Recovery | Zero TypeScript errors (`TS2345` in `Reminders.tsx:128` resolved with `Parameters<typeof getMutationOutcome>[0]`; zero `any`/`@ts-ignore` suppression). |
| **ENT-002** | Strict Mutation Confirmation | `getMutationOutcome` and `verifyServerMutation` reject `null`, empty `{}` objects, `{ data: null, error: null }` without confirmation, `ok: false`, `serverConfirmed: false`, zero-row responses, and non-2xx statuses. |
| **ENT-003** | Triple Verification (`REG-027`) | `GATE A` (Developer), `GATE B` (Clean Production), and `GATE C` (Real User) executed and recorded on the identical source snapshot. |
| **ENT-004** | Final Brand Contract (`Mina Living Tooth`) | Single premium pearl-enamel anatomical tooth silhouette (`data-mascot-contract="mina-living-tooth"`, `data-mascot-limbless="true"`). **STRICT: NO ARMS, NO HANDS, NO LEGS, NO HUMAN BODY, NO CLOTHING, NO EXTERNAL FRAME.** Independent eyes, blinking, eye direction, subtle brows, mouth, facial expression, gentle breathing, whole-tooth motion, touch reaction, 7 states defaulting to `neutral`. |
| **ENT-005** | Global Design System 3.0 | Unified semantic tokens (`--md-on-primary`, `--md-on-critical`, spacing, radius, elevation, motion, focus, touch target `48px`, `>= 11px` typography), Vazirmatn Persian RTL, Jalali calendar, integer Toman, controlled Liquid Glass & Adaptive Aurora. |
| **ENT-006** | Universal Adaptive Shell | Mobile (`4+4` compact favorites with `<360px`/`200%` `2x2` accessible fallback + Floating Dock), Tablet (Navigation Rail + list-detail), Desktop (`lg:w-72` non-truncating `'مینادنتال'` sidebar + `AdaptiveSplitView` multi-pane workspaces). |
| **ENT-007** | Safe Gesture & Keyboard Engine | Meaningful gestures always paired with accessible keyboard/button alternatives; dirty clinical drafts protected across all 6 exit paths. |
| **ENT-008** | Module Completeness Inventory | Full 19-route and 30-domain classification (`IMPLEMENTED`, `PARTIAL`, `MISSING`, `BROKEN`, `NOT VERIFIED`, `NOT APPLICABLE`) tracked in `FEATURE_RECOVERY_REGISTRY.md`. |
| **ENT-009** | Dashboard & Patient 360 Truth | Unknown data never displayed as confirmed zero (`'وضعیت مالی نامشخص'`, `'داده تحلیلی در دسترس نیست'`); authoritative `recordId: patient.id` routing. |
| **ENT-010** | Clinical Safety & Integrity | 4-state allergy verification, ISO 3950 FDI / Palmer odontogram, versioned consent, encounter-scoped clinical notes, actual event dates preserved, zero autonomous diagnosis. |
| **ENT-011** | Unified Financial Command Service | All financial entry points (Finance tabs, Patients 360, Reminders quick actions) route through `financialCommandService.ts` (`postPatientPaymentCommand`, `clearOrBounceInstrumentCommand`, `reverseOrRefundPaymentCommand`, `submitDayCloseCommand`). |
| **ENT-012** | Operations & Honest Notifications | Atomic inventory mutations, verified boolean notification dispatch outcomes, privacy redaction of phone numbers and national IDs on lock-screen/localStorage, and honest distinction between opening SMS/WhatsApp apps vs. actual delivery. |
| **ENT-013** | Settings, Privacy & WebView Hardening | User-configured clinic/physician identity preserved; Android WebView hardened (`allowFileAccess=false`, `MIXED_CONTENT_NEVER_ALLOW`, loopback-only cleartext, origin-checked JS bridge, path-traversal sanitization, backup domain exclusions). |
| **ENT-014** | Mina Intelligence Foundation | Shared deterministic contracts (`src/next/intelligence/minaIntelligenceContracts.ts`) separated from AI assistance, with `autonomousClinicalAiEnabled: false`. |
| **ENT-015** | Zero Feature Loss Registry | Historical `PR16`, `PR17`, and `PR18` audited in `FEATURE_RECOVERY_REGISTRY.md` with new limbless `Mina Living Tooth` superseding old limb requirements. |
| **ENT-016** | Global Standards Compliance | Measurable engineering criteria aligned with Apple HIG / iOS 27, Material 3 Adaptive, Fluent, WCAG 2.2 AA, WAI-ARIA APG, DTCG, OWASP ASVS/MASVS, ISO 3950, and HL7 FHIR concepts without unsupported certification claims. |
| **ENT-017** | 9-Viewport & Web Vitals Matrix | Verified across `320, 360, 390, 430, 600, 768, 1024, 1440, 1920` widths, RTL, Light/Dark, High-Contrast, Reduced Motion/Transparency, and `200%` text scale. |
| **ENT-018** | Release Governance & Monotonic Identity | Preserve Build `409` latest published stable (and Build `401`/`408` archives), `com.aistudio.auditpro.kxmfzq`, and pinned upload certificate `bc16ca1f...3bc71a`; no automatic push or unverified release claims. |

---

## 3. Permanent Local Pre-Push Quality Gate (`REG-PREPUSH-001` — Mandatory Before Every Push)

Canonical fail-closed command: **`npm run gate:prepush`** (`scripts/prepush-gate.mjs`, wired into `.githooks/pre-push` and mirrored in `.github/workflows/ci.yml`).

1. **Same-SHA Snapshot Invariance:** Captures pre-run and post-run source SHA-256 + `package-lock.json` SHA-256. Any source, config, or dependency edit invalidates prior approval and requires re-execution.
2. **Minimum Non-Regressing Inventory:**
   - **Standalone tests:** `>= 68` (`clinic-audit`, `v10-sw-navigation`, `ge0010-version-sync`) + `11` Module Catalog Validator (`validate_catalog.test.cjs`) — reported separately, NEVER conflated.
   - **Production-Import tests:** `>= 207` baseline (`212` including `REG-PREPUSH-001` navigation race & PHI regression tests).
   - **Chromium E2E:** `>= 44` baseline (`48` including `navigation-race-and-phi.spec.ts`), executed with **`--workers=1 --retries=0`**.
   - **WebKit E2E:** `>= 44` baseline (`48` including `navigation-race-and-phi.spec.ts`), executed with **`--workers=1 --retries=0`**.
3. **Zero-Tolerance Acceptance:** `0` failed tests, `0` unresolved flaky tests, `0` unexplained crashes, `0` unauthorized skips, `0` `|| true` or timeout-inflation bypasses. If sandbox OS lacks WebKit native libraries, `prepush-gate.mjs` fails closed with status **`BLOCKED`** (never `PASS`) until verified in Ubuntu 24.04 / CI.
4. **Remote Boundary:** Local hooks are bypassable; owner-authorized GitHub Branch Protection + required PR review + required CI + protected release environments (`docs/engineering/GITHUB_BRANCH_PROTECTION_POLICY.md`) are mandatory.

---

## 4. Continuity 069 — Verified Build `415` Permanent Engineering Lock (`398/398 PASS` — `2026-12-01`)

- **Verified Published Baseline:** Version `4.18.0` · **Build `415`** (`releaseSequence: 415`, `versionCode: 415`) · Release ID `v4.18.0-8d2adfeac7` · HEAD `9bb1949ce868815786bbbe39910a9be6e97b5d1e` · **CI `#183`: SUCCESS** · **Deploy `#105`: SUCCESS** (`398/398 PASS` in BOTH workflows).
- **Updated Non-Regressing Test Floor (`398` Verified Test Identities):**
  - `11` Catalog (`tests/validate_catalog.test.cjs`)
  - `68` Standalone (`clinic-audit`, `v10-sw-navigation`, `ge0010-version-sync`)
  - `221` Production (`tests/*.test.ts` including `INC004-01..08` / `REG-048`)
  - `49` Chromium E2E (`workers=1`, `retries=0`)
  - `49` WebKit E2E (`workers=1`, `retries=0`)
- **Artifact Verification:** Official Android signing verified (`com.aistudio.auditpro.kxmfzq`, `my-upload-key.jks` alias `upload`, pinned cert `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`); `47` remote web assets SHA-256 verified.
- **Permanent Pre-Push Contract:** Execute **`npm run gate:prepush -- --clean-install`** before EVERY Push on the exact final source snapshot; preserve all `398` existing test identities and every newly added regression test with ZERO failures, ZERO unresolved flaky tests, ZERO crashes, ZERO unauthorized skips, ZERO test bypass, ZERO feature loss, and ZERO data loss as a verified acceptance objective; return actual logs and exact diff for independent ChatGPT approval.
- **Active Execution Phase (`GE-0036F — FOUNDATION CLOSURE`):** Preserve Build `415`; complete actual branch protection & mandatory CI enforcement; block production promotion before successful CI for the exact approved SHA; complete mandatory clean-install enforcement; preserve every historical regression test; continue isolated evolutionary modular architecture; complete V1/V2 appointment pilot; complete module capability catalogs & versioned public contracts; continue comprehensive UI/UX & visual foundation auditing; preserve all clinical, financial, and security safeguards.

---

## 5. Continuity 070 — Fail-Closed Promotion Gate, Mandatory Clean Install & Boundary Gate (`408` Test Identities — `2026-12-01`)

- **Exact-SHA CI & Branch Protection Promotion Gate (`REG-049`):** `scripts/verify-ci-promotion-gate.mjs` runs fail-closed inside `.github/workflows/deploy.yml`, `release.yml`, and `android-apk.yml` before Candidate APK signing, Stable Android promotion, and GitHub Pages publication, rejecting failed, pending, missing, cancelled, stale, superseded, wrong-SHA, non-`main`, or unprotected-branch promotion attempts.
- **Unconditional Clean Lockfile Install:** `scripts/prepush-gate.mjs` (`CLEAN_INSTALL_MANDATORY = true`) and `.githooks/pre-push` unconditionally run clean `npm ci --no-audit --no-fund` before verification.
- **Automated Module Boundary Gate (`REG-050`):** `npm run verify:boundaries` (`scripts/verify-module-boundaries.mjs`, `48` checks) runs fail-closed in `prepush-gate.mjs`, `ci.yml`, `deploy.yml`, and `release.yml`.
- **Expanded Non-Regressing Test Matrix (`408` Test Identities):** `11` Catalog + `68` Standalone + `227` Production + `51` Chromium + `51` WebKit (`workers=1`, `retries=0`), preserving all `398` Build `415` test identities.



