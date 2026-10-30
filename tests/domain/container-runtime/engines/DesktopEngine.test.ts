import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { DesktopEngine } from '../../../../src/domain/container-runtime/infrastructure/engines/desktop/DesktopEngine.js';
import { spawnNativeCommand } from '../../../../src/shared/runtime/core/CommandSpawn.js';

jest.mock('../../../../src/shared/config/index.js', () => ({
  config: {
    dockerCliPath: 'docker',
    dockerSandboxRuntime: undefined,
    dockerSandboxMemoryMb: 512,
    dockerSandboxCpuLimit: 1,
    dockerSandboxPidsLimit: 64,
    dockerSandboxCapDropAll: true,
    dockerSandboxNoNewPrivileges: true,
    dockerSandboxReadOnly: true,
  },
}));

jest.mock('../../../../src/shared/runtime/core/CommandSpawn.js', () => ({
  spawnCommand: jest.fn(),
  spawnNativeCommand: jest.fn(),
}));

jest.mock('../../../../src/contracts/public/errors.js', () => ({
  ZavorthPublicError: class {
    public constructor(public statusCode: number, public code: string, public message: string, public details?: unknown[]) {}
  },
}));

jest.mock('../../../../src/domain/governance/infrastructure/sandbox/SandboxPolicyService.js', () => ({
  SandboxPolicyService: class {
    public isPortAllowed(port: number): boolean {
      return port >= 1025 && port <= 65535;
    }
  },
}));

jest.mock('../../../../src/domain/governance/infrastructure/sandbox/SandboxPortHuntingService.js', () => ({
  SandboxPortHuntingService: class {
    public async findAvailablePort(opts: { startPort: number; endPort: number; host: string }): Promise<number> {
      return opts.startPort;
    }
  },
}));

jest.mock('../../../../src/logger.js', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

function mockSpawnWithClose(code = 0, stdoutData?: string): NodeJS.ProcessStream {
  let dataCb: ((chunk: Buffer | string) => void) | null = null;
  const child = {
    stdout: {
      on: jest.fn((event: string, cb: (chunk: Buffer | string) => void) => {
        if (event === 'data') dataCb = cb;
      }),
      once: jest.fn(),
    },
    stderr: { on: jest.fn(), once: jest.fn() },
    kill: jest.fn(),
    on: jest.fn((event: string, cb: (code: number | null) => void) => {
      if (event === 'close') {
        setImmediate(() => {
          if (dataCb && stdoutData) {
            dataCb(Buffer.from(stdoutData));
          }
          cb(code);
        });
      }
    }),
  } as unknown as NodeJS.ProcessStream;
  return child;
}

describe('DesktopEngine', () => {
  it('has correct name and capabilities', () => {
    const engine = new DesktopEngine();
    expect(engine.name).toBe('desktop');
    expect(engine.capabilities.desktop).toBe(true);
    expect(engine.capabilities.exec).toBe(false);
    expect(engine.capabilities.rootless).toBe(false);
  });

  it('isAvailable returns true when docker version succeeds', async () => {
    (spawnNativeCommand as jest.Mock).mockReturnValue(mockSpawnWithClose(0));
    const engine = new DesktopEngine();
    expect(await engine.isAvailable()).toBe(true);
  });

  it('create returns a running desktop handle with vnc url', async () => {
    (spawnNativeCommand as jest.Mock).mockReturnValue(mockSpawnWithClose(0, 'container-abc123\n'));
    const engine = new DesktopEngine();
    const handle = await engine.create({
      image: 'selenium/standalone-chrome',
      labels: { 'zavorth.agent.id': 'test-agent' },
    });
    expect(handle.engine).toBe('desktop');
    expect(handle.status).toBe('running');
    expect(handle.urls).toHaveLength(1);
    expect(handle.urls[0]).toMatch(/^vnc:\/\/127\.0\.0\.1:\d+$/);
  });

  it('getDesktopSession returns session info', async () => {
    (spawnNativeCommand as jest.Mock).mockReturnValue(mockSpawnWithClose(0, 'container-abc123\n'));
    const engine = new DesktopEngine();
    const handle = await engine.create({
      image: 'selenium/standalone-chrome',
      labels: { 'zavorth.agent.id': 'session-1' },
    });
    const session = engine.getDesktopSession(handle.id);
    expect(session).not.toBeNull();
    expect(session?.vncUrl).toMatch(/^vnc:\/\/127\.0\.0\.1:\d+$/);
    expect(session?.containerId).toBeDefined();
  });

  it('exec throws (desktop does not support one-shot exec)', async () => {
    const engine = new DesktopEngine();
    const handle = { id: 'desktop-test', engine: 'desktop', status: 'running', ports: [], urls: [], createdAt: new Date() };
    await expect(engine.exec(handle, { command: 'echo', args: ['hi'] })).rejects.toThrow(/One-shot exec/);
  });

  it('remove does not throw for non-existent session', async () => {
    const engine = new DesktopEngine();
    const handle = { id: 'nonexistent', engine: 'desktop', status: 'running', ports: [], urls: [], createdAt: new Date() };
    await expect(engine.remove(handle)).resolves.toBeUndefined();
  });
});
