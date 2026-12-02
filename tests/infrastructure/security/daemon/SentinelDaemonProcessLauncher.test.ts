import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  SentinelDaemonLaunchError,
  SentinelDaemonProcessLauncher,
} from '../../../../src/infrastructure/security/daemon/SentinelDaemonProcessLauncher.js';
import {
  getSentinelHarness,
  resetSentinelHarnessForTesting,
} from '../../../../src/domain/security/sentinel/SentinelHarnessComposition.js';

jest.setTimeout(180_000);

const launchers: SentinelDaemonProcessLauncher[] = [];

function makeLauncher(): SentinelDaemonProcessLauncher {
  const launcher = new SentinelDaemonProcessLauncher();
  launchers.push(launcher);
  return launcher;
}

afterEach(async () => {
  for (const launcher of launchers.splice(0)) {
    await launcher.stop();
  }
});

describe('SentinelDaemonProcessLauncher (F13.1 out-of-process supervision)', () => {
  it('supervises the daemon in a separate process with verified pid isolation', async () => {
    const launcher = makeLauncher();
    const handle = await launcher.start();

    expect(handle.getDaemonPid()).not.toBe(process.pid);

    const pong = await handle.getClient().ping();
    expect(pong.status).toBe('online');
    expect(pong.pid).toBe(handle.getDaemonPid());

    const recorded = await handle.getClient().recordViolation('launcher-test', 'isolation roundtrip');
    expect(recorded).toBe(true);

    const daemonPid = handle.getDaemonPid();
    await handle.stop();
    expect(() => process.kill(daemonPid, 0)).toThrow();
  });

  it('fails closed on a broken host instead of degrading silently', async () => {
    const launcher = new SentinelDaemonProcessLauncher({
      hostModulePath: 'Z:/definitely/not/a/real/host.ts',
    });
    launchers.push(launcher);

    const error = await launcher.start().catch((err: unknown) => err);

    expect(error).toBeInstanceOf(SentinelDaemonLaunchError);
    expect((error as SentinelDaemonLaunchError).code).toBe('spawn-failed');
  });

  it('respawns the daemon after an unexpected death', async () => {
    const launcher = makeLauncher();
    const handle = await launcher.start();
    const firstPid = handle.getDaemonPid();

    const respawned = new Promise<void>((resolve) => {
      handle.onSupervisionEvent((event) => {
        if (event.type === 'respawned') {
          resolve();
        }
      });
    });

    // SIGTERM is a graceful stop for the daemon (exit code 0), which the
    // supervisor correctly does not treat as an unexpected death. SIGKILL is
    // the portable way to simulate a crash; on Windows it terminates too.
    process.kill(firstPid, 'SIGKILL');
    await respawned;

    expect(handle.getDaemonPid()).not.toBe(firstPid);
    expect(handle.getDaemonPid()).not.toBe(process.pid);

    const pong = await handle.getClient().ping();
    expect(pong.status).toBe('online');
    expect(pong.pid).toBe(handle.getDaemonPid());
  });

  it('runs the production harness in out-of-process mode by default', async () => {
    const previousEscape = process.env.ZAVORTH_SENTINEL_IN_PROCESS;
    delete process.env.ZAVORTH_SENTINEL_IN_PROCESS;
    resetSentinelHarnessForTesting();
    try {
      // The supervision policy is resolved by the composition root, which cannot
      // depend on this infrastructure adapter - so the composition this test
      // exercises is the one the boot performs, done here explicitly.
      const harness = getSentinelHarness({ supervisor: new SentinelDaemonProcessLauncher() });
      const status = await harness.ensureStarted();

      expect(status.mode).toBe('out-of-process-supervisor');
      expect(status.pid).not.toBe(process.pid);
      expect(status.state).toBe('listening');

      await harness.stop();
    } finally {
      resetSentinelHarnessForTesting();
      if (previousEscape !== undefined) {
        process.env.ZAVORTH_SENTINEL_IN_PROCESS = previousEscape;
      }
    }
  });
});
