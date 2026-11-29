# MinaDental — protected engineering baseline

Canonical repository: galaxy1364/Dendalcare. Coordination: https://github.com/galaxy1364/Dendalcare/issues/4.

## Non-negotiable rules
- Before any write, read AGENTS.md, GEMINI.md, this protocol, current main and the latest coordination record. Verify actual SHA, PR state, CI and release evidence; do not treat an AI Studio preview as canonical.
- One writer at a time. ChatGPT owns the active GE-0015 branch until explicit release of the role. Gemini is read-only unless the owner assigns a new scope in the coordination record. Preserve/export unsynced AI Studio work before switching. Never push main, force-push or merge stale branches blindly.
- Changes use isolated branches, reviewed PRs and passing required CI. Never remove or weaken tests/security to obtain a green check. Record exact head/base and live evidence. Repository rulesets/branch protection must be configured and independently verified by an administrator; these documents do not enforce a lock.
- Preserve release fixes GE-0010 through GE-0014 (PRs #6–#9): monotonic sequence, version parity, pinned Gradle 9.3.1 compatible with AGP, real APK assembly, fail-closed apksigner verification, SHA-256 and version-specific release archives. Never replace the existing Android upload key or expose secrets. Stable APKs must not use debug signing. Never overwrite historical archives.
- Shared source identity for Web/PWA, APK/AAB, future iOS/iPadOS and Windows. Apple signing/provisioning and AAB/IPA/MSIX are not yet verified production capabilities. Do not label web launchers or profiles as native binaries. Web update ECDSA signing is still pending independent verification; HTTPS/SHA-256 alone is not a signed manifest.
- Clinical UI: preserve Persian RTL, Aurora/QBank identity, native adaptive shell and responsive design. Use meaningful whitespace, semantic statuses, accessible names, keyboard support, touch targets and WCAG 2.2 AA as a verification target, not an unproven certification. Validate small/mobile, tablet and desktop layouts. Prefer shared components over duplicate UI.
- Clinical stage review/confirmation must not mutate or falsely complete a record. Genuine completion needs authorized server-confirmed operations and audit evidence scoped to the active encounter. Never imply a local click is server confirmation or independent second-person authorization.
- Protect clinical/financial data. No uninstall, clear-storage, offline queue deletion or destructive migrations before verified recovery. Reconcile actual Supabase ledger and authorization, no unverified schema replay. No patient data or signing keys in public repository or logs.

## Verified baseline (2026-11-27)
- main: a4643e24495f841b709b211714166e579a327a99 (GE-0014).
- Unified deployment 45985649628 and main CI 45985649672 succeeded. Live web v4.18.0-5b59380970 (#307), 63 SHA-256 verified assets. APK signed with production key, apksigner v2 verified. Versioned public archives android-v4.18.0-306 and android-v4.18.0-307, latest alias #307.
- APK #307 SHA-256 f7d07c88db10e04b3e716a006615c184b80eefcde8abd91905faac9b3ae1072f.
- Physical installation, actual authenticated clinical/financial workflows, migration ledger reconciliation, old debug-to-production recovery and web manifest signing remain unverified. Do not delete existing installations.
- GE-0015 PR #10 is pending review/CI; shared RTL clinical stepper uses two-step review before navigation only. CI run 45986925928 failed due to ambiguous chart button selector on both browsers and a separate WebKit cold/warm release-pointer transient failure. Preserve strict cold/warm test. Verify fresh CI before merge.

## Mandatory Monotonic Build & Live Upgrade Policy (Permanent Baseline)
- **Monotonic Release Identity:** Every verified change to a deliverable build allocates a strictly higher Build Number (`versionCode` / `releaseSequence`) via `scripts/ci-release-gate.mjs --compute-sequence` across: Web `release-pointer.json`, Android `android-release-pointer.json`, `apk-release.json`, GitHub Releases (`android-latest`, `android-v*`), reserved Candidate workflow artifacts, local repo baseline, and test-device installed version (`MINA_INSTALLED_DEVICE_SEQUENCE`). All release workflows share concurrency lock `"minadental-monotonic-release"` (`cancel-in-progress: false`). Hardcoded builds, duplicate published builds, and downgrades are forbidden.
- **Single Source of Truth:** Web (`package.json`, `public/version.json`, `release-pointer.json`, `release-manifest.json`, `sw.js`, `CURRENT_APP_BUILD`, `UpdateCoordinator`, `UpdateLedger`, Settings UI) and Android (`app/build.gradle.kts` `versionCode`/`versionName`, `apk-release.json`) bind to one shared Build Number per release while strictly separating installed vs. available-to-download versions.
- **Automatic Update Detection & Safe Live Upgrade:** `UpdateCoordinator` checks on launch, background resume (`visibilitychange`, `focus`, `pageshow`, Android `ON_RESUME` -> `minadental:native-resume`), reconnect, and intervals. Web/PWA stages SHA-256 verified bytes and activates cleanly at Safe Points without losing clinical/draft forms or offline queues. Android keeps original `my-upload-key.jks` (`upload`, pinned SHA-256 `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`) and `com.aistudio.auditpro.kxmfzq`, never adds `REQUEST_INSTALL_PACKAGES`, and downloads/installs signed APKs only with explicit user confirmation.
- **Definition of Done (DoD):** See `RELEASE_CHECKLIST.md`. Never report `COMPLETED` unless code, tests, new monotonic build allocation, signed artifact verification, real upgrade test, Web+Android synchronization, installed confirmation, and data preservation are all verified; mark unmet gates explicitly `BLOCKED` or `NOT RUN`.

Update this baseline or append a dated evidence record after each accepted release. The latest verified main/CI and Issue #4 supersede historical snapshot claims.

## Verified baseline (2026-11-29 — Checkpoint Version 054 / Build 401 Verified Live)
- **Canonical `main` commit:** `d26b0ee58efd24d7ae80b86770d9fd9494a51100` (`4.18.0` **Build `401`**, Release ID `v4.18.0-5f5d510e81`).
- **GitHub Release Workflow:** Run `46310549423` succeeded across all 5 jobs: Web allocation/verification (`141495726742`), Android signed candidate (`141497265757`), Stable Android promotion (`141497948251`), Unique Pages artifact preparation (`141498146596`), and Live Pages deployment (`141498245869`).
- **Verified Automated Suite (`341/341 PASS`):** `68/68` Standalone + `185/185` Production (including `V8-16..V8-18`) + `44/44` Chromium + `44/44` WebKit (`88/88` browser tests green on `ubuntu-24.04`). Live remote health gate passed for Build `401` (`45` SHA-256 verified assets at `2026-11-29T21:18:32.484Z`).
- **Verified APK Identity (`android-v4.18.0-401` / `android-latest`):** SHA-256 `da7335539d45d5e5805c077e01ba7ec2fb10f993bbfc2f9b46506e156fb2baca`, signed with pinned official certificate `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a` (`apksigner` v2 verified, `debug: false`, Application ID `com.aistudio.auditpro.kxmfzq`, keystore `my-upload-key.jks`, alias `upload`).
- **Physical Device Installation & Data Preservation:** `NOT INDEPENDENTLY VERIFIED` (pending Owner physical device upgrade confirmation).

## Permanent Engineering Memory & Regression Registry (Mandatory Read-Before-Work)
Before starting any task, every agent MUST read these canonical engineering memory documents alongside `AGENTS.md`, `GEMINI.md`, and `RELEASE_CHECKLIST.md`:
1. [docs/engineering/ENGINEERING_MEMORY.md](ENGINEERING_MEMORY.md) — Institutional architectural invariants, Build 401 baseline, and division of authority.
2. [docs/engineering/REGRESSION_REGISTRY.md](REGRESSION_REGISTRY.md) — Canonical registry `REG-001` through `REG-027` mapping every historical defect to its permanent fix and automated test gate.
3. [docs/engineering/QUALITY_GATES.md](QUALITY_GATES.md) — Mandatory Triple Verification (`REG-027`: `GATE A — Developer`, `GATE B — Clean Production`, `GATE C — Real User`) and active enterprise controls (`ENT-001`..`ENT-018`).
4. [docs/engineering/STANDARDS_REGISTRY.md](STANDARDS_REGISTRY.md) — Enforced engineering standards (WCAG 2.2 AA, WAI-ARIA APG, DTCG, ISO 3950, HL7 FHIR semantics, OWASP ASVS/MASVS/API, Core Web Vitals).
5. [docs/engineering/RELEASE_INCIDENTS.md](RELEASE_INCIDENTS.md) — Release history (`Build 306`..`Build 401`) and post-mortems (`INC-001`..`INC-003`).
6. [docs/engineering/SESSION_CONTINUITY.md](SESSION_CONTINUITY.md) — Active session checkpoint, explicit truth table (`PASS` / `NOT RUN` / `BLOCKED`), and next-action handoff ledger.

