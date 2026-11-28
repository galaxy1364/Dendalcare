# KNOWN ISSUES — MinaDental / Dendalcare (`v4.18.0` / GE-0034 RC `#309`)

> **Timestamp:** `2026-11-28T18:40:00Z`  
> **Active Branch:** `feat/ge0019-adaptive-shell` (PR `#17`)  
> **Release Candidate Sequence:** `v4.18.0` (`#309`, `buildId: v4.18.0-2cf227d18d`, `androidVersionCode: 309`)

---

## 1. Release Hardening Items Closed in GE-0034

| Issue ID | Description | GE-0034 Resolution | Current Status |
|---|---|---|---|
| **AUD-GE34-01** | Simultaneous IndexedDB + `localStorage` failure during logout purge could drop the single-channel sentinel, and open sibling tabs needed immediate revocation. | Added multi-channel zero-PHI pending-purge fence (`localStorage` + `sessionStorage` + `document.cookie` `SameSite=Strict` + Web `CacheStorage`), IDB revoked key tombstone, cryptographic `opaqueSessionId` AAD binding (`PURGE_SENTINEL_STORAGE_FAILED` fail-closed across reopen even under total storage failure), synchronous pre-await save fence, and cross-tab `BroadcastChannel` + `storage` revocation (`P0-GE0034 #20` + 3-tab E2E Test #8 on Chromium & WebKit). | **FIXED & VERIFIED (GE-0034)** |
| **AUD-GE34-02** | `deploy.yml` bypassed `npm audit` with `\|\| true`, allowed Debug APK fallback (`allow_debug_preview`), and lacked protected `production-release` approval + `refs/heads/main` branch guards. | Removed all `\|\| true` audit/browser bypasses, stripped all Debug APK fallback from `deploy.yml`, defaulted `android-apk.yml` to `stable` with `--prerelease` isolation for `debug-preview`, and enforced `refs/heads/main` + approval environments across all 4 workflows (`P0-GE0034 #21`). | **FIXED IN WORKFLOWS (GE-0034)** |
| **AUD-GE34-03** | Full Chromium & WebKit regression (including `release-gate.spec.ts` + new multi-tab test) had not been re-run after GE-0033 targeted run. | Executed complete `40/40` Chromium (`--workers=1`) + `40/40` WebKit (`--workers=1`) = **`80/80 PASS`** with `80` verified trace ZIPs and WebKit memory profile. | **FIXED & VERIFIED (GE-0034)** |

---

## 2. Active Sandbox Blockers & Explicit `NOT RUN` Release Gates (Require Owner / Protected CI Action After Audit Approval)

| ID | Category | Constraint / Honest Boundary | Next Required Action |
|---|---|---|---|
| **BLK-GE34-01** | **Signed Release APK (`my-upload-key.jks`)** | **BLOCKED / NOT RUN IN SANDBOX:** The private upload keystore (`my-upload-key.jks`, alias `upload`) and passwords (`STORE_PASSWORD`, `KEY_PASSWORD`, `ANDROID_KEYSTORE_BASE64`) do NOT exist in this sandbox container. Release Kotlin/resources/lintVital compilation passed (`EXIT 0`) and `:app:assembleRelease` failed closed (`EXIT 1`) without substituting `debug.keystore`. | After independent audit approval & merge to protected `main`, run `deploy.yml` / `android-apk.yml` (`channel: stable`) inside protected GitHub Environment `production-release` (or run `gradle :app:assembleRelease` + `scripts/verify-apk-artifact.mjs --forbid-debug-signing` on Owner machine holding `my-upload-key.jks`). |
| **BLK-GE34-02** | **Authenticated Isolated Supabase Auth E2E** | **NOT RUN IN SANDBOX:** No Docker daemon, `supabase` CLI, `gotrue` binary, or separate isolated Supabase Auth project credentials exist in this container; zero writes are strictly enforced on shared dev project `npzcweiphmyhtzxxnlov`. Read-only live GoTrue probe (`/auth/v1/health`, `/auth/v1/settings`, ES256 JWKS, anon `401/42501`, forged JWT `403/bad_jwt`) + Local PG15 `115/115` clean/V12-upgrade suite (`auth.*` JWT shim) passed. | Execute authenticated multi-role Sign-In / Refresh / Logout / Revocation E2E against a dedicated isolated Supabase Auth staging project (or Docker `supabase start`) before production promotion. |
| **BLK-GE34-03** | **GitHub Repository Settings (Branch Protection & Required Reviewers)** | **NOT RUN IN SANDBOX:** Workflow YAML gates are enforced & tested (`P0-GE0034 #21`), but GitHub Repository Branch Protection (`main`) and Environment Required Reviewers (`production-release`, `production`, `github-pages`) require Owner admin privileges on GitHub. | Project Owner verifies/applies settings documented in `docs/architecture/CI-CD-BRANCH-PROTECTION-AND-RELEASE-APPROVAL.md`. |
| **BLK-GE34-04** | **Device Install / Upgrade (`308 -> 309`) / Data Preservation / Rollback** | **NOT RUN IN SANDBOX:** No Android emulator, ADB, or Official Upload-Keystore Signed Release APK `#309` in sandbox. | Test upgrade over official build `308` on physical Android device using the upload-keystore-signed `#309` APK before broad rollout. |
| **ENV-001** | **Governance Lock** | `NO PUSH — NO MERGE — NO DEPLOY — NO RELEASE UNTIL APPROVED`. | Deliver independent RC archive `minadental-ge0034-final-release-hardening.zip` for ChatGPT independent audit. |
