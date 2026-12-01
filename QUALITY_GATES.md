# MINADENTAL — QUALITY GATES (`QUALITY_GATES.md`)

Canonical Reference: See [`docs/engineering/QUALITY_GATES.md`](docs/engineering/QUALITY_GATES.md) for the complete `REG-027 — TRIPLE VERIFICATION & REAL USER GATE` specification (`GATE A — Developer`, `GATE B — Clean Production`, `GATE C — Real User`), Monotonic Build & Live Upgrade Policy (`minadental-monotonic-release`, Build `401` baseline), and active enterprise controls `ENT-001` through `ENT-018`.

## Quick Executable Preflight Commands

- **GATE A (Developer & Monotonic Version Parity)**:
  ```bash
  npm run sync:version:check && npm run typecheck && npm run build && npm test
  ```
- **GATE B (Clean Production & Asset SHA-256 Verification)**:
  ```bash
  npm run verify:assets && npx playwright test --project=chromium --workers=1
  ```
- **GATE C (Real User Live Preview & Synthetic Verification)**:
  - Live Preview: `https://ais-dev-wyvbgckxrqjldm6ki3ggew-389192523376.europe-west2.run.app`
  - Isolated Synthetic Component Lab: `https://ais-dev-wyvbgckxrqjldm6ki3ggew-389192523376.europe-west2.run.app/?next_lab=1#/dashboard`

## Continuity 069 — Permanent Pre-Push Contract & Verified Build `415` Baseline (`398/398 PASS`)

- **Verified Published Baseline (`2026-12-01`):** Version `4.18.0` · **Build `415`** (`v4.18.0-8d2adfeac7`, HEAD `9bb1949ce868815786bbbe39910a9be6e97b5d1e`) · **CI `#183`: SUCCESS** · **Deploy `#105`: SUCCESS** (`398/398 PASS` in BOTH workflows: `11` Catalog + `68` Standalone + `221` Production + `49` Chromium + `49` WebKit; `workers=1`, `retries=0`; official Android signing verified `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`; `47` remote web assets SHA-256 verified).
- **Mandatory Pre-Push Command (Before EVERY Push):**
  ```bash
  npm run gate:prepush -- --clean-install
  ```
- **Non-Negotiable Acceptance Rules:** Execute all mandatory tests on the exact final source snapshot; preserve all `398` existing test identities and every newly added regression test (`REG-001`..`REG-048`+); ZERO failures, ZERO unresolved flaky tests, ZERO crashes, ZERO unauthorized skips, ZERO test bypass, ZERO feature loss, and ZERO data loss as a verified acceptance objective. Return actual logs and exact diff for independent ChatGPT approval before Push.

