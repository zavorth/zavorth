import { execSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Ratchet test: deprecated shim directories must never GROW in file count.
 * These are legacy re-export files from before the DDD migration. They stay
 * as compatibility layers, but no new shim file may be added — new code must
 * be placed in the canonical domain path.
 *
 * Ceilings only go DOWN as shims are removed during consumer migration.
 */
const SHIM_CEILINGS: Record<string, number> = {
  'src/providers/': 0,
  'src/agents/': 0,
  'src/execution/': 0,
  'src/privacy/': 0,
  'src/actors/': 0,
  'src/security/': 0,
  'src/auth/': 0,
  'src/identity/': 0,
  'src/catalog/': 0,
};

describe('DDD: deprecated shim directories never grow', () => {
  for (const [dir, ceiling] of Object.entries(SHIM_CEILINGS)) {
    it(`keeps ${dir} file count at or below ${ceiling}`, () => {
      const tracked = execSync(
        `git ls-files -- "${dir}"`,
        { cwd: PROJECT_ROOT, encoding: 'utf8' },
      ).trim();
      const count = tracked.split('\n').filter(Boolean).length;
      expect(count).toBeLessThanOrEqual(ceiling);
    });
  }
});
