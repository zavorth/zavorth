import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { DockerEngine } from '../../../../src/domain/container-runtime/infrastructure/engines/docker/DockerEngine.js';
import type { ContainerHandle } from '../../../../src/domain/container-runtime/domain/models/ContainerHandle.js';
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

class MockSpawnProcess extends EventEmitter {
  public readonly stdout = new PassThrough();
  public readonly stderr = new PassThrough();
  public readonly kill = jest.fn(() => true);
}

function mockSpawnWithClose(code = 0, stdoutData?: string): MockSpawnProcess {
  const child = new MockSpawnProcess();
  setImmediate(() => {
    if (stdoutData) {
      child.stdout.write(stdoutData);
    }
    child.emit('close', code);
  });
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
    (spawnNativeCommand as jest.Mock).mockImplementation(() => mockSpawnWithClose(0, 'container-abc123\n'));
    const engine = new DockerEngine();
    const handle = await engine.create({ image: 'nginx:latest' });
    expect(handle.engine).toBe('docker');
    expect(handle.status).toBe('running');
    expect(handle.id.startsWith('docker-')).toBe(true);
  });

  it('exec returns ExecResult', async () => {
    (spawnNativeCommand as jest.Mock).mockImplementation(() => mockSpawnWithClose(0, 'hi\n'));
    const engine = new DockerEngine();
    const handle = {
      id: 'docker-test',
      engine: 'docker',
      status: 'running',
      ports: [],
      urls: [],
      createdAt: new Date(),
    } satisfies ContainerHandle;
    const result = await engine.exec(handle, { command: 'echo', args: ['hi'] });
    expect(result).toHaveProperty('stdout');
    expect(result).toHaveProperty('stderr');
    expect(result).toHaveProperty('exitCode');
    expect(result).toHaveProperty('durationMs');
  });

  it('remove does not throw', async () => {
    (execNativeCommandSync as jest.Mock).mockReturnValue({ status: 0, stdout: '', stderr: '' });
    const engine = new DockerEngine();
    const handle = {
      id: 'docker-test',
      engine: 'docker',
      status: 'running',
      ports: [],
      urls: [],
      createdAt: new Date(),
    } satisfies ContainerHandle;
    await expect(engine.remove(handle)).resolves.toBeUndefined();
  });

  it('remove fails closed when Docker rejects the cleanup', async () => {
    (execNativeCommandSync as jest.Mock).mockImplementation(() => {
      throw Object.assign(new Error('docker rm failed'), {
        status: 1,
        stdout: '',
        stderr: 'container is running',
      });
    });
    const engine = new DockerEngine();
    const handle = {
      id: 'docker-test',
      engine: 'docker',
      status: 'running',
      ports: [],
      urls: [],
      createdAt: new Date(),
    } satisfies ContainerHandle;

    await expect(engine.remove(handle)).rejects.toThrow('could not remove container');
  });

  it('removeImage inspects and removes the requested image', async () => {
    (spawnNativeCommand as jest.Mock).mockImplementation(() => mockSpawnWithClose(0));
    const engine = new DockerEngine();

    await expect(engine.removeImage('sandbox:latest')).resolves.toBeUndefined();

    expect(spawnNativeCommand).toHaveBeenCalledTimes(2);
    expect((spawnNativeCommand as jest.Mock).mock.calls[0]?.[1]).toEqual([
      'image',
      'inspect',
      'sandbox:latest',
    ]);
    expect((spawnNativeCommand as jest.Mock).mock.calls[1]?.[1]).toEqual([
      'image',
      'rm',
      '-f',
      'sandbox:latest',
    ]);
  });
});
