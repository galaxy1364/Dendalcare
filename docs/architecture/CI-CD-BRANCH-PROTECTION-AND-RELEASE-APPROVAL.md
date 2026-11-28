# GE-0034 — CI/CD Hardening, Branch Protection & Release Approval Policy

- **Repository:** `galaxy1364/Dendalcare`
- **Protected Production Branch:** `main` (`refs/heads/main`)
- **Workflows Hardened in GE-0034:** `.github/workflows/deploy.yml`, `.github/workflows/android-apk.yml`, `.github/workflows/release.yml`, `.github/workflows/ci.yml`

---

## 1. Workflow-Level Security Gates Enforced in Code (Verified in `P0-GE0034 #21`)

1. **Zero Dependency Security Audit Bypass:**
   - Removed `|| true` from `npm audit --omit=dev --audit-level=high` in `deploy.yml` (fail-closed on any high/critical production vulnerability).
   - Removed `|| true` from `npx playwright install --with-deps chromium webkit` in `deploy.yml`.
   - Added fail-closed `npm audit --omit=dev --audit-level=high` and `npm run sync:version:check` to `ci.yml` so pull requests fail before merge.
2. **Prohibition of Debug APK in Stable Releases:**
   - Removed `allow_debug_preview` and all `assembleDebug` / `qa_debug_preview_keystore` fallback code from `deploy.yml`.
   - `deploy.yml` Job 2 (`build_verify_and_publish_android`) fails closed (`exit 1`) unless `ANDROID_KEYSTORE_BASE64`, `STORE_PASSWORD`, and `KEY_PASSWORD` secrets are present, builds `:app:assembleRelease` exclusively, and runs `scripts/verify-apk-artifact.mjs --require-apksigner --require-keytool --forbid-debug-signing`.
   - `android-apk.yml` defaults strictly to `channel = stable`, fails closed on missing upload keystore secrets, enforces `--forbid-debug-signing` on `stable`, and isolates manual QA `debug-preview` builds behind `--prerelease` + `android-debug-preview` tag (never `android-latest`).
3. **Branch Guard & Mandatory Release Approval Environments:**
   - `deploy.yml`: Both `build_verify_and_publish_android` (`environment: production-release`) and `deploy_pages_and_verify_live` (`environment: github-pages`) enforce `if: github.ref == 'refs/heads/main'` plus a runtime `GITHUB_REF == "refs/heads/main"` check.
   - `android-apk.yml`: `stable` requires `environment: production-release` and `GITHUB_REF == "refs/heads/main"`.
   - `release.yml`: `production-promotion` requires `environment: production` and `inputs.channel == 'stable' && github.ref == 'refs/heads/main'`.

---

## 2. Required GitHub Repository Settings (Owner Action Prior to Production Release)

> **Status in Sandbox:** `NOT RUN` (GitHub repository admin API is unreachable from this isolated sandbox; must be confirmed/applied by Project Owner in GitHub Settings -> Branches & Environments).

### Branch Protection Rule for `main`
- Require a pull request before merging (no direct pushes to `main`).
- Require at least **1 approving review** (Code Owners / Independent Auditor sign-off) and **Dismiss stale pull request approvals when new commits are pushed**.
- Require status checks to pass before merging: `Typecheck, Deterministic Build, Font/Asset Graph & Playwright E2E` (`ci.yml`) + require branches to be up to date before merging.
- Restrict who can push to matching branches; block force pushes (`allow_force_pushes: false`) and block branch deletion (`allow_deletions: false`).
- Enforce all rules for administrators (`enforce_admins: true`).

### GitHub Environments Protection Rules
- **`production-release`** (used by `deploy.yml` & `android-apk.yml` stable):
  - **Required Reviewers:** Project Owner (mandatory manual approval click before signing/publishing APK).
  - **Deployment Branches:** Protected branches only (`main`).
  - **Environment Secrets:** `ANDROID_KEYSTORE_BASE64`, `STORE_PASSWORD`, `KEY_PASSWORD` scoped exclusively to `production-release` (never exposed to PRs or `qa-preview`).
- **`production`** & **`github-pages`** (used by `release.yml` & `deploy.yml` Web Pages deploy):
  - **Required Reviewers:** Project Owner.
  - **Deployment Branches:** `main` only.
