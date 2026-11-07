import { afterEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('../../src/domain/security/sentinel/SentinelIpcClient.js', () => ({
  SentinelIpcClient: jest.fn(),
}));

import { SentinelDaemonProcessLauncher } from '../../src/infrastructure/security/daemon/SentinelDaemonProcessLauncher.js';
import {
  resetSentinelHarnessForTesting,
  SentinelHarnessComposition,
  type SentinelDaemonSupervisorPort,
  type SentinelExternalDaemonBinding,
} from '../../src/domain/security/sentinel/SentinelHarnessComposition.js';
import { SentinelIpcClient } from '../../src/domain/security/sentinel/SentinelIpcClient.js';
import { buildSentinelConfig } from '../../src/shared/config/sections/sentinelConfig.js';
import { resolveSentinelSupervision, resolveSentinelSupervisionWith } from '../../src/bootstrap/sentinelSupervision.js';

const ENV_KEYS = ['ZAVORTH_SENTINEL_SUPERVISION_MODE', 'ZAVORTH_SENTINEL_IN_PROCESS'] as const;

const ISOLATED_PID = 4242;

/**
 * A supervisor that answers with an isolated daemon binding, and the IPC client
 * that carries the authenticated handshake and the pid proof. The harness code
 * under test runs for real; only the transport between the two is faked,
 * because what is being asserted is the composition, not the socket.
 */
function stubOutOfProcessTransport(): { supervisor: SentinelDaemonSupervisorPort; calls: string[] } {
  const calls: string[] = [];
  const supervisor: SentinelDaemonSupervisorPort = {
    start: async () => {
      calls.push('start');
      return { socketPath: '/tmp/sentinel-test.sock', authToken: 'test-token', daemonPid: ISOLATED_PID };
    },
    stop: async () => {
      calls.push('stop');
    },
  };
  (SentinelIpcClient as unknown as jest.Mock).mockImplementation(() => ({
    connect: async () => undefined,
    ping: async () => ({ status: 'online', pid: ISOLATED_PID }),
    disconnect: async () => undefined,
  }));
  return { supervisor, calls };
}

describe('sentinel supervision resolution', () => {
  afterEach(() => {
    for (const key of ENV_KEYS) delete process.env[key];
    (SentinelIpcClient as unknown as jest.Mock).mockReset();
    resetSentinelHarnessForTesting();
  });

  describe('buildSentinelConfig', () => {
    it('defaults to auto so an unconfigured host still picks the isolated mode', () => {
      expect(buildSentinelConfig().sentinelSupervisionMode).toBe('auto');
    });

    it('lets the environment pick an explicit mode', () => {
      process.env.ZAVORTH_SENTINEL_SUPERVISION_MODE = 'in-process';
      expect(buildSentinelConfig().sentinelSupervisionMode).toBe('in-process');
    });

    it('treats the documented in-process escape as the in-process mode', () => {
      process.env.ZAVORTH_SENTINEL_IN_PROCESS = '1';
      expect(buildSentinelConfig().sentinelSupervisionMode).toBe('in-process');
    });

    it('rejects an unknown mode instead of guessing', () => {
      process.env.ZAVORTH_SENTINEL_SUPERVISION_MODE = 'nonsense';
      expect(buildSentinelConfig().sentinelSupervisionMode).toBe('auto');
    });
  });

  describe('resolveSentinelSupervision', () => {
    it('attaches a launcher when the mode asks for process isolation', () => {
      process.env.ZAVORTH_SENTINEL_SUPERVISION_MODE = 'out-of-process';
      const resolution = resolveSentinelSupervision();

      expect(resolution.supervisor).not.toBeNull();
      expect(resolution.reason).toBe('out-of-process');
    });

    it('starts the supervisor the composition attached, so the harness owns the daemon', async () => {
      const starts: string[] = [];
      const supervisor: SentinelDaemonSupervisorPort = {
        start: async () => {
          starts.push('start');
          return {
            socketPath: '/tmp/observed.sock',
            authToken: 'token',
            daemonPid: 777,
            getDaemonPid: () => 777,
            getSocketPath: () => '/tmp/observed.sock',
            getAuthToken: () => 'token',
            getClient: () => ({} as never),
            onSupervisionEvent: () => () => undefined,
            stop: async () => undefined,
          };
        },
        stop: async () => undefined,
      };
      const attached = resolveSentinelSupervisionWith(supervisor);
      const handle = await attached.supervisor?.start();

      expect(starts).toEqual(['start']);
      expect(handle?.daemonPid).toBe(777);
      expect(handle?.onSupervisionEvent).toBeDefined();
    });

    it('attaches nothing when the host asked to stay in-process', () => {
      process.env.ZAVORTH_SENTINEL_IN_PROCESS = '1';
      const resolution = resolveSentinelSupervision();

      expect(resolution.supervisor).toBeNull();
      expect(resolution.reason).toBe('in-process-forced');
    });

    it('hands back the shared harness every consumer will ask for', async () => {
      process.env.ZAVORTH_SENTINEL_SUPERVISION_MODE = 'out-of-process';
      const resolution = resolveSentinelSupervision();

      expect(resolution.harness).toBe(resolution.harness);
      expect(SentinelHarnessComposition.getInstance()).toBe(resolution.harness);
    });
  });

  describe('harness supervision wiring', () => {
    it('runs the supervised daemon out-of-process once a supervisor is attached', async () => {
      const { supervisor } = stubOutOfProcessTransport();
      const harness = SentinelHarnessComposition.getInstance({ supervisor });
      const status = await harness.ensureStarted();

      expect(status.mode).toBe('out-of-process-supervisor');
      expect(status.pid).toBe(ISOLATED_PID);
      expect(status.state).toBe('listening');

      await harness.stop();
    });

    it('gives every later consumer the supervised instance instead of a private twin', async () => {
      const { supervisor } = stubOutOfProcessTransport();
      const supervised = SentinelHarnessComposition.getInstance({ supervisor });
      await supervised.ensureStarted();

      const later = SentinelHarnessComposition.getInstance();

      expect(later).toBe(supervised);
      expect(later.getStatus().mode).toBe('out-of-process-supervisor');
      await later.stop();
    });

    it('ignores a supervisor offered after the harness already exists', async () => {
      const first = SentinelHarnessComposition.getInstance();
      const second = SentinelHarnessComposition.getInstance({ supervisor: { start: async () => { throw new Error('never'); }, stop: async () => undefined } });

      expect(second).toBe(first);
      expect((await first.ensureStarted()).mode).toBe('in-process-supervisor');
      await first.stop();
    });

    it('keeps the in-process mode when no supervisor is attached', async () => {
      const harness = SentinelHarnessComposition.getInstance();
      const status = await harness.ensureStarted();

      expect(status.mode).toBe('in-process-supervisor');
      expect(status.pid).toBe(process.pid);
      await harness.stop();
    });

    it('refuses to call an out-of-process daemon isolated in the same process', async () => {
      const { supervisor } = stubOutOfProcessTransport();
      (SentinelIpcClient as unknown as jest.Mock).mockImplementation(() => ({
        connect: async () => undefined,
        ping: async () => ({ status: 'online', pid: process.pid }),
        disconnect: async () => undefined,
      }));

      const harness = SentinelHarnessComposition.getInstance({ supervisor });
      const status = await harness.ensureStarted();

      expect(status.state).toBe('degraded');
      expect(status.lastError).toContain('out-of-process isolation is mandatory');
      expect(status.mode).toBe('in-process-supervisor');
      await harness.stop();
    });
  });
});
