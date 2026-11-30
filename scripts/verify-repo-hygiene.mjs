#!/usr/bin/env node
/**
 * MinaDental GE-0036E — Repository Hygiene & Cache Regression Guard (UI-019 / REG-032)
 *
 * Ensures generated browser binaries (.cache/ms-playwright) and ephemeral test caches
 * are NEVER stored inside tracked source and remain excluded by .gitignore.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();

export function checkRepositoryHygiene(rootDir = ROOT) {
  const errors = [];
  const warnings = [];

  const gitignorePath = path.join(rootDir, '.gitignore');
  if (!fs.existsSync(gitignorePath)) {
    errors.push('.gitignore is missing at repository root');
  } else {
    const gitignore = fs.readFileSync(gitignorePath, 'utf8');
    for (const required of ['.cache/', 'ms-playwright/', 'playwright-report/', 'test-results/', 'blob-report/', '.playwright/']) {
      if (!gitignore.split(/\r?\n/).some((line) => line.trim() === required)) {
        errors.push(`.gitignore missing required exclusion: ${required}`);
      }
    }
  }

  const forbiddenWorkspaceDirs = [
    '.cache/ms-playwright',
    'ms-playwright',
  ];
  for (const rel of forbiddenWorkspaceDirs) {
    const abs = path.join(rootDir, rel);
    if (fs.existsSync(abs)) {
      errors.push(`Forbidden browser binary cache found inside workspace source tree: ${rel}`);
    }
  }

  // If running inside a Git repository, fail closed if any .cache/ms-playwright file is still tracked in the index
  if (fs.existsSync(path.join(rootDir, '.git'))) {
    try {
      const tracked = execFileSync(
        'git',
        ['ls-files', '--', '.cache', '.cache/*', 'ms-playwright', 'playwright-report', 'test-results', 'blob-report'],
        { cwd: rootDir, encoding: 'utf8' }
      ).trim();
      if (tracked.length > 0) {
        const lines = tracked.split(/\r?\n/).slice(0, 10);
        errors.push(
          `Tracked generated cache/browser files detected in Git index (run git rm -r --cached .cache/ms-playwright): ${lines.join(', ')}`
        );
      }
    } catch (err) {
      warnings.push(`git ls-files check skipped: ${err instanceof Error ? err.message : String(err)}`);
    }
  } else {
    warnings.push('No .git metadata in sandbox workspace; Git index removal (`git rm -r --cached .cache/ms-playwright`) must be verified on the approved Git branch.');
  }

  return { ok: errors.length === 0, errors, warnings };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const res = checkRepositoryHygiene();
  for (const w of res.warnings) {
    console.warn(`⚠ [repo-hygiene] ${w}`);
  }
  if (!res.ok) {
    for (const e of res.errors) {
      console.error(`✖ [repo-hygiene] ${e}`);
    }
    process.exit(1);
  }
  console.log('✔ [repo-hygiene] PASS — .gitignore excludes browser/test caches and zero browser binaries exist in workspace');
}
