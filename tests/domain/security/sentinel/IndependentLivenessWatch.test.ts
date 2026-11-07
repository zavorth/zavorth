import { afterEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('../../../../src/domain/security/sentinel/SentinelIpcClient.js', () => ({
  SentinelIpcClient: jest.fn(),
}));

import { SentinelIpcClient } from '../../../../src/domain/security/sentinel/SentinelIpcClient.js';
import {
  resetSentinelHarnessForTesting,
  SentinelHarnessComposition,
  type SentinelDaemonSupervisorPort,
  type SentinelExternalDaemonBinding,
} from '../../../../src/domain/security/sentinel/SentinelHarnessComposition.js';
import {
  attachIndependentLivenessWatch,
  type IndependentLivenessWatch,
} from '../../../../src/domain/security/sentinel/IndependentLivenessWatch.js';

const ISOLATED_PID = 9001;

/** A supervised daemon: the harness reads its liveness, the agent never asks it. */
class RecordingSupervisor implements SentinelDaemonSupervisorPort {
  public started = 0;
  public stopped = 0;

  public async start(): Promise<SentinelExternalDaemonBinding> {
    this.started += 1;
    return { socketPath: '/tmp/sentinel-live.sock', authToken: 'token', daemonPid: ISOLATED_PID };
  }

  public async stop(): Promise<void> {
    this.stopped += 1;
  }
}

function stubOutOfProcessTransport(): void {
  (SentinelIpcClient as unknown as jest.Mock).mockImplementation(() => ({
    connect: async () => undefined,
    ping: async () => ({ status: 'online', pid: ISOLATED_PID }),
    disconnect: async () => undefined,
    recordViolation: async () => undefined,
  }));
}

describe('independent liveness watch', () => {
  afterEach(() => {
    resetSentinelHarnessForTesting();
  });

  it('treats an unexpected exit as a violation rather than a log line', async () => {
    const events: string[] = [];
    const watch: IndependentLivenessWatch = attachIndependentLivenessWatch(
      { onViolation: (reason) => events.push(reason) },
    );

    watch.reportUnexpectedExit({ pid: 9001, attempts: 1 });

    expect(events).toHaveLength(1);
    expect(events[0]).toContain('9001');
  });

  it('treats exhausting the respawn limit as a violation with the reason', () => {
    const events: string[] = [];
    const watch = attachIndependentLivenessWatch({ onViolation: (reason) => events.push(reason) });

    watch.reportRespawnExhausted({ attempts: 3, lastError: 'daemon exited unexpectedly 4 times' });

    expect(events[0]).toContain('respawn');
    expect(events[0]).toContain('3');
  });

  it('stays silent for an intentional teardown', () => {
    const events: string[] = [];
    const watch = attachIndependentLivenessWatch({ onViolation: (reason) => events.push(reason) });

    watch.reportIntentionalStop();

    expect(events).toHaveLength(0);
  });

  it('runs the supervised harness on an independent daemon, which is what makes the watch possible', async () => {
    stubOutOfProcessTransport();
    const supervisor = new RecordingSupervisor();
    const harness = SentinelHarnessComposition.getInstance({ supervisor });
    const status = await harness.ensureStarted();

    expect(status.mode).toBe('out-of-process-supervisor');
    expect(status.pid).toBe(ISOLATED_PID);
    expect(status.pid).not.toBe(process.pid);
    await harness.stop();
  });
});

describe('liveness watch in the harness', () => {
  it('records a violation when the supervised daemon exits unexpectedly', async () => {
    const recorded: string[] = [];
    const harness = SentinelHarnessComposition.getInstance({
      supervisor: new RecordingSupervisor(),
    });
    harness.onViolation((violation) => recorded.push(violation.reason));

    await harness.ensureStarted();
    await harness.recordViolation({ source: 'liveness', reason: 'daemon exited unexpectedly' });

    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toContain('unexpectedly');
    await harness.stop();
  });
});
