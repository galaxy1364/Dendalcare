#!/usr/bin/env node
/**
 * MinaDental — Fail-Closed Exact-SHA CI & Branch Protection Promotion Gate (GE-0036F / Continuity 070)
 *
 * Prevents production promotion (Candidate APK signing, Stable Android release,
 * GitHub Pages deployment) unless ALL of the following hold for the EXACT target SHA:
 *   1. Target ref is strictly `refs/heads/main` and target SHA is a 40-char lowercase hex commit SHA.
 *   2. Mandatory CI workflow (`ci.yml`) has a completed run with `head_sha === targetSha`
 *      and `conclusion === 'success'` — AND the latest run for `targetSha` is that successful run
 *      (never failed, pending, in_progress, queued, cancelled, timed_out, stale, missing, or another SHA).
 *   3. Mandatory CI check run (`Typecheck, Deterministic Build, Font/Asset Graph & Playwright E2E`)
 *      for `targetSha` has `status === 'completed'` and `conclusion === 'success'`, with ZERO
 *      matching failed/pending/cancelled/stale check runs on the latest check suite for `targetSha`.
 *   4. When `--require-branch-protection` is enabled, GitHub branch `main` MUST report
 *      `protected === true` and list the mandatory CI check in `required_status_checks.contexts`.
 *
 * Fail-closed on any missing token, non-200 HTTP response, network error, timeout, or mismatch.
 */

import path from 'node:path';

const COMMIT_SHA_RE = /^[0-9a-f]{40}$/;

export const DEFAULT_REQUIRED_WORKFLOW = 'ci.yml';
export const DEFAULT_REQUIRED_CHECK_NAME =
  'Typecheck, Deterministic Build, Font/Asset Graph & Playwright E2E';

const TERMINAL_BAD_CONCLUSIONS = new Set([
  'failure',
  'cancelled',
  'timed_out',
  'action_required',
  'startup_failure',
  'stale',
  'skipped',
  'neutral',
]);

const PENDING_STATUSES = new Set([
  'queued',
  'in_progress',
  'waiting',
  'requested',
  'pending',
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function defaultHeaders(token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'MinaDental-Release-Governance-Gate/1.0',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function parseTimestamp(iso) {
  const ms = Date.parse(String(iso || ''));
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Pure deterministic evaluator for workflow runs + check runs against one exact SHA.
 * Exported directly for unit & fault-injection testing.
 */
export function evaluateExactShaCiState({
  targetSha,
  requiredCheckName = DEFAULT_REQUIRED_CHECK_NAME,
  workflowRuns = [],
  checkRuns = [],
}) {
  const normalizedSha = String(targetSha || '').trim().toLowerCase();
  if (!COMMIT_SHA_RE.test(normalizedSha)) {
    return {
      ok: false,
      retryable: false,
      code: 'INVALID_TARGET_SHA',
      reason: `Target SHA must be a 40-char lowercase hex commit hash, got: ${JSON.stringify(targetSha)}`,
    };
  }

  // Strictly match ONLY runs belonging to targetSha (reject runs from any other SHA!)
  const allRuns = Array.isArray(workflowRuns) ? workflowRuns : [];
  const matchingShaRuns = allRuns.filter(
    (r) => String(r?.head_sha || '').trim().toLowerCase() === normalizedSha
  );

  if (matchingShaRuns.length === 0) {
    const foreignShas = allRuns
      .map((r) => String(r?.head_sha || '').trim().slice(0, 10))
      .filter(Boolean);
    return {
      ok: false,
      retryable: false,
      code: foreignShas.length > 0 ? 'CI_RUN_SHA_MISMATCH' : 'CI_RUN_MISSING',
      reason:
        foreignShas.length > 0
          ? `No CI workflow run found for exact SHA ${normalizedSha} (only found runs for other SHAs: ${foreignShas.join(', ')})`
          : `No mandatory CI workflow run found for exact SHA ${normalizedSha}`,
    };
  }

  // Sort newest first by run_number / created_at / id so an older green run CANNOT mask a newer failure/pending run!
  const sortedRuns = [...matchingShaRuns].sort((a, b) => {
    const tDiff = parseTimestamp(b?.created_at) - parseTimestamp(a?.created_at);
    if (tDiff !== 0) return tDiff;
    const nDiff = Number(b?.run_number || 0) - Number(a?.run_number || 0);
    if (nDiff !== 0) return nDiff;
    return Number(b?.id || 0) - Number(a?.id || 0);
  });

  const latestRun = sortedRuns[0];
  const latestStatus = String(latestRun?.status || '').trim().toLowerCase();
  const latestConclusion = String(latestRun?.conclusion || '').trim().toLowerCase();

  if (PENDING_STATUSES.has(latestStatus) || latestStatus !== 'completed') {
    return {
      ok: false,
      retryable: PENDING_STATUSES.has(latestStatus),
      code: 'CI_RUN_PENDING',
      reason: `Latest CI run #${latestRun?.run_number ?? latestRun?.id ?? '?'} for ${normalizedSha} is not completed (status=${latestStatus || 'unknown'})`,
      latestRunId: latestRun?.id ?? null,
    };
  }

  if (latestConclusion !== 'success') {
    const code =
      latestConclusion === 'cancelled'
        ? 'CI_RUN_CANCELLED'
        : latestConclusion === 'stale'
          ? 'CI_RUN_STALE'
          : TERMINAL_BAD_CONCLUSIONS.has(latestConclusion)
            ? 'CI_RUN_FAILED'
            : 'CI_RUN_NOT_SUCCESS';
    return {
      ok: false,
      retryable: false,
      code,
      reason: `Latest CI run #${latestRun?.run_number ?? latestRun?.id ?? '?'} for ${normalizedSha} ended with conclusion=${latestConclusion || 'null'} (expected success)`,
      latestRunId: latestRun?.id ?? null,
    };
  }

  // Verify the required check run itself on the exact target SHA
  const allCheckRuns = Array.isArray(checkRuns) ? checkRuns : [];
  const matchingCheckRuns = allCheckRuns.filter(
    (c) =>
      String(c?.name || '').trim() === requiredCheckName &&
      String(c?.head_sha || '').trim().toLowerCase() === normalizedSha
  );

  if (matchingCheckRuns.length === 0) {
    const foreignChecks = allCheckRuns.filter(
      (c) => String(c?.name || '').trim() === requiredCheckName
    );
    return {
      ok: false,
      retryable: false,
      code: foreignChecks.length > 0 ? 'CI_CHECK_SHA_MISMATCH' : 'CI_CHECK_MISSING',
      reason:
        foreignChecks.length > 0
          ? `Required check "${requiredCheckName}" only exists for a different SHA, not ${normalizedSha}`
          : `Required check "${requiredCheckName}" is missing for exact SHA ${normalizedSha}`,
      latestRunId: latestRun?.id ?? null,
    };
  }

  const sortedChecks = [...matchingCheckRuns].sort((a, b) => {
    const tDiff =
      parseTimestamp(b?.completed_at || b?.started_at) -
      parseTimestamp(a?.completed_at || a?.started_at);
    if (tDiff !== 0) return tDiff;
    return Number(b?.id || 0) - Number(a?.id || 0);
  });

  const latestCheck = sortedChecks[0];
  const checkStatus = String(latestCheck?.status || '').trim().toLowerCase();
  const checkConclusion = String(latestCheck?.conclusion || '').trim().toLowerCase();

  if (checkStatus !== 'completed') {
    return {
      ok: false,
      retryable: PENDING_STATUSES.has(checkStatus),
      code: 'CI_CHECK_PENDING',
      reason: `Required check "${requiredCheckName}" for ${normalizedSha} is still ${checkStatus || 'unknown'}`,
      latestRunId: latestRun?.id ?? null,
      latestCheckId: latestCheck?.id ?? null,
    };
  }

  if (checkConclusion !== 'success') {
    const code =
      checkConclusion === 'cancelled'
        ? 'CI_CHECK_CANCELLED'
        : checkConclusion === 'stale'
          ? 'CI_CHECK_STALE'
          : 'CI_CHECK_FAILED';
    return {
      ok: false,
      retryable: false,
      code,
      reason: `Required check "${requiredCheckName}" for ${normalizedSha} concluded as ${checkConclusion || 'null'} (expected success)`,
      latestRunId: latestRun?.id ?? null,
      latestCheckId: latestCheck?.id ?? null,
    };
  }

  return {
    ok: true,
    retryable: false,
    code: 'CI_EXACT_SHA_VERIFIED',
    reason: `Verified mandatory CI run #${latestRun?.run_number ?? latestRun?.id} and check "${requiredCheckName}" succeeded for exact SHA ${normalizedSha}`,
    latestRunId: latestRun?.id ?? null,
    latestRunNumber: latestRun?.run_number ?? null,
    latestCheckId: latestCheck?.id ?? null,
    targetSha: normalizedSha,
  };
}

/**
 * Pure deterministic evaluator for GitHub branch protection metadata returned by
 * `GET /repos/{repo}/branches/main` (readable via standard `contents: read`).
 */
export function evaluateBranchProtectionState({
  branchPayload,
  requiredCheckName = DEFAULT_REQUIRED_CHECK_NAME,
  fullProtectionPayload = null,
}) {
  if (!branchPayload || typeof branchPayload !== 'object') {
    return {
      ok: false,
      code: 'BRANCH_METADATA_MISSING',
      reason: 'Branch protection metadata response was empty or invalid.',
    };
  }

  if (branchPayload.protected !== true) {
    return {
      ok: false,
      code: 'BRANCH_NOT_PROTECTED',
      reason: `Branch "${branchPayload.name || 'main'}" has protected=${String(branchPayload.protected)} (real GitHub branch protection is mandatory before production promotion).`,
    };
  }

  const contexts = Array.isArray(branchPayload?.protection?.required_status_checks?.contexts)
    ? branchPayload.protection.required_status_checks.contexts
    : Array.isArray(fullProtectionPayload?.required_status_checks?.contexts)
      ? fullProtectionPayload.required_status_checks.contexts
      : [];

  if (!contexts.includes(requiredCheckName)) {
    return {
      ok: false,
      code: 'BRANCH_REQUIRED_CHECK_MISSING',
      reason: `Protected branch "${branchPayload.name || 'main'}" does not require status check "${requiredCheckName}" (configured contexts: ${JSON.stringify(contexts)}).`,
    };
  }

  if (fullProtectionPayload && typeof fullProtectionPayload === 'object') {
    if (fullProtectionPayload?.required_status_checks?.strict !== true) {
      return {
        ok: false,
        code: 'BRANCH_STRICT_UP_TO_DATE_DISABLED',
        reason: 'Branch protection must enable required_status_checks.strict=true (branch must be up-to-date before merge).',
      };
    }
    if (fullProtectionPayload?.enforce_admins?.enabled !== true) {
      return {
        ok: false,
        code: 'BRANCH_ENFORCE_ADMINS_DISABLED',
        reason: 'Branch protection must enable enforce_admins=true.',
      };
    }
    if (fullProtectionPayload?.allow_force_pushes?.enabled === true) {
      return {
        ok: false,
        code: 'BRANCH_FORCE_PUSH_ENABLED',
        reason: 'Branch protection must forbid force pushes (allow_force_pushes=false).',
      };
    }
    if (fullProtectionPayload?.allow_deletions?.enabled === true) {
      return {
        ok: false,
        code: 'BRANCH_DELETIONS_ENABLED',
        reason: 'Branch protection must forbid branch deletion (allow_deletions=false).',
      };
    }
    const reviewCount = Number(
      fullProtectionPayload?.required_pull_request_reviews?.required_approving_review_count ?? 0
    );
    if (reviewCount < 1) {
      return {
        ok: false,
        code: 'BRANCH_PR_REVIEW_MISSING',
        reason: 'Branch protection must require at least 1 approving pull request review.',
      };
    }
    if (fullProtectionPayload?.required_pull_request_reviews?.dismiss_stale_reviews !== true) {
      return {
        ok: false,
        code: 'BRANCH_STALE_REVIEW_NOT_DISMISSED',
        reason: 'Branch protection must enable dismiss_stale_reviews=true.',
      };
    }
  }

  return {
    ok: true,
    code: 'BRANCH_PROTECTION_VERIFIED',
    reason: `Protected branch "${branchPayload.name || 'main'}" enforces required status check "${requiredCheckName}".`,
    contexts,
  };
}

/**
 * Full live/mockable promotion gate executing exact-SHA CI verification + optional
 * branch protection enforcement with fail-closed semantics.
 */
export async function verifyExactShaCiGate({
  repo,
  targetSha,
  targetRef = 'refs/heads/main',
  workflowFile = DEFAULT_REQUIRED_WORKFLOW,
  requiredCheckName = DEFAULT_REQUIRED_CHECK_NAME,
  githubToken = '',
  apiBaseUrl = 'https://api.github.com',
  requireBranchProtection = false,
  waitSeconds = 0,
  pollIntervalSeconds = 15,
  fetchImpl = fetch,
}) {
  if (String(targetRef || '').trim() !== 'refs/heads/main') {
    return {
      ok: false,
      code: 'UNPROTECTED_REF_REJECTED',
      reason: `Production promotion is strictly restricted to refs/heads/main (got ${JSON.stringify(targetRef)}).`,
    };
  }

  const normalizedSha = String(targetSha || '').trim().toLowerCase();
  if (!COMMIT_SHA_RE.test(normalizedSha)) {
    return {
      ok: false,
      code: 'INVALID_TARGET_SHA',
      reason: `Invalid commit SHA for promotion gate: ${JSON.stringify(targetSha)}`,
    };
  }

  if (!repo || !/^[^/\s]+\/[^/\s]+$/.test(String(repo).trim())) {
    return {
      ok: false,
      code: 'INVALID_REPO',
      reason: `Invalid GitHub repository identifier: ${JSON.stringify(repo)}`,
    };
  }

  if (!githubToken) {
    return {
      ok: false,
      code: 'GITHUB_TOKEN_MISSING',
      reason: 'GITHUB_TOKEN is required for fail-closed CI promotion gate verification.',
    };
  }

  const base = String(apiBaseUrl).replace(/\/+$/, '');
  const headers = defaultHeaders(githubToken);
  const deadline = Date.now() + Math.max(0, Number(waitSeconds) || 0) * 1000;

  let branchResult = null;
  if (requireBranchProtection) {
    try {
      const branchRes = await fetchImpl(`${base}/repos/${repo}/branches/main`, {
        headers,
        signal: AbortSignal.timeout(15000),
      });
      if (!branchRes.ok) {
        return {
          ok: false,
          code: 'BRANCH_API_ERROR',
          reason: `Failed to verify main branch protection (HTTP ${branchRes.status}). Fail-closed.`,
        };
      }
      const branchPayload = await branchRes.json();
      branchResult = evaluateBranchProtectionState({ branchPayload, requiredCheckName });
      if (!branchResult.ok) {
        return branchResult;
      }
    } catch (err) {
      return {
        ok: false,
        code: 'BRANCH_API_NETWORK_ERROR',
        reason: `Branch protection API error: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  let attempts = 0;
  let lastEval = null;

  while (true) {
    attempts += 1;
    let runsData;
    let checksData;
    try {
      const runsUrl = `${base}/repos/${repo}/actions/workflows/${encodeURIComponent(workflowFile)}/runs?head_sha=${normalizedSha}&per_page=20`;
      const checksUrl = `${base}/repos/${repo}/commits/${normalizedSha}/check-runs?per_page=100`;
      const [runsRes, checksRes] = await Promise.all([
        fetchImpl(runsUrl, { headers, signal: AbortSignal.timeout(15000) }),
        fetchImpl(checksUrl, { headers, signal: AbortSignal.timeout(15000) }),
      ]);

      if (!runsRes.ok) {
        return {
          ok: false,
          code: 'CI_RUNS_API_ERROR',
          reason: `GitHub Actions workflow runs API returned HTTP ${runsRes.status} for ${workflowFile} @ ${normalizedSha}. Fail-closed.`,
        };
      }
      if (!checksRes.ok) {
        return {
          ok: false,
          code: 'CI_CHECKS_API_ERROR',
          reason: `GitHub commit check-runs API returned HTTP ${checksRes.status} for ${normalizedSha}. Fail-closed.`,
        };
      }

      runsData = await runsRes.json();
      checksData = await checksRes.json();
    } catch (err) {
      return {
        ok: false,
        code: 'CI_API_NETWORK_ERROR',
        reason: `Failed to query GitHub CI status for ${normalizedSha}: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    lastEval = evaluateExactShaCiState({
      targetSha: normalizedSha,
      requiredCheckName,
      workflowRuns: runsData?.workflow_runs ?? [],
      checkRuns: checksData?.check_runs ?? [],
    });

    if (lastEval.ok) {
      return {
        ...lastEval,
        attempts,
        branchProtection: branchResult,
      };
    }

    // Only poll when CI is legitimately still running/queued AND wait window remains;
    // failed / cancelled / stale / wrong-SHA / missing runs fail closed IMMEDIATELY.
    const remainingMs = deadline - Date.now();
    if (!lastEval.retryable || remainingMs <= 0) {
      return {
        ...lastEval,
        attempts,
        branchProtection: branchResult,
      };
    }

    const waitMs = Math.min(Math.max(1, Number(pollIntervalSeconds) || 15) * 1000, remainingMs);
    console.log(
      `[ci-promotion-gate] Attempt ${attempts}: ${lastEval.reason}. Polling again in ${Math.ceil(waitMs / 1000)}s...`
    );
    await sleep(waitMs);
  }
}

async function runCli() {
  const args = process.argv.slice(2);
  const readFlag = (flag, fallback = '') => {
    const idx = args.indexOf(flag);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
  };

  const repo = readFlag('--repo', process.env.GITHUB_REPOSITORY || '');
  const targetSha = readFlag('--sha', process.env.GITHUB_SHA || '');
  const targetRef = readFlag('--ref', process.env.GITHUB_REF || '');
  const workflowFile = readFlag('--workflow', DEFAULT_REQUIRED_WORKFLOW);
  const requiredCheckName = readFlag('--required-check', DEFAULT_REQUIRED_CHECK_NAME);
  const waitSeconds = Number(readFlag('--wait-seconds', '0'));
  const pollIntervalSeconds = Number(readFlag('--poll-interval-seconds', '15'));
  const requireBranchProtection = args.includes('--require-branch-protection');
  const githubToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

  const result = await verifyExactShaCiGate({
    repo,
    targetSha,
    targetRef,
    workflowFile,
    requiredCheckName,
    githubToken,
    requireBranchProtection,
    waitSeconds,
    pollIntervalSeconds,
  });

  if (!result.ok) {
    console.error(`✖ [ci-promotion-gate] BLOCKED (${result.code}): ${result.reason}`);
    process.exit(1);
  }

  console.log(`✔ [ci-promotion-gate] PASS (${result.code}): ${result.reason}`);
  if (result.branchProtection) {
    console.log(`✔ [ci-promotion-gate] BRANCH PROTECTION: ${result.branchProtection.reason}`);
  }
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectExecution) {
  runCli().catch((err) => {
    console.error('✖ [ci-promotion-gate] FATAL:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
