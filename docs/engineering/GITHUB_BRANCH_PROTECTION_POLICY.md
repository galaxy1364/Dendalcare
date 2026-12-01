# MINADENTAL — GITHUB BRANCH PROTECTION & RELEASE ENFORCEMENT POLICY (`REG-PREPUSH-001`)

> **Target Repository:** `galaxy1364/Dendalcare`  
> **Protected Branch:** `main`  
> **Current Independently Verified Remote State (2026-12-01):** `main` reports `protected=false`; repository rulesets empty. **Owner action required to apply.**  
> **Security Boundary Notice:** Local Git hooks (`.githooks/pre-push`) and local scripts (`npm run gate:prepush`) are bypassable developer preflight tools and **NOT** a security boundary. Remote GitHub Branch Protection + Required PR Reviews + Required CI Status Checks + Protected Environments are mandatory.

---

## 1. Required `main` Branch Protection Payload (Owner Authorization)

Apply via GitHub Settings -> Branches -> Branch protection rules (or `gh api` below):

```json
{
  "required_status_checks": {
    "strict": true,
    "contexts": [
      "Typecheck, Deterministic Build, Font/Asset Graph & Playwright E2E"
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": false,
    "require_last_push_approval": true,
    "required_approving_review_count": 1
  },
  "restrictions": null,
  "required_linear_history": false,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "block_creations": false,
  "required_conversation_resolution": true,
  "lock_branch": false
}
```

### Owner CLI Command (Run ONLY After Owner Review & Authorization)

```bash
gh api \
  --method PUT \
  -H "Accept: application/vnd.github+json" \
  /repos/galaxy1364/Dendalcare/branches/main/protection \
  --input docs/engineering/github-branch-protection.json
```

*(Or paste the JSON payload directly via `gh api ... --input -`.)*

---

## 2. Protected GitHub Release Environments (Mandatory Required Reviewers)

Configure required reviewers and deployment branch policy (`main` ONLY) for all three production release environments in GitHub Settings -> Environments:

| Environment | Purpose | Deployment Branch Policy | Required Reviewers | Additional Safeguard |
|---|---|---|---|---|
| `candidate-signing` | Builds signed Candidate APK (`my-upload-key.jks`, pinned cert `bc16ca1f...3bc71a`) from exact CI-verified Web bundle | `main` only | Project Owner (`galaxy1364`) | Never allows debug signing (`--forbid-debug-signing`) |
| `production-release` | Promotes exact verified Candidate APK artifact to `android-latest` & immutable `android-v<semver>-<seq>` without rebuild | `main` only | Project Owner (`galaxy1364`) | Re-verifies exact APK SHA-256 + `apksigner` + `keytool`; requires owner physical device upgrade verification prior to approval |
| `github-pages` | Publishes synchronized Web PWA + coherent `apk-release.json` using unique artifact `minadental-pages-<seq>-<run_id>-<run_attempt>` | `main` only | Project Owner (`galaxy1364`) | Pre-deploy stale guard + post-deploy live HTTP/MIME/SHA-256 verification |

---

## 3. Workflow Execution & Promotion Binding

1. **Pull Requests targeting `main`:** `.github/workflows/ci.yml` executes clean `npm ci`, secret scan, `verify:hygiene`, `sync:version:check`, fail-closed `npm audit --omit=dev --audit-level=high`, `typecheck`, `verify:catalog`, production build + parity check, `verify:assets`, `npm test` (68+ standalone & 212+ production-import tests), and full Chromium + WebKit Playwright E2E with `--workers=1 --retries=0`.
2. **Merge to `main`:** Blocked until required CI check succeeds on the **exact merge candidate SHA**, all review conversations are resolved, and stale approvals are dismissed upon any new commit.
3. **Production Deployment (`.github/workflows/deploy.yml`):** Bound to the exact approved `main` commit SHA and single concurrency lock `"minadental-monotonic-release"`, building Candidate APK first (`candidate-signing`), gating Stable promotion (`production-release`), and synchronizing GitHub Pages (`github-pages`) strictly after live verification.

---

## 4. Verification Checklist After Owner Application

Run read-only verification and record raw output in Coordination Issue `#4`:

```bash
gh api /repos/galaxy1364/Dendalcare/branches/main --jq '{protected: .protected, protection_url: .protection_url}'
gh api /repos/galaxy1364/Dendalcare/branches/main/protection --jq '{strict: .required_status_checks.strict, checks: .required_status_checks.contexts, enforce_admins: .enforce_admins.enabled, force_pushes: .allow_force_pushes.enabled, deletions: .allow_deletions.enabled, approvals: .required_pull_request_reviews.required_approving_review_count}'
gh api /repos/galaxy1364/Dendalcare/environments --jq '.environments[] | {name, protection_rules}'
```

---

## 5. Continuity 070 Automated Fail-Closed Enforcement (`REG-049`)

- **Executable Payload on Disk:** `docs/engineering/github-branch-protection.json` now stores the exact verified JSON payload consumed by the Owner CLI command in Section 1.
- **Fail-Closed Promotion Gate (`scripts/verify-ci-promotion-gate.mjs`):** Wired into `.github/workflows/deploy.yml`, `.github/workflows/release.yml`, and `.github/workflows/android-apk.yml` (stable channel). Production promotion is **hard-blocked** unless:
  1. Target ref is strictly `refs/heads/main` and target SHA is a valid 40-char commit hash;
  2. Latest `ci.yml` workflow run AND mandatory check run (`Typecheck, Deterministic Build, Font/Asset Graph & Playwright E2E`) for that **EXACT SHA** have `status === 'completed'` and `conclusion === 'success'` (rejecting failed, pending, missing, cancelled, stale, superseded, or another-SHA runs);
  3. GitHub `GET /repos/galaxy1364/Dendalcare/branches/main` reports `protected === true` with the mandatory CI check configured in `required_status_checks.contexts` (`--require-branch-protection`).
- **Honest External Status:** Applying `docs/engineering/github-branch-protection.json` and configuring GitHub Environments (`candidate-signing`, `production-release`, `github-pages`) requires repository Owner authorization in GitHub and remains **OPEN — PENDING OWNER APPLICATION** until verified via Section 4.

