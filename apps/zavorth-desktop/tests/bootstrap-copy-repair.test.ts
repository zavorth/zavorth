// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { decideBootstrapRepair } from '../electron/updater/bootstrap-repair-guard.js';
import {
  bootstrapStageLabel,
  describeBootstrapFailure,
  humanizeStageName,
  missingInstallPartMessage,
} from '../electron/updater/bootstrap-failure-copy.js';

describe('decideBootstrapRepair', () => {
  it('soft-restarts within budget regardless of backend liveness', () => {
    expect(decideBootstrapRepair({ attempt: 1, primaryBackendAlive: true })).toMatchObject({
      hardReinstall: false,
      attempt: 1,
    });
    expect(decideBootstrapRepair({ attempt: 3, primaryBackendAlive: false })).toMatchObject({
      hardReinstall: false,
    });
  });

  it('escalates past the soft budget', () => {
    const decision = decideBootstrapRepair({ attempt: 4, primaryBackendAlive: true });
    expect(decision.hardReinstall).toBe(true);
    expect(decision.reason).toContain('soft-restart budget');
    expect(decideBootstrapRepair({ attempt: 2, maxSoftAttempts: 1, primaryBackendAlive: true }).hardReinstall).toBe(
      true,
    );
  });

  it('clamps invalid attempts to 1', () => {
    expect(decideBootstrapRepair({ attempt: 0, primaryBackendAlive: false }).attempt).toBe(1);
  });
});

describe('bootstrap failure copy', () => {
  it('labels known stages and humanizes unknown ones', () => {
    expect(bootstrapStageLabel('venv')).toBe('Python environment');
    expect(bootstrapStageLabel('custom-step')).toBe('Custom step');
    expect(bootstrapStageLabel(null)).toBeNull();
    expect(humanizeStageName('')).toBe('');
  });

  it('builds lead + remedy + details', () => {
    const copy = describeBootstrapFailure('python', new Error('download failed'));
    expect(copy).toContain("'Python runtime' step");
    expect(copy).toContain('Details: download failed');
    expect(describeBootstrapFailure(null, '  ')).toContain('before it could finish');
    expect(describeBootstrapFailure(null, '  ')).toContain('Details: unknown error');
  });

  it('names the missing part for repair copy', () => {
    expect(missingInstallPartMessage('Python environment missing at /x')).toContain(
      'Python environment missing at /x',
    );
  });
});
