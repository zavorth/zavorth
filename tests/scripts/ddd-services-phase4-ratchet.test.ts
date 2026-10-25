import { execSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Ratchet test: src/services/ root-level file count must only shrink.
 * Phase 1-3 dissolved all subdirectories; Phase 4 (root-level migration)
 * requires gradual per-batch moves with consumer updates, so the ceiling
 * protects against regression while allowing incremental migration.
 *
 * Current ceiling: 970 root-level .ts files (969 existing + 1 tolerance).
 * This number must never increase; it can only decrease as batches migrate.
 */
const ROOT_FILE_CEILING = 970;

describe('DDD Phase 4: src/services/ root-level file count ratchet', () => {
  it('never exceeds the root-level file ceiling', () => {
    const tracked = execSync(
      'git ls-files -- "src/services/*.ts"',
      { cwd: PROJECT_ROOT, encoding: 'utf8' },
    ).trim();
    const rootFiles = tracked
      .split('\n')
      .filter(Boolean)
      .filter((line) => line.replace('src/services/', '').split('/').length === 1);
    const count = rootFiles.length;
    expect(count).toBeLessThanOrEqual(ROOT_FILE_CEILING);
  });

  it('never adds a new subdirectory to src/services/ (localization is the only allowed one)', () => {
    const tracked = execSync(
      'git ls-files -- "src/services/"',
      { cwd: PROJECT_ROOT, encoding: 'utf8' },
    ).trim();
    const subdirs = tracked
      .split('\n')
      .filter(Boolean)
      .map((line) => line.replace('src/services/', '').split('/')[0])
      .filter((name) => !name.endsWith('.ts') && !name.endsWith('.json'))
      .filter((name, idx, arr) => arr.indexOf(name) === idx)
      .sort();
    const unexpected = subdirs.filter((d) => d !== 'localization');
    expect(unexpected).toEqual([]);
  });
});
