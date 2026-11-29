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
