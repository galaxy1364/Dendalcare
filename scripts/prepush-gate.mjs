#!/usr/bin/env node
/**
 * MinaDental — Permanent Canonical Fail-Closed Pre-Push Quality Gate (REG-PREPUSH-001)
 *
 * Strictly Fail-Closed:
 * - ZERO bypass flags, ZERO report-only authorization, ZERO retries (`--workers=1 --retries=0`).
 * - Captures COMPLETE raw logs per step under `/tmp/minadental-prepush-logs/step-<id>.log` (no truncation).
 * - Enforces minimum mandatory test inventory:
 *     - Module Catalog: >= 11 passed, 0 failed, 0 skipped
 *     - Standalone:     >= 68 passed, 0 failed, 0 skipped
 *     - Production:     >= 212 passed, 0 failed, 0 skipped
 *     - Chromium E2E:   >= 48 passed, 0 failed, 0 flaky, 0 skipped
 *     - WebKit E2E:     >= 48 passed, 0 failed, 0 flaky, 0 skipped
 * - Any failure, missing lockfile/dependency, skipped/flaky test, browser crash, blocked browser,
 *   or pre/post source snapshot SHA-256 drift exits with a NON-ZERO code (1 = FAIL, 2 = BLOCKED).
 *
 * NOTE: Local hooks/scripts are developer preflight only; GitHub branch protection + required CI
 * on the exact merge candidate remain the authoritative remote enforcement boundary.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const cliArgs = new Set(process.argv.slice(2));
// Clean lockfile install (`npm ci`) is MANDATORY unconditionally under Continuity 070 / GE-0036F.
const CLEAN_INSTALL_MANDATORY = true;
const CLEAN_INSTALL_FLAG_EXPLICIT = cliArgs.has('--clean-install');
const EVIDENCE_PATH = process.env.MINA_PREPUSH_EVIDENCE_PATH || '/tmp/minadental-prepush-evidence.json';
const RAW_LOG_DIR = process.env.MINA_PREPUSH_LOG_DIR || '/tmp/minadental-prepush-logs';
const BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/tmp/minadental-pw-browsers';

const MIN_INVENTORY = {
  catalog: 11,
  standalone: 68,
  production: 221,
  chromiumE2E: 49,
  webkitE2E: 49,
};

const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  'dist-check-a',
  'gh-pages-dist',
  '.git',
  'build',
  '.gradle',
  '.build-outputs',
  'artifacts-ge0029',
  'test-results',
  'playwright-report',
  '.cache',
]);

const GENERATED_ROOT_MIRRORS = new Set([
  'version.json',
  'sw.js',
  'manifest.json',
]);

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function computeSourceSnapshotFingerprint() {
  const hash = crypto.createHash('sha256');
  const files = [];
  const fileHashes = new Map();
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(ROOT, full);
      if (rel === 'app/src/main/assets/www' || GENERATED_ROOT_MIRRORS.has(rel)) continue;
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
    const content = fs.readFileSync(path.join(ROOT, rel));
    const fileSha = crypto.createHash('sha256').update(content).digest('hex');
    fileHashes.set(rel, fileSha);
    hash.update(`${rel}\0`);
    hash.update(content);
    hash.update('\0');
  }
  return { fileCount: files.length, sha256: hash.digest('hex'), fileHashes };
}

function ensureRawLogDir() {
  fs.mkdirSync(RAW_LOG_DIR, { recursive: true });
}

function writeRawLog(id, command, stdout, stderr, exitCode) {
  ensureRawLogDir();
  const logPath = path.join(RAW_LOG_DIR, `step-${id}.log`);
  const content = [
    `# STEP ${id}`,
    `# COMMAND: ${command}`,
    `# EXIT_CODE: ${exitCode}`,
    `# TIMESTAMP: ${new Date().toISOString()}`,
    '',
    '=== STDOUT ===',
    stdout || '(empty)',
    '',
    '=== STDERR ===',
    stderr || '(empty)',
    '',
  ].join('\n');
  fs.writeFileSync(logPath, content, 'utf8');
  return logPath;
}

function parsePlaywrightSummary(output) {
  const passed = Number(/(\d+)\s+passed/.exec(output)?.[1] ?? 0);
  const failed = Number(/(\d+)\s+failed/.exec(output)?.[1] ?? 0);
  const flaky = Number(/(\d+)\s+flaky/.exec(output)?.[1] ?? 0);
  const skipped = Number(/(\d+)\s+skipped/.exec(output)?.[1] ?? 0);
  const crashed = /Page crashed|Target page, context or browser has been closed/i.test(output);
  return { passed, failed, flaky, skipped, crashed };
}

function parseCatalogSummary(output) {
  const pass = Number(/# pass\s+(\d+)/.exec(output)?.[1] ?? 0);
  const fail = Number(/# fail\s+(\d+)/.exec(output)?.[1] ?? 0);
  const skipped = Number(/# skipped\s+(\d+)/.exec(output)?.[1] ?? 0);
  return { passed: pass, failed: fail, skipped };
}

function parseNpmTestSummary(output) {
  const tapPassMatch = /^# pass\s+(\d+)/m.exec(output);
  const tapFailMatch = /^# fail\s+(\d+)/m.exec(output);
  const tapSkipMatch = /^# skipped\s+(\d+)/m.exec(output);
  const standaloneMatch = /Standalone.*?\b(\d+)\s+passed,\s+(\d+)\s+failed/i.exec(output)
    || /V4\+V5\+V7\+V8\+V9[^\n]*?:\s*(\d+)\s+passed,\s*(\d+)\s+failed/i.exec(output);
  const prodMatch = /Production-Import Tests[^\n]*?:\s*(\d+)\s+passed,\s*(\d+)\s+failed/i.exec(output);
  return {
    standalonePassed: Number(tapPassMatch?.[1] ?? standaloneMatch?.[1] ?? 0),
    standaloneFailed: Number(tapFailMatch?.[1] ?? standaloneMatch?.[2] ?? 0),
    standaloneSkipped: Number(tapSkipMatch?.[1] ?? 0),
    productionPassed: Number(prodMatch?.[1] ?? 0),
    productionFailed: Number(prodMatch?.[2] ?? 0),
  };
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
    maxBuffer: 100 * 1024 * 1024,
  });
  const durationMs = Date.now() - t0;
  const stdout = res.stdout || '';
  const stderr = res.stderr || '';
  const exitCode = res.status ?? 1;
  const rawLogPath = writeRawLog(id, command, stdout, stderr, exitCode);

  if (stdout) process.stdout.write(stdout.slice(-4000));
  if (stderr) process.stderr.write(stderr.slice(-4000));

  const status = exitCode === 0 ? 'PASS' : options.treatFailureAs || 'FAIL';
  console.log(`=> [${id}] ${status} (exit=${exitCode}, ${durationMs}ms, rawLog=${rawLogPath})`);

  return {
    id,
    label,
    command,
    startedAt,
    durationMs,
    exitCode,
    status,
    rawLogPath,
    stdoutBytes: Buffer.byteLength(stdout, 'utf8'),
    stderrBytes: Buffer.byteLength(stderr, 'utf8'),
    stdout,
    stderr,
  };
}

function runSecretScan() {
  const t0 = Date.now();
  const clientTargets = ['src', 'public', 'index.html', 'app/src'];
  const toolingTargets = ['scripts', 'supabase'];
  const clientSecretRegex =
    /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|service_role|sb_secret_|SUPABASE_SERVICE_ROLE_KEY\s*=\s*['"][^'"]+['"]|AIza[0-9A-Za-z_-]{35}|ghp_[0-9A-Za-z]{36}|sk-[0-9A-Za-z]{20,}/;
  const toolingSecretRegex =
    /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|sb_secret_[0-9A-Za-z_-]{16,}|SUPABASE_SERVICE_ROLE_KEY\s*=\s*['"][^'"]+['"]|AIza[0-9A-Za-z_-]{35}|ghp_[0-9A-Za-z]{36}|sk-[0-9A-Za-z]{20,}/;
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
  const rawLogPath = writeRawLog(
    '04',
    'internal-secret-scan(client:src,public,index.html,app/src; tooling:scripts,supabase)',
    hits.length === 0 ? '0 secret hits' : hits.join('\n'),
    '',
    hits.length === 0 ? 0 : 1
  );
  console.log(`\n━━━ [04] Secret & private-key leak scan ━━━\n=> [04] ${status} (hits=${hits.length}, ${durationMs}ms, rawLog=${rawLogPath})`);
  if (hits.length > 0) console.error('Secret scan hits:', hits);
  return {
    id: '04',
    label: 'Secret & private-key leak scan',
    command: 'internal-secret-scan(client:src,public,index.html,app/src; tooling:scripts,supabase)',
    startedAt: new Date(t0).toISOString(),
    durationMs,
    exitCode: hits.length === 0 ? 0 : 1,
    status,
    rawLogPath,
    hits,
  };
}

function summarizeStepForJson(step) {
  const { stdout, stderr, ...rest } = step;
  return {
    ...rest,
    stdoutTail: typeof stdout === 'string' ? stdout.slice(-2500) : undefined,
    stderrTail: typeof stderr === 'string' ? stderr.slice(-2500) : undefined,
  };
}

function main() {
  ensureRawLogDir();
  const snapshotBefore = computeSourceSnapshotFingerprint();
  const lockfilePath = path.join(ROOT, 'package-lock.json');
  const lockfileSha256 = fs.existsSync(lockfilePath) ? sha256File(lockfilePath) : null;
  const nodeModulesPresent = fs.existsSync(path.join(ROOT, 'node_modules'));
  const gitHeadRes = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
  const gitHead = gitHeadRes.status === 0 ? gitHeadRes.stdout.trim() : 'NO_GIT_METADATA_IN_SANDBOX';

  console.log('╔══════════════════════════════════════════════════════════════╗');
  console.log('║   MINADENTAL PERMANENT PRE-PUSH QUALITY GATE (REG-PREPUSH-001) ║');
  console.log('╚══════════════════════════════════════════════════════════════╝');
  console.log(`Node: ${process.version} | Lockfile SHA-256: ${lockfileSha256 ?? 'MISSING'}`);
  console.log(`Source Snapshot SHA-256 (${snapshotBefore.fileCount} files): ${snapshotBefore.sha256}`);
  console.log(`Git HEAD: ${gitHead} | Raw Logs Dir: ${RAW_LOG_DIR}`);

  const steps = [];
  const inventory = {
    catalog: null,
    unitSuites: null,
    chromiumE2E: null,
    webkitE2E: null,
  };

  const recordAndCheck = (step, fatal = true) => {
    steps.push(step);
    if (fatal && step.status === 'FAIL') {
      writeReport(steps, snapshotBefore, snapshotBefore, lockfileSha256, gitHead, inventory, 'REJECTED');
      process.exit(1);
    }
    return step;
  };

  // [01] Mandatory lockfile + clean npm ci install (FAIL-CLOSED — NEVER SKIPPED)
  if (!lockfileSha256) {
    recordAndCheck({
      id: '01',
      label: 'Dependency lockfile verification (package-lock.json required)',
      command: 'verify package-lock.json present',
      status: 'FAIL',
      exitCode: 1,
      durationMs: 0,
      rawLogPath: writeRawLog('01', 'verify package-lock.json', '', 'FATAL: package-lock.json missing', 1),
    });
  } else {
    void nodeModulesPresent;
    recordAndCheck(
      runStep(
        '01',
        `Mandatory clean lockfile dependency install (npm ci; explicitFlag=${CLEAN_INSTALL_FLAG_EXPLICIT})`,
        'npm ci --no-audit --no-fund'
      )
    );
  }

  recordAndCheck(runStep('02', 'Repository hygiene guard', 'node scripts/verify-repo-hygiene.mjs'));
  recordAndCheck(runSecretScan());
  recordAndCheck(runStep('05', 'Web <-> Android version synchronization parity', 'npm run sync:version:check'));
  recordAndCheck(runStep('06', 'Fail-closed production dependency security audit', 'npm audit --omit=dev --audit-level=high'));
  recordAndCheck(
    runStep('06b', 'Dev-dependency security triage (separate non-blocking report)', 'npm audit --audit-level=high', {}, { treatFailureAs: 'TRIAGE_WARNING' }),
    false
  );
  recordAndCheck(runStep('07', 'TypeScript strict typecheck', 'npm run typecheck'));

  // [08] Module Catalog validation (>= 11, 0 fail, 0 skipped)
  const catalogStep = runStep('08', 'Module manifest & capability catalog validation (>=11 tests)', 'node --test tests/validate_catalog.test.cjs');
  const catalogCounts = parseCatalogSummary(`${catalogStep.stdout}\n${catalogStep.stderr}`);
  inventory.catalog = catalogCounts;
  if (
    catalogStep.exitCode === 0 &&
    (catalogCounts.passed < MIN_INVENTORY.catalog || catalogCounts.failed > 0 || catalogCounts.skipped > 0)
  ) {
    catalogStep.status = 'FAIL';
    catalogStep.exitCode = 1;
    console.error(`FAIL-CLOSED [08]: Expected >=${MIN_INVENTORY.catalog} catalog tests with 0 failed/skipped, got ${JSON.stringify(catalogCounts)}`);
  }
  recordAndCheck(catalogStep);

  // [08b] Independent module boundary & versioned public contract enforcement
  recordAndCheck(
    runStep(
      '08b',
      'Independent module boundaries & versioned contract enforcement',
      'node scripts/verify-module-boundaries.mjs'
    )
  );

  // [09] Deterministic double-build & parity
  recordAndCheck(
    runStep(
      '09',
      'Deterministic double-build verification & parity check',
      [
        'npm run build',
        'rm -rf dist-check-a',
        'cp -r dist dist-check-a',
        'npm run build',
        'node scripts/ci-release-gate.mjs --compare dist-check-a dist',
        'rm -rf dist-check-a',
        'node scripts/ci-release-gate.mjs --verify-local dist --verify-parity',
      ].join(' && ')
    )
  );

  // [10] Asset & font graph
  recordAndCheck(runStep('10', 'Font & asset graph verification', 'npm run verify:assets'));

  // [11] Standalone (>=68) & Production-import (>=221) tests
  const unitStep = runStep('11', 'Full standalone (>=68) & production-import (>=221) tests', 'npm test');
  const unitCounts = parseNpmTestSummary(`${unitStep.stdout}\n${unitStep.stderr}`);
  inventory.unitSuites = unitCounts;
  if (
    unitStep.exitCode === 0 &&
    (unitCounts.standalonePassed < MIN_INVENTORY.standalone ||
      unitCounts.standaloneFailed > 0 ||
      unitCounts.standaloneSkipped > 0 ||
      unitCounts.productionPassed < MIN_INVENTORY.production ||
      unitCounts.productionFailed > 0)
  ) {
    unitStep.status = 'FAIL';
    unitStep.exitCode = 1;
    console.error(
      `FAIL-CLOSED [11]: Expected >=${MIN_INVENTORY.standalone} standalone & >=${MIN_INVENTORY.production} production tests with 0 failures, got ${JSON.stringify(unitCounts)}`
    );
  }
  recordAndCheck(unitStep);

  // [12] Chromium E2E (--workers=1 --retries=0, >=48 passed, 0 failed/flaky/skipped/crashed)
  const chromiumStep = runStep(
    '12',
    'Full Chromium E2E acceptance (--workers=1 --retries=0)',
    './node_modules/.bin/playwright test --project=chromium --workers=1 --retries=0 --reporter=list'
  );
  const chromiumCounts = parsePlaywrightSummary(`${chromiumStep.stdout}\n${chromiumStep.stderr}`);
  inventory.chromiumE2E = chromiumCounts;
  if (
    chromiumStep.exitCode === 0 &&
    (chromiumCounts.passed < MIN_INVENTORY.chromiumE2E ||
      chromiumCounts.failed > 0 ||
      chromiumCounts.flaky > 0 ||
      chromiumCounts.skipped > 0 ||
      chromiumCounts.crashed)
  ) {
    chromiumStep.status = 'FAIL';
    chromiumStep.exitCode = 1;
    console.error(`FAIL-CLOSED [12]: Chromium inventory violation: ${JSON.stringify(chromiumCounts)}`);
  }
  recordAndCheck(chromiumStep);

  // [13] WebKit E2E (--workers=1 --retries=0, >=48 passed, 0 failed/flaky/skipped/crashed — NEVER bypassable)
  const webkitStep = runStep(
    '13',
    'Full WebKit E2E acceptance (--workers=1 --retries=0)',
    './node_modules/.bin/playwright test --project=webkit --workers=1 --retries=0 --reporter=list',
    {},
    { treatFailureAs: 'BLOCKED_OR_FAIL' }
  );
  const webkitCombined = `${webkitStep.stdout}\n${webkitStep.stderr}`;
  const webkitCounts = parsePlaywrightSummary(webkitCombined);
  inventory.webkitE2E = webkitCounts;
  const missingWebkitDeps =
    /Host system is missing dependencies|Executable doesn't exist|libgtk-4|libgstreamer|libavif|error while loading shared libraries/i.test(
      webkitCombined
    );
  if (webkitStep.exitCode !== 0) {
    webkitStep.status = missingWebkitDeps ? 'BLOCKED' : 'FAIL';
  } else if (
    webkitCounts.passed < MIN_INVENTORY.webkitE2E ||
    webkitCounts.failed > 0 ||
    webkitCounts.flaky > 0 ||
    webkitCounts.skipped > 0 ||
    webkitCounts.crashed
  ) {
    webkitStep.status = 'FAIL';
    webkitStep.exitCode = 1;
    console.error(`FAIL-CLOSED [13]: WebKit inventory violation: ${JSON.stringify(webkitCounts)}`);
  }
  steps.push(webkitStep);

  // [14] Post-test repository hygiene re-verification
  recordAndCheck(runStep('14', 'Post-test repository hygiene re-verification', 'node scripts/verify-repo-hygiene.mjs'));

  // [15] Pre/post source snapshot fingerprint consistency (FAIL-CLOSED)
  const snapshotAfter = computeSourceSnapshotFingerprint();
  const snapshotStable = snapshotBefore.sha256 === snapshotAfter.sha256;
  const driftedFiles = [];
  if (!snapshotStable) {
    const allPaths = new Set([
      ...snapshotBefore.fileHashes.keys(),
      ...snapshotAfter.fileHashes.keys(),
    ]);
    for (const rel of Array.from(allPaths).sort()) {
      const b = snapshotBefore.fileHashes.get(rel);
      const a = snapshotAfter.fileHashes.get(rel);
      if (b !== a) {
        driftedFiles.push(`${rel} (before=${b ?? 'ABSENT'}, after=${a ?? 'ABSENT'})`);
      }
    }
  }
  steps.push({
    id: '15',
    label: 'Same-SHA source snapshot invariance check',
    command: 'compare pre/post source sha256',
    status: snapshotStable ? 'PASS' : 'FAIL',
    exitCode: snapshotStable ? 0 : 1,
    durationMs: 0,
    driftedFiles,
    rawLogPath: writeRawLog(
      '15',
      'compare pre/post source sha256',
      [
        `before=${snapshotBefore.sha256} (${snapshotBefore.fileCount} files)`,
        `after=${snapshotAfter.sha256} (${snapshotAfter.fileCount} files)`,
        `stable=${snapshotStable}`,
        ...(driftedFiles.length > 0 ? ['driftedFiles:', ...driftedFiles] : []),
      ].join('\n'),
      '',
      snapshotStable ? 0 : 1
    ),
  });

  const hasFailure = steps.some((s) => s.status === 'FAIL');
  const hasBlocked = steps.some((s) => s.status === 'BLOCKED');
  const verdict = hasFailure
    ? 'REJECTED'
    : hasBlocked
      ? 'BLOCKED_PENDING_WEBKIT_ENV'
      : 'APPROVED_FOR_INDEPENDENT_REVIEW';

  writeReport(steps, snapshotBefore, snapshotAfter, lockfileSha256, gitHead, inventory, verdict);

  console.log('\n══════════════════════════════════════════════════════════════');
  console.log(`FINAL PRE-PUSH GATE VERDICT: ${verdict}`);
  console.log(`Inventory: ${JSON.stringify(inventory)}`);
  console.log(`Evidence JSON: ${EVIDENCE_PATH}`);
  console.log(`Complete Raw Logs: ${RAW_LOG_DIR}`);
  console.log('══════════════════════════════════════════════════════════════');

  if (hasFailure) process.exit(1);
  if (hasBlocked) {
    console.error(
      'FAIL-CLOSED (exit 2): Mandatory WebKit E2E is BLOCKED in this host environment. Push/release is strictly NOT authorized until WebKit passes with workers=1 retries=0 on Ubuntu 24.04.'
    );
    process.exit(2);
  }
}

function writeReport(steps, snapshotBefore, snapshotAfter, lockfileSha256, gitHead, inventory, verdict) {
  const report = {
    protocol: 'REG-PREPUSH-001',
    continuity: '070',
    cleanInstallMandatory: CLEAN_INSTALL_MANDATORY,
    cleanInstallFlagExplicit: CLEAN_INSTALL_FLAG_EXPLICIT,
    minimumNonRegressingInventory: MIN_INVENTORY,
    generatedAt: new Date().toISOString(),
    nodeVersion: process.version,
    gitHead,
    lockfileSha256,
    sourceSnapshotBefore: { fileCount: snapshotBefore.fileCount, sha256: snapshotBefore.sha256 },
    sourceSnapshotAfter: { fileCount: snapshotAfter.fileCount, sha256: snapshotAfter.sha256 },
    sourceSnapshotStable: snapshotBefore.sha256 === snapshotAfter.sha256,
    inventory,
    rawLogDir: RAW_LOG_DIR,
    verdict,
    steps: steps.map(summarizeStepForJson),
  };
  fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
}

main();
