#!/usr/bin/env node
/**
 * MinaDental — Permanent Canonical Fail-Closed Pre-Push Quality Gate (REG-PREPUSH-001)
 *
 * Executes all mandatory verification checks on the EXACT SAME final source snapshot
 * before any remote Push or PR promotion:
 *   1. Source snapshot & lockfile SHA-256 fingerprint
 *   2. Optional clean dependency install (`--clean-install` -> `npm ci`)
 *   3. Repository hygiene (`scripts/verify-repo-hygiene.mjs`)
 *   4. Secret & private-key leak scan across client/server/android sources
 *   5. Web <-> Android version parity (`npm run sync:version:check`)
 *   6. Fail-closed production security audit (`npm audit --omit=dev --audit-level=high`) + separate dev triage
 *   7. TypeScript strict typecheck (`npm run typecheck`)
 *   8. Full standalone tests (68+) + Module Catalog validation (`tests/validate_catalog.test.cjs`)
 *   9. Full production-import tests (207+ baseline + new regressions)
 *  10. Deterministic double-build verification (`vite build` x2 + `ci-release-gate.mjs --compare --verify-local --verify-parity`)
 *  11. Font & asset graph verification (`npm run verify:assets`)
 *  12. Full Chromium E2E (`--project=chromium --workers=1 --retries=0`)
 *  13. Full WebKit E2E (`--project=webkit --workers=1 --retries=0`) — FAIL-CLOSED if blocked unless `--report-only`
 *
 * NOTE: Local hooks/scripts are developer preflight only; GitHub branch protection + required CI
 * on the exact merge candidate remain the authoritative remote enforcement boundary.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const args = new Set(process.argv.slice(2));
const RUN_CLEAN_INSTALL = args.has('--clean-install');
const REPORT_ONLY_ALLOW_WEBKIT_BLOCKED = args.has('--allow-sandbox-blocked-report');
const EVIDENCE_PATH = process.env.MINA_PREPUSH_EVIDENCE_PATH || '/tmp/minadental-prepush-evidence.json';
const BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/tmp/minadental-pw-browsers';

const SKIP_DIRS = new Set(['node_modules', 'dist', 'dist-check-a', 'gh-pages-dist', '.git', 'build', '.gradle', 'test-results', 'playwright-report', '.cache']);

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function computeSourceSnapshotFingerprint() {
  const hash = crypto.createHash('sha256');
  const files = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(ROOT, full);
      if (rel === 'app/src/main/assets/www' || rel === 'version.json') continue;
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        files.push(rel);
      }
    }
  }
  walk(ROOT);
  files.sort();
  for (const rel of files) {
    hash.update(`${rel}\0`);
    hash.update(fs.readFileSync(path.join(ROOT, rel)));
    hash.update('\0');
  }
  return { fileCount: files.length, sha256: hash.digest('hex') };
}

function runStep(id, label, command, extraEnv = {}, options = {}) {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  console.log(`\n━━━ [${id}] ${label} ━━━`);
  console.log(`$ ${command}`);
  const res = spawnSync('bash', ['-lc', command], {
    cwd: ROOT,
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: BROWSERS_PATH, ...extraEnv },
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
  });
  const durationMs = Date.now() - t0;
  const stdout = res.stdout || '';
  const stderr = res.stderr || '';
  if (stdout) process.stdout.write(stdout.slice(-4000));
  if (stderr) process.stderr.write(stderr.slice(-4000));

  const exitCode = res.status ?? 1;
  const status = exitCode === 0 ? 'PASS' : options.treatFailureAs || 'FAIL';
  console.log(`=> [${id}] ${status} (exit=${exitCode}, ${durationMs}ms)`);

  return {
    id,
    label,
    command,
    startedAt,
    durationMs,
    exitCode,
    status,
    stdoutTail: stdout.slice(-2500),
    stderrTail: stderr.slice(-2500),
  };
}

function runSecretScan() {
  const t0 = Date.now();
  const clientTargets = ['src', 'public', 'index.html', 'app/src'];
  const toolingTargets = ['scripts', 'supabase'];
  const clientSecretRegex = /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|service_role|sb_secret_|SUPABASE_SERVICE_ROLE_KEY\s*=\s*['"][^'"]+['"]|AIza[0-9A-Za-z_-]{35}|ghp_[0-9A-Za-z]{36}|sk-[0-9A-Za-z]{20,}/;
  const toolingSecretRegex = /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|sb_secret_[0-9A-Za-z_-]{16,}|SUPABASE_SERVICE_ROLE_KEY\s*=\s*['"][^'"]+['"]|AIza[0-9A-Za-z_-]{35}|ghp_[0-9A-Za-z]{36}|sk-[0-9A-Za-z]{20,}/;
  const hits = [];

  function scanPath(p, regex) {
    if (!fs.existsSync(p)) return;
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      for (const e of fs.readdirSync(p, { withFileTypes: true })) {
        if (SKIP_DIRS.has(e.name) || e.name === 'www') continue;
        scanPath(path.join(p, e.name), regex);
      }
      return;
    }
    if (/\.(png|jpg|jpeg|webp|woff2?|ttf|ico|apk|jks|keystore|mp4|webm|zip)$/i.test(p)) return;
    const rel = path.relative(ROOT, p);
    if (rel === 'scripts/prepush-gate.mjs' || rel.startsWith('tests/')) return;
    const text = fs.readFileSync(p, 'utf8');
    const lines = text.split('\n');
    lines.forEach((line, idx) => {
      if (regex.test(line)) {
        hits.push(`${rel}:${idx + 1}`);
      }
    });
  }

  for (const t of clientTargets) scanPath(path.join(ROOT, t), clientSecretRegex);
  for (const t of toolingTargets) scanPath(path.join(ROOT, t), toolingSecretRegex);
  const durationMs = Date.now() - t0;
  const status = hits.length === 0 ? 'PASS' : 'FAIL';
  console.log(`\n━━━ [04] Secret & private-key leak scan ━━━\n=> [04] ${status} (hits=${hits.length}, ${durationMs}ms)`);
  if (hits.length > 0) console.error('Secret scan hits:', hits);
  return {
    id: '04',
    label: 'Secret & private-key leak scan',
    command: 'internal-secret-scan(client:src,public,index.html,app/src; tooling:scripts,supabase)',
    startedAt: new Date(t0).toISOString(),
    durationMs,
    exitCode: hits.length === 0 ? 0 : 1,
    status,
    hits,
  };
}

function main() {
  const snapshotBefore = computeSourceSnapshotFingerprint();
  const lockfileSha256 = fs.existsSync(path.join(ROOT, 'package-lock.json'))
    ? sha256File(path.join(ROOT, 'package-lock.json'))
    : null;
  const gitHeadRes = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
  const gitHead = gitHeadRes.status === 0 ? gitHeadRes.stdout.trim() : 'NO_GIT_METADATA_IN_SANDBOX';

  console.log('╔══════════════════════════════════════════════════════════════╗');
  console.log('║   MINADENTAL PERMANENT PRE-PUSH QUALITY GATE (REG-PREPUSH-001) ║');
  console.log('╚══════════════════════════════════════════════════════════════╝');
  console.log(`Node: ${process.version} | Lockfile SHA-256: ${lockfileSha256}`);
  console.log(`Source Snapshot SHA-256 (${snapshotBefore.fileCount} files): ${snapshotBefore.sha256}`);
  console.log(`Git HEAD: ${gitHead}`);

  const steps = [];
  const recordAndCheck = (step, fatal = true) => {
    steps.push(step);
    if (fatal && step.status === 'FAIL') {
      writeReport(steps, snapshotBefore, lockfileSha256, gitHead, 'REJECTED');
      process.exit(1);
    }
    return step;
  };

  if (RUN_CLEAN_INSTALL) {
    recordAndCheck(runStep('01', 'Clean lockfile dependency install (npm ci)', 'npm ci'));
  } else {
    steps.push({
      id: '01',
      label: 'Dependency lockfile verification (pass --clean-install for npm ci)',
      command: 'verify package-lock.json present',
      status: lockfileSha256 ? 'PASS' : 'FAIL',
      exitCode: lockfileSha256 ? 0 : 1,
      durationMs: 0,
    });
  }

  recordAndCheck(runStep('02', 'Repository hygiene guard', 'node scripts/verify-repo-hygiene.mjs'));
  recordAndCheck(runSecretScan());
  recordAndCheck(runStep('05', 'Web <-> Android version synchronization parity', 'npm run sync:version:check'));
  recordAndCheck(runStep('06', 'Fail-closed production dependency security audit', 'npm audit --omit=dev --audit-level=high'));
  recordAndCheck(runStep('06b', 'Dev-dependency security triage (non-blocking report)', 'npm audit --audit-level=high', {}, { treatFailureAs: 'TRIAGE_WARNING' }), false);
  recordAndCheck(runStep('07', 'TypeScript strict typecheck', 'npm run typecheck'));
  recordAndCheck(runStep('08', 'Module manifest & capability catalog validation (11 tests)', 'node --test tests/validate_catalog.test.cjs'));
  recordAndCheck(runStep('09', 'Deterministic double-build verification & parity check', [
    'npm run build',
    'rm -rf dist-check-a',
    'cp -r dist dist-check-a',
    'npm run build',
    'node scripts/ci-release-gate.mjs --compare dist-check-a dist',
    'rm -rf dist-check-a',
    'node scripts/ci-release-gate.mjs --verify-local dist --verify-parity',
  ].join(' && ')));
  recordAndCheck(runStep('10', 'Font & asset graph verification', 'npm run verify:assets'));
  recordAndCheck(runStep('11', 'Full standalone (68+) & production-import (207+) tests', 'npm test'));
  recordAndCheck(
    runStep(
      '12',
      'Full Chromium E2E acceptance (--workers=1 --retries=0)',
      './node_modules/.bin/playwright test --project=chromium --workers=1 --retries=0 --reporter=line'
    )
  );

  const webkitStep = runStep(
    '13',
    'Full WebKit E2E acceptance (--workers=1 --retries=0)',
    './node_modules/.bin/playwright test --project=webkit --workers=1 --retries=0 --reporter=line',
    {},
    { treatFailureAs: 'BLOCKED_OR_FAIL' }
  );
  const missingWebkitDeps = /Host system is missing dependencies|Executable doesn't exist|libgtk-4|libgstreamer/i.test(
    `${webkitStep.stdoutTail}\n${webkitStep.stderrTail}`
  );
  if (webkitStep.exitCode !== 0) {
    webkitStep.status = missingWebkitDeps ? 'BLOCKED' : 'FAIL';
  }
  steps.push(webkitStep);

  // Final post-run hygiene verification (zero artifacts leaked into workspace)
  recordAndCheck(runStep('14', 'Post-test repository hygiene re-verification', 'node scripts/verify-repo-hygiene.mjs'));

  const snapshotAfter = computeSourceSnapshotFingerprint();
  const snapshotStable = snapshotBefore.sha256 === snapshotAfter.sha256;
  steps.push({
    id: '15',
    label: 'Same-SHA snapshot invariance check',
    command: 'compare pre/post source sha256',
    status: snapshotStable ? 'PASS' : 'FAIL',
    exitCode: snapshotStable ? 0 : 1,
    durationMs: 0,
  });

  const hasFailure = steps.some((s) => s.status === 'FAIL');
  const hasBlocked = steps.some((s) => s.status === 'BLOCKED');
  const verdict = hasFailure
    ? 'REJECTED'
    : hasBlocked
      ? 'BLOCKED_PENDING_WEBKIT_ENV'
      : 'APPROVED_FOR_INDEPENDENT_REVIEW';

  writeReport(steps, snapshotAfter, lockfileSha256, gitHead, verdict);

  console.log(`\n══════════════════════════════════════════════════════════════`);
  console.log(`FINAL PRE-PUSH GATE VERDICT: ${verdict}`);
  console.log(`Evidence written to: ${EVIDENCE_PATH}`);
  console.log(`══════════════════════════════════════════════════════════════`);

  if (hasFailure) process.exit(1);
  if (hasBlocked && !REPORT_ONLY_ALLOW_WEBKIT_BLOCKED) {
    console.error('FAIL-CLOSED: Mandatory WebKit E2E is BLOCKED in this sandbox. Run on Ubuntu 24.04 / CI before approving Push.');
    process.exit(2);
  }
}

function writeReport(steps, snapshot, lockfileSha256, gitHead, verdict) {
  const report = {
    protocol: 'REG-PREPUSH-001',
    generatedAt: new Date().toISOString(),
    nodeVersion: process.version,
    gitHead,
    lockfileSha256,
    sourceSnapshot: snapshot,
    verdict,
    steps,
  };
  fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
}

main();
