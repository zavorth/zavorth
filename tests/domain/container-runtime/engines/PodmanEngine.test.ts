import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { EventEmitter } from 'events';
import { PodmanEngine } from '../../../../src/domain/container-runtime/infrastructure/engines/podman/PodmanEngine.js';
import {
  execNativeCommandSync,
  spawnNativeCommand,
} from '../../../../src/shared/runtime/core/CommandSpawn.js';

jest.mock('../../../../src/shared/config/index.js', () => ({
  config: {
    podmanCliPath: 'podman',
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
  execCommandSync: jest.fn(),
  execNativeCommandSync: jest.fn(),
  spawnCommand: jest.fn(),
  spawnNativeCommand: jest.fn(),
}));

jest.mock('../../../../src/logger.js', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

function mockSpawnWithClose(code = 0, stdoutData?: string): NodeJS.ProcessStream {
  const child = {
    stdout: { on: jest.fn(), once: jest.fn() },
    stderr: { on: jest.fn(), once: jest.fn() },
    kill: jest.fn(),
    on: jest.fn((event: string, cb: (code: number | null) => void) => {
      if (event === 'close') {
        setImmediate(() => cb(code));
      }
    }),
  } as unknown as NodeJS.ProcessStream;
  if (stdoutData) {
    setImmediate(() => {
      (child.stdout as { on: (event: string, cb: (chunk: Buffer | string) => void) => void }).on(
        'data' as never,
        (cb: (chunk: Buffer | string) => void) => {
          cb(Buffer.from(stdoutData));
        },
      );
    });
  }
  return child;
}

describe('PodmanEngine', () => {
  it('has correct name and capabilities', () => {
    const engine = new PodmanEngine();
    expect(engine.name).toBe('podman');
    expect(engine.capabilities.exec).toBe(true);
    expect(engine.capabilities.desktop).toBe(true);
    expect(engine.capabilities.rootless).toBe(true);
  });

  it('isAvailable returns true when podman version succeeds', async () => {
    (execNativeCommandSync as jest.Mock).mockReturnValue({ status: 0, stdout: '4.0.0', stderr: '' });
    const engine = new PodmanEngine();
    expect(await engine.isAvailable()).toBe(true);
  });

  it('isAvailable returns false when podman version fails', async () => {
    (execNativeCommandSync as jest.Mock).mockImplementation(() => { throw new Error('podman not found'); });
    const engine = new PodmanEngine();
    expect(await engine.isAvailable()).toBe(false);
  });

  it('create returns a running container handle', async () => {
    (spawnNativeCommand as jest.Mock).mockReturnValue(mockSpawnWithClose(0, 'container-abc123\n'));
    const engine = new PodmanEngine();
    const handle = await engine.create({ image: 'nginx:latest' });
    expect(handle.engine).toBe('podman');
    expect(handle.status).toBe('running');
    expect(handle.id.startsWith('podman-')).toBe(true);
  });

  it('remove does not throw', async () => {
    (execNativeCommandSync as jest.Mock).mockReturnValue({ status: 0, stdout: '', stderr: '' });
    const engine = new PodmanEngine();
    const handle = { id: 'podman-test', engine: 'podman', status: 'running', ports: [], urls: [], createdAt: new Date() };
    await expect(engine.remove(handle)).resolves.toBeUndefined();
  });
});
