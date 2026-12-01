# RELEASE CHECKLIST — MinaDental / Dendalcare (Mandatory Monotonic Build & Live Upgrade Policy)

> **Application Name:** `MinaDental`  
> **Android Application ID:** `com.aistudio.auditpro.kxmfzq`  
> **Official Upload Keystore & Alias:** `my-upload-key.jks` / alias `upload`  
> **Pinned Release Certificate SHA-256:** `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`  
> **Canonical Protected Release Environments:** `candidate-signing` -> `production-release` -> `github-pages` (strictly `refs/heads/main`)

---

## 1. Monotonic Release Identity (Zero Duplicate / Zero Downgrade / Zero Hardcoded Builds)
Before allocating a new Build Number (`versionCode` / `releaseSequence`), `scripts/ci-release-gate.mjs --compute-sequence` MUST run under the single shared concurrency lock (`group: "minadental-monotonic-release"`, `cancel-in-progress: false` across `deploy.yml`, `android-apk.yml`, and `release.yml`) and verify the strict ceiling across ALL six sources:
- [ ] **1.1** Live Web release pointer (`https://galaxy1364.github.io/Dendalcare/release-pointer.json`)
- [ ] **1.2** Live Android release pointer (`https://galaxy1364.github.io/Dendalcare/android-release-pointer.json`)
- [ ] **1.3** Live signed APK metadata (`https://galaxy1364.github.io/Dendalcare/apk-release.json`)
- [ ] **1.4** Official GitHub Releases & immutable tags (`android-latest`, `android-v<semver>-<seq>`)
- [ ] **1.5** Active/non-expired reserved Candidate workflow artifacts (`minadental-candidate-android-apk-<seq>`, `minadental-web-dist-<seq>`)
- [ ] **1.6** Local repository baseline (`public/version.json`, `app/build.gradle.kts`) and optional test-device floor (`MINA_INSTALLED_DEVICE_SEQUENCE`)

Any real deliverable change (code, UI/UX, or runtime config) MUST allocate `nextSequence > effectiveFloor`. Never hardcode a build number across separate releases, publish duplicate build numbers, or downgrade `versionCode`.

---

## 2. Single Source of Truth
Confirm identical Build Number (`releaseSequence` / `versionCode`) and coherent `semver` + `releaseId` across every layer:
- [ ] **2.1** `npm run sync:version:check` passes (`package.json`, `public/version.json`, `app/build.gradle.kts`) with zero edits to `signingConfigs` / `buildTypes` / `debug.keystore`.
- [ ] **2.2** Vite production build injects unified identity into `dist/index.html`, `dist/404.html`, `dist/version.json`, `dist/release-pointer.json`, `dist/android-release-pointer.json`, `dist/releases/<releaseId>/release-manifest.json`, `dist/sw.js`, `gh-pages-dist/`, and `app/src/main/assets/www/`.
- [ ] **2.3** CI signed Release APK emits `apk-release.json` matching exact `gitCommit`, `releaseId`, `versionName`, and `versionCode = MINA_RELEASE_SEQUENCE`.
- [ ] **2.4** Runtime `CURRENT_APP_BUILD`, `UpdateCoordinator`, `UpdateLedger`, Service Worker (`./sw.js?v=<releaseId>`), and Settings UI all consume the exact same runtime identity (`installedWeb` vs `availableRelease` vs `nativePackage` strictly separated).

---

## 3. Automatic Update Detection & Safe Live Upgrade
- [ ] **3.1** **Triggers active:** Startup (`verifyPostBoot` + `startup`), foreground resume (`visibilitychange`, `focus`, `pageshow`, Android `Lifecycle.Event.ON_RESUME` -> `minadental:native-resume`), reconnect (`online`), SW update event (`minadental:sw-update-available`), and jittered background polling.
- [ ] **3.2** **Honest version display:** Installed version and downloadable/available version are shown separately; a version is NEVER marked installed before real installation/activation and post-boot handshake proof.
- [ ] **3.3** **Android APK flow (Play Policy Compliant):** No `REQUEST_INSTALL_PACKAGES` permission, no silent binary install, no DCL. User-confirmed download of official signed `MinaDental-android.apk` hands off cleanly via OS browser/DownloadManager (`DentalCareWebView.kt` `DownloadListener` / external HTTPS release intent).
- [ ] **3.4** **Web/PWA flow:** Staging verifies exact byte sizes and SHA-256 hashes; activation respects `SafePoint` guards (unsaved clinical/draft forms & offline mutation queues are preserved and never lost).

---

## 4. Release Integrity & Artifact Promotion
- [ ] **4.1** Fail-closed audits pass: `npm audit --omit=dev --audit-level=high`, `npm run typecheck`, `npm test`, `npm run build`, `npm run verify:assets`, `node scripts/ci-release-gate.mjs --verify-local dist --verify-parity`, and E2E Playwright gates.
- [ ] **4.2** Candidate Release APK assembled strictly via `:app:assembleRelease` (NEVER `:app:assembleDebug` on Stable) using `my-upload-key.jks` (alias `upload`), verified with `apksigner` + `keytool` + `scripts/verify-apk-artifact.mjs --require-apksigner --require-keytool --forbid-debug-signing --expected-cert-sha256 bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`.
- [ ] **4.3** Exact Candidate artifact promoted without rebuild from `candidate-signing` to `production-release` and `github-pages` ONLY after approval on `refs/heads/main`.
- [ ] **4.4** `scripts/archive-android-release.mjs` archives historical tag `android-v<semver>-<seq>` immutably (no overwrite/regression), and post-deploy `scripts/ci-release-gate.mjs --verify-remote` passes against live GitHub Pages.

---

## 5. Definition of Done (DoD), Permanent Pre-Push Gate (`REG-PREPUSH-001`) & Triple Verification (`REG-027`)
A release or code change may be marked **`COMPLETED`** ONLY when `npm run gate:prepush` (`REG-PREPUSH-001`), `GATE A — Developer`, `GATE B — Clean Production`, and `GATE C — Real User` (see [`docs/engineering/QUALITY_GATES.md`](docs/engineering/QUALITY_GATES.md)) pass on the **identical final source snapshot** and ALL 8 release gates pass:
1. Code & architecture approved (`REG-PREPUSH-001` + `GATE A` + `GATE B` + `GATE C` verified on identical snapshot; independent ChatGPT technical review + explicit Owner authorization before Push)
2. Typecheck (`npm run typecheck` with zero errors), `verify:hygiene`, `verify:catalog` (`11/11`), unit/integration tests (`68+` Standalone + `212+` Production), asset verification (`npm run verify:assets`), and zero-retry browser E2E (`48+` Chromium & `48+` WebKit with `--workers=1 --retries=0`) green
3. New monotonic Build Number allocated strictly above Build `409` and all 6 authoritative sources
4. Signed artifact built & verified with pinned official certificate (`bc16ca1f...`) + APK SHA-256
5. Real in-place upgrade tested from prior installed version -> new build without uninstall
6. Web/PWA and Android APK build identities synchronized (zero stale race)
7. Installed version confirmed post-boot / post-install
8. User clinical/financial records, drafts, and offline queues 100% preserved

Any unverified gate (e.g., private keystore absent in sandbox, no physical device/ADB in sandbox, WebKit E2E blocked in local container lacking GTK-4/GStreamer, GitHub branch protection pending owner application per `docs/engineering/GITHUB_BRANCH_PROTECTION_POLICY.md`) MUST be reported explicitly as **`BLOCKED`** or **`NOT RUN`**.

---

## 6. Continuity 069 — Verified Build `415` Baseline & Permanent Pre-Push Contract (`2026-12-01`)

- **Current Verified Published Baseline (Monotonic Ceiling Floor):** Version `4.18.0` · **Build `415`** (`releaseSequence: 415`, `versionCode: 415`) · Release ID `v4.18.0-8d2adfeac7` · HEAD `9bb1949ce868815786bbbe39910a9be6e97b5d1e` · **CI `#183`: SUCCESS** · **Deploy `#105`: SUCCESS** (`398/398 PASS` in BOTH workflows: `11` Catalog + `68` Standalone + `221` Production + `49` Chromium + `49` WebKit, `workers=1`, `retries=0`; official Android signing verified `bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a`; `47` remote web assets SHA-256 verified). Any future deliverable application build MUST allocate strictly **`>= 416`** above Build `415` and all 6 authoritative sources.
- **Permanent Pre-Push Contract (Mandatory Before EVERY Push):**
  - Execute **`npm run gate:prepush -- --clean-install`** on the exact final source snapshot.
  - Preserve ALL `398` existing test identities and EVERY newly added regression test (`REG-001`..`REG-048`+).
  - Enforce **ZERO** failures, **ZERO** unresolved flaky tests, **ZERO** crashes, **ZERO** unauthorized skips, **ZERO** test bypass, **ZERO** feature loss, and **ZERO** data loss as a verified acceptance objective.
  - Return actual raw logs and exact source diff for independent ChatGPT approval and explicit Owner authorization (NO automatic Push, NO unauthorized Merge, NO unauthorized Release, NO live DB mutation).
- **Next Execution Phase (`GE-0036F — FOUNDATION CLOSURE`):** (1) Preserve Build `415`; (2) Complete actual branch protection & mandatory CI enforcement; (3) Prevent production promotion before successful CI for the exact approved SHA; (4) Complete mandatory clean-install enforcement; (5) Preserve every historical regression test; (6) Continue isolated evolutionary modular architecture; (7) Complete V1/V2 appointment pilot; (8) Complete module capability catalogs & versioned public contracts; (9) Continue comprehensive UI/UX & visual foundation auditing; (10) Preserve all clinical, financial, and security safeguards.


