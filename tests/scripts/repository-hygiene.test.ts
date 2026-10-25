import { execSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Ratchet test: temporary and scratch directories must never be tracked
 * in git. These directories are agent-local artifacts, build residue, or
 * debugging scripts that leak implementation state into the repository.
 *
 * If this test fails, a file was accidentally committed inside one of the
 * protected directories. Remove it from the index with:
 *   git rm --cached <path>
 * and verify .gitignore covers the directory.
 */
const NEVER_TRACKED_DIRECTORIES = [
  'scratch/',
  'tmp/',
  '.tmp/',
  '.tmp_visual/',
  'tmp-jest-artifacts/',
  '.zavorth/',
  'logs/',
  'dist/',
  'dist-ops/',
  'node_modules/',
] as const;

const NEVER_TRACKED_EXTENSIONS = [
  '.tmp',
  '.log',
] as const;

describe('Repository hygiene: no temporary artifacts in git', () => {
  it('never tracks scratch, tmp, build, or log directories', () => {
    const violations: string[] = [];
    for (const dir of NEVER_TRACKED_DIRECTORIES) {
      const tracked = execSync(
        `git ls-files -- "${dir}"`,
        { cwd: PROJECT_ROOT, encoding: 'utf8' },
      ).trim();
      if (tracked.length > 0) {
        violations.push(`${dir} has ${tracked.split('\n').length} tracked files`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('never tracks files with temporary extensions', () => {
    const violations: string[] = [];
    for (const ext of NEVER_TRACKED_EXTENSIONS) {
      const tracked = execSync(
        `git ls-files -- "*${ext}"`,
        { cwd: PROJECT_ROOT, encoding: 'utf8' },
      ).trim();
      if (tracked.length > 0) {
        violations.push(`Extension "${ext}" has tracked files: ${tracked.split('\n').slice(0, 5).join(', ')}`);
      }
    }
    expect(violations).toEqual([]);
  });
});
