import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { AutonomySchedulePlane } from '../../../../../src/domain/execution/application/services/AutonomySchedulePlane.js';

/**
 * The standalone CronDrainService was retired when the scheduler consolidated;
 * its two responsibilities now live on the unified engine. This suite keeps the
 * contract that mattered: the plane's in-flight accounting must return to zero
 * after any processDue attempt, including the blocked-without-task-plane path,
 * so a shutdown drain never observes a stuck counter.
 */
describe('AutonomySchedulePlane drain accounting', () => {
  let root: string;
  let plane: AutonomySchedulePlane;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cron-drain-'));
    plane = new AutonomySchedulePlane({
      storageDir: path.join(root, 'cron'),
      taskPlane: null,
    });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('reports drain status with zero in-flight', () => {
    const status = plane.getDrainStatus();
    expect(status.processDueInFlight).toBe(0);
    expect(status.totalRoutines).toBe(0);
  });

  it('returns the processDue in-flight counter to zero after a blocked attempt', () => {
    expect(plane.getDrainStatus().processDueInFlight).toBe(0);

    // Without a task plane the call blocks quickly, but the counter must still be
    // released by the try/finally rather than left raised.
    const result = plane.processDue({ dryRun: true });
    expect(result.ok).toBe(false);

    expect(plane.getDrainStatus().processDueInFlight).toBe(0);
  });

  it('keeps drain storage usable without starting a process tick', () => {
    const status = plane.getDrainStatus();
    expect(status.processDueInFlight).toBe(0);
    expect(status.totalRoutines).toBe(0);
    // Storage is materialized on construction so restart survival holds even when
    // the daemon never ticks.
    expect(fs.existsSync(path.join(root, 'cron'))).toBe(true);
  });
});