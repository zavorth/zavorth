import {
  decideReasoningEffort as decideRuntime,
  reasoningEffortRank as rankRuntime,
} from '../src/domain/governance/application/ZavorthEffortGovernanceService.js';
import {
  decideReasoningEffort as decideShared,
  reasoningEffortRank as rankShared,
} from '../apps/shared/src/reasoning-effort.js';

/**
 * The runtime owns the effort law; apps/shared mirrors it for the desktop
 * picker. This guard keeps the two identical — if either side changes its
 * mind about a verdict, the build fails instead of the surfaces drifting.
 *
 * Run with `--experimental-vm-modules` (the shared package is an ESM scope,
 * same as the repo's other ESM-touching suites).
 */

const REQUESTED = [
  '',
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'ultra',
  '  HIGH  ',
  'standard',
  'light',
  'fast',
  'deep',
  'heavy',
  'massive',
  'ultracode',
  'ultra-code',
  'bogus',
];

const CAPS = ['', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'standard', 'bogus'];

describe('reasoning effort law stays mirrored between runtime and shared', () => {
  it('agrees on every rank', () => {
    for (const value of [...REQUESTED, ...CAPS]) {
      expect(rankShared(value)).toBe(rankRuntime(value));
    }
  });

  it('agrees on every verdict across the requested × cap matrix', () => {
    for (const requested of REQUESTED) {
      for (const cap of CAPS) {
        expect(decideShared(requested, { cap })).toEqual(decideRuntime(requested, { cap }));
      }
    }
  });

  it('agrees on fallback defaults', () => {
    for (const defaultEffort of ['low', 'medium', 'ultra', '']) {
      expect(decideShared('bogus', { cap: 'high', defaultEffort })).toEqual(
        decideRuntime('bogus', { cap: 'high', defaultEffort }),
      );
      expect(decideShared('', { cap: '', defaultEffort })).toEqual(decideRuntime('', { cap: '', defaultEffort }));
    }
  });
});
