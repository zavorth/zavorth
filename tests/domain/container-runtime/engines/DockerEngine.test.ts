import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { EventEmitter } from 'events';
import { DockerEngine } from '../../../../src/domain/container-runtime/infrastructure/engines/docker/DockerEngine.js';
import {
  execNativeCommandSync,
  spawnNativeCommand,
} from '../../../../src/shared/runtime/core/CommandSpawn.js';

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

describe('DockerEngine', () => {
  it('has correct name and capabilities', () => {
    const engine = new DockerEngine();
    expect(engine.name).toBe('docker');
    expect(engine.capabilities.exec).toBe(true);
    expect(engine.capabilities.desktop).toBe(false);
    expect(engine.capabilities.rootless).toBe(false);
  });

  it('isAvailable returns true when docker version succeeds', async () => {
    (execNativeCommandSync as jest.Mock).mockReturnValue({ status: 0, stdout: '24.0.0', stderr: '' });
    const engine = new DockerEngine();
    expect(await engine.isAvailable()).toBe(true);
  });

  it('isAvailable returns false when docker version fails', async () => {
    (execNativeCommandSync as jest.Mock).mockImplementation(() => { throw new Error('docker not found'); });
    const engine = new DockerEngine();
    expect(await engine.isAvailable()).toBe(false);
  });

  it('create returns a running container handle', async () => {
    (spawnNativeCommand as jest.Mock).mockReturnValue(mockSpawnWithClose(0, 'container-abc123\n'));
    const engine = new DockerEngine();
    const handle = await engine.create({ image: 'nginx:latest' });
    expect(handle.engine).toBe('docker');
    expect(handle.status).toBe('running');
    expect(handle.id.startsWith('docker-')).toBe(true);
  });

  it('exec returns ExecResult', async () => {
    (spawnNativeCommand as jest.Mock).mockReturnValue(mockSpawnWithClose(0, 'hi\n'));
    const engine = new DockerEngine();
    const handle = { id: 'docker-test', engine: 'docker', status: 'running', ports: [], urls: [], createdAt: new Date() };
    const result = await engine.exec(handle, { command: 'echo', args: ['hi'] });
    expect(result).toHaveProperty('stdout');
    expect(result).toHaveProperty('stderr');
    expect(result).toHaveProperty('exitCode');
    expect(result).toHaveProperty('durationMs');
  });

  it('remove does not throw', async () => {
    (execNativeCommandSync as jest.Mock).mockReturnValue({ status: 0, stdout: '', stderr: '' });
    const engine = new DockerEngine();
    const handle = { id: 'docker-test', engine: 'docker', status: 'running', ports: [], urls: [], createdAt: new Date() };
    await expect(engine.remove(handle)).resolves.toBeUndefined();
  });
});
