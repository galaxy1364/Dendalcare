# Dendalcare — mandatory development coordination

Owner directive: ChatGPT and Google AI Studio/Gemini must work on one shared project, never independently overwrite each other's changes.

Canonical coordination record: https://github.com/galaxy1364/Dendalcare/issues/4
Canonical source: GitHub galaxy1364/Dendalcare.
Database: Supabase project npzcweiphmyhtzxxnlov (development).

## Required workflow (all agents)
1. Before editing, read this file, GEMINI.md, docs/architecture/V12-development-coordination.md and the latest coordination record; inspect current main HEAD, active branch/PR, pending AI Studio changes, and actual migration history. If a source is inaccessible, report it; never guess.
2. One writer at a time. Declare owner, scope, branch and base commit in the coordination record before editing. Other agents review only until an explicit handoff. Work on the designated branch; never silently switch to main, overwrite unsynced AI Studio files, or force push.
3. Before touching shared database or deployments, confirm target project and pending migrations. Never replay already applied SQL, fabricate data, or expose credentials. Treat Git migration files and the live migration ledger as separate evidence to reconcile.
4. For each change, record files, rationale, commit SHA, migration IDs, live actions, test evidence, known issues, and next owner. Give the other agent a handoff with links and exact instructions. If direct delivery is unavailable, provide the handoff to the user for pasting into AI Studio; do not claim it was delivered.
5. Before merge, reconcile overlapping PRs and verify typecheck, build, unit tests, real browser tests, authorization and database checks as relevant. Require review and passing checks. Do not bypass checks or claim zero errors.
6. Do not change main or deploy unless scope and checks justify it. If AI Studio cannot select the branch or has uncommitted edits, stop and export/preserve them before syncing. Never resolve all conflicts blindly.
7. After handoff, release the writer role in the coordination record. This is a human/agent protocol, not a server-enforced lock. GitHub branch protection should enforce merge gates where supported.

Project scope: preserve working Persian RTL mobile QBank layout, dynamic Aurora, clinical and financial truth, security, recovery and platform capabilities. No real patient data in development. Keep future schema changes versioned and reversible where possible.

## Protected engineering baseline & permanent engineering memory (Mandatory Read-Before-Work)
Read [docs/engineering/MASTER_PROTOCOL.md](docs/engineering/MASTER_PROTOCOL.md), [docs/engineering/ENGINEERING_MEMORY.md](docs/engineering/ENGINEERING_MEMORY.md), [docs/engineering/REGRESSION_REGISTRY.md](docs/engineering/REGRESSION_REGISTRY.md) (`REG-001`..`REG-027`), [docs/engineering/QUALITY_GATES.md](docs/engineering/QUALITY_GATES.md), [docs/engineering/STANDARDS_REGISTRY.md](docs/engineering/STANDARDS_REGISTRY.md), [docs/engineering/RELEASE_INCIDENTS.md](docs/engineering/RELEASE_INCIDENTS.md), [docs/engineering/SESSION_CONTINUITY.md](docs/engineering/SESSION_CONTINUITY.md), and [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) before any task. Their release, clinical safety, RTL, Triple Verification (`REG-027`: `GATE A — Developer`, `GATE B — Clean Production`, `GATE C — Real User`), and regression requirements (`REG-001` through `REG-027`, `ENT-001` through `ENT-018`) are mandatory. Every resolved defect must receive automated regression coverage where feasible or a mandatory verification gate. CI evidence and the latest coordination record override historical snapshots. Never claim a document enforces repository permissions or that Google AI Studio's internal conversational memory is permanently locked.

## Mandatory Monotonic Build & Live Upgrade Policy (Permanent)
- Every verified change to a deliverable application build MUST receive a new strictly monotonic Build Number (`versionCode` / `releaseSequence`) larger than: live Web pointer, live APK metadata (`apk-release.json`), latest official Android release (`android-release-pointer.json` + `android-latest` / `android-v*`), active reserved Candidate artifacts, local repo baseline, and test-device installed version. Duplicate published builds, hardcoded builds, and downgrades are strictly prohibited.
- All release workflows (`deploy.yml`, `android-apk.yml`, `release.yml`) MUST share concurrency group `"minadental-monotonic-release"` (`cancel-in-progress: false`).
- Keep ONE Single Source of Truth for Build identity (`package.json` / `public/version.json` / `app/build.gradle.kts` / `release-pointer.json` / manifests / `apk-release.json` / `UpdateCoordinator` / `UpdateLedger` / Service Worker / Settings UI), while cleanly separating installed vs. available-to-download versions.
- Automatic update detection runs on launch, foreground/background resume (including Android `ON_RESUME` -> `minadental:native-resume`), reconnect, and intervals. Android upgrades preserve user data, keep the original `my-upload-key.jks` (`upload`, cert `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`) and Application ID `com.aistudio.auditpro.kxmfzq`, never add `REQUEST_INSTALL_PACKAGES`, and require explicit user install confirmation.
- Definition of Done: a release step is `COMPLETED` ONLY when `GATE A`, `GATE B`, and `GATE C` pass on the same source snapshot, code is approved, tests pass, a new monotonic build is allocated, signed artifact & SHA-256 verify, real upgrade & data preservation are confirmed, and Web/PWA + Android are synchronized; any unverified gate MUST be reported explicitly as `BLOCKED` or `NOT RUN`.

