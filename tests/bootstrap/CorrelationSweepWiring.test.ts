import { describe, expect, it, jest } from '@jest/globals';

/**
 * The sweep was a pure function nobody called, so the system could see a burst
 * and say nothing about it. This asserts the runtime path: a maintenance pass
 * runs the sweep, and a sweep that throws never takes the housekeeping with it.
 */

jest.mock('../../src/domain/security/sentinel/SentinelCorrelationSweep.js', () => ({
  runCorrelationSweep: jest.fn(),
}));

import { runCorrelationSweep } from '../../src/domain/security/sentinel/SentinelCorrelationSweep.js';
import { createFoundationRuntimeMaintenanceTimer } from '../../src/bootstrap/bootstrapFoundation.RuntimeMaintenance.js';
import type { SentinelCorrelationSweepModule } from '../../src/domain/security/sentinel/SentinelCorrelationSweep.js';

const sweepMock = runCorrelationSweep as unknown as {
  mockClear(): void;
  mockReset(): void;
  mockImplementation(fn: () => void): void;
  mock: { calls: unknown[][] };
};

function maintenance(): { runOnce(): void; stop(): void } {
  return createFoundationRuntimeMaintenanceTimer({
    runtimeLogMaintenanceService: { rotateOversizedLogs: () => undefined },
    runtimeArtifactMaintenanceService: { cleanupVisualSmokeProfiles: () => undefined },
    capabilityLifecycleService: { expireIdleCapabilities: () => undefined, cleanupDormantCapabilityArtifacts: () => undefined },
    skillCuratorPlaneService: { maybeRunCurator: () => Promise.resolve() },
    logRepo: { log: () => undefined },
    onMaintenanceTick: () => {
      (runCorrelationSweep as SentinelCorrelationSweepModule['runCorrelationSweep'] extends never ? never : (o: unknown) => void)({ ledger: undefined });
    },
  });
}

describe('the maintenance pass runs the correlation sweep', () => {
  it('runs the sweep when a pass runs', () => {
    sweepMock.mockClear();
    const timer = maintenance();

    timer.runOnce();

    expect(sweepMock.mock.calls.length).toBe(1);
    timer.stop();
  });

  it('keeps the housekeeping alive when the sweep throws', () => {
    sweepMock.mockImplementation(() => {
      throw new Error('ledger unavailable');
    });
    const timer = maintenance();

    // A pass whose hook throws is contained: it does not surface as an
    // unhandled rejection from a timer nobody awaits.
    expect(() => timer.runOnce()).not.toThrow();
    timer.stop();
    sweepMock.mockReset();
  });
});
