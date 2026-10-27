import {
  DesktopSandboxRuntime,
  DesktopSessionExpiredError,
  DesktopSessionUnavailableError,
  type DesktopDockerCommandResult,
  type DesktopDockerCommandRunner,
} from '../../../../../src/domain/governance/infrastructure/sandbox/DesktopSandboxRuntime.js';
import {
  desktopSessionHandleSchema,
} from '../../../../../src/domain/governance/infrastructure/sandbox/ISandboxRuntime.js';

/**
 * DesktopSandboxRuntime unit tests. Every docker interaction goes through a
 * mocked command delegate and every host port through an injected exposePort
 * seam — no real Docker daemon, Xvfb or VNC server is ever required.
 */
describe('DesktopSandboxRuntime', () => {
  const buildHarness = (options: {
    containerIds?: readonly string[];
    runner?: DesktopDockerCommandRunner;
  } = {}) => {
    const containerIds = [...(options.containerIds ?? [])];
    let runIndex = 0;
    let nextPort = 4321;
    let now = 1_000_000;

    const defaultRunner: DesktopDockerCommandRunner = async (
      _command: string,
      args: readonly string[],
      _timeoutMs: number,
    ): Promise<DesktopDockerCommandResult> => {
      if (args.includes('run')) {
        const containerId = containerIds[runIndex] ?? `ctr-fallback-${runIndex}`;
        runIndex += 1;
        return { exitCode: 0, stdout: `${containerId}\n`, stderr: '' };
      }
      return { exitCode: 0, stdout: '', stderr: '' };
    };

    const runner = jest.fn(options.runner ?? defaultRunner);

    const runtime = new DesktopSandboxRuntime({
      commandRunner: runner,
      exposePort: async () => {
        const port = nextPort;
        nextPort += 1;
        return port;
      },
      now: () => now,
      imageName: 'test/xvfb-vnc',
    });

    return {
      runtime,
      runner,
      advance: (ms: number) => {
        now += ms;
      },
    };
  };

  it('openDesktop returns a Zod-valid handle with vncUrl, display, ttlMs and agentId', async () => {
    const { runtime } = buildHarness({ containerIds: ['ctr-alpha-1'] });

    const handle = await runtime.openDesktop({ agentId: 'spark-alpha', ttlMs: 60_000 });

    const parsed = desktopSessionHandleSchema.safeParse(handle);
    expect(parsed.success).toBe(true);
    expect(handle.vncUrl).toBe('vnc://127.0.0.1:4321');
    expect(handle.display).toBe(':1');
    expect(handle.ttlMs).toBe(60_000);
    expect(handle.agentId).toBe('spark-alpha');

    // Omitted ttlMs falls back to the runtime default (mirrors serve()).
    const withDefaultTtl = await runtime.openDesktop({ agentId: 'spark-beta' });
    expect(withDefaultTtl.ttlMs).toBe(30 * 60 * 1000);
  });

  it('reuses the same session for the same agentId: same container, refreshed TTL', async () => {
    const { runtime, runner } = buildHarness({ containerIds: ['ctr-alpha-1'] });

    const first = await runtime.openDesktop({ agentId: 'spark-alpha', ttlMs: 60_000 });
    const second = await runtime.openDesktop({ agentId: 'spark-alpha', ttlMs: 120_000 });

    expect(second.vncUrl).toBe(first.vncUrl);
    expect(second.display).toBe(first.display);
    expect(second.ttlMs).toBe(120_000);

    const sessions = runtime.listActiveDesktopSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].containerId).toBe('ctr-alpha-1');

    const runCalls = runner.mock.calls.filter((call) => call[1].includes('run'));
    expect(runCalls).toHaveLength(1);
  });

  it('destroys an expired session on access and creates a fresh one on the next openDesktop', async () => {
    const { runtime, runner, advance } = buildHarness({ containerIds: ['ctr-old', 'ctr-new'] });

    await runtime.openDesktop({ agentId: 'spark-alpha', ttlMs: 60_000 });
    const before = runtime.listActiveDesktopSessions();
    expect(before).toHaveLength(1);
    expect(before[0].containerId).toBe('ctr-old');

    advance(120_000); // TTL elapsed on the injected clock; the real timer is still far away.

    // Accessing the expired session surfaces the typed expiry error and tears the container down.
    await expect(runtime.getDesktopSession('spark-alpha')).rejects.toBeInstanceOf(DesktopSessionExpiredError);
    expect(runtime.listActiveDesktopSessions()).toHaveLength(0);

    const rmCalls = runner.mock.calls.filter((call) => call[1].includes('rm'));
    expect(rmCalls).toHaveLength(1);
    expect(rmCalls[0][1]).toContain('ctr-old');

    const second = await runtime.openDesktop({ agentId: 'spark-alpha', ttlMs: 60_000 });
    const after = runtime.listActiveDesktopSessions();
    expect(after).toHaveLength(1);
    expect(after[0].containerId).toBe('ctr-new');
    expect(after[0].containerId).not.toBe(before[0].containerId);
    expect(second.display).toBe(':2');
  });

  it('isolates sessions per agentId: different containers, displays and vnc urls', async () => {
    const { runtime } = buildHarness({ containerIds: ['ctr-alpha', 'ctr-beta'] });

    const alpha = await runtime.openDesktop({ agentId: 'spark-alpha', ttlMs: 60_000 });
    const beta = await runtime.openDesktop({ agentId: 'spark-beta', ttlMs: 60_000 });

    expect(alpha.agentId).toBe('spark-alpha');
    expect(beta.agentId).toBe('spark-beta');
    expect(alpha.display).not.toBe(beta.display);
    expect(alpha.vncUrl).not.toBe(beta.vncUrl);

    const sessions = runtime.listActiveDesktopSessions();
    expect(sessions).toHaveLength(2);
    expect(new Set(sessions.map((session) => session.containerId))).toEqual(
      new Set(['ctr-alpha', 'ctr-beta']),
    );
  });

  it('fails fast with DesktopSessionUnavailableError when the command delegate fails — no silent fallback', async () => {
    // A throwing delegate (e.g. docker CLI missing / daemon unreachable).
    const throwing = buildHarness({
      runner: async () => {
        throw new Error('docker daemon unreachable');
      },
    });
    await expect(
      throwing.runtime.openDesktop({ agentId: 'spark-alpha', ttlMs: 60_000 }),
    ).rejects.toBeInstanceOf(DesktopSessionUnavailableError);
    expect(throwing.runtime.listActiveDesktopSessions()).toHaveLength(0);

    // A failing docker run (non-zero exit code) fails just as loudly.
    const failing = buildHarness({
      runner: async (_command: string, args: readonly string[], _timeoutMs: number) =>
        args.includes('run')
          ? { exitCode: 125, stdout: '', stderr: 'docker: image not found.' }
          : { exitCode: 0, stdout: '', stderr: '' },
    });
    await expect(
      failing.runtime.openDesktop({ agentId: 'spark-alpha', ttlMs: 60_000 }),
    ).rejects.toBeInstanceOf(DesktopSessionUnavailableError);
    expect(failing.runtime.listActiveDesktopSessions()).toHaveLength(0);
  });
});
