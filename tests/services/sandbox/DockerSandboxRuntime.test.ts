import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DockerSandboxRuntime } from '../../../src/services/sandbox/DockerSandboxRuntime';

describe('DockerSandboxRuntime', () => {
  it('builds a shell-wrapped docker command that stays invokable on Windows shells', () => {
    const runtime = new DockerSandboxRuntime();
    const invocation = runtime.buildWrappedInvocation(
      'echo smoke',
      'C:/workspace/zavorth',
      'shell',
    );
    const command = runtime.buildWrappedCommand(
      'echo smoke',
      'C:/workspace/zavorth',
      'shell',
    );

    if (process.platform === 'win32') {
      expect(command).toContain(' run --rm');
      expect(command).not.toContain('"docker" run');
      expect(invocation.args).toContain('-v');
      const volumeIndex = invocation.args.indexOf('-v');
      expect(invocation.args[volumeIndex + 1]).toContain(':ro');
      if (String(invocation.command).toLowerCase().includes('docker-wsl-zavorth.cmd')) {
        expect(invocation.args[volumeIndex + 1]).toContain('/mnt/c/');
      }
      return;
    }

    expect(command).toContain(' run --rm');
  });

  it('reuses the docker version probe across multiple status reads in the cache window', () => {
    const syncRunner = jest.fn(() => ({
      status: 1,
      stdout: '',
      stderr: 'docker unavailable',
      error: new Error('docker unavailable'),
    }));
    let now = 1_000;
    const runtime = new DockerSandboxRuntime({
      syncRunner,
      now: () => now,
    });

    runtime.getStatus('javascript');
    runtime.getStatus('python');
    runtime.getStatus('shell');

    expect(syncRunner).toHaveBeenCalledTimes(1);
    expect(syncRunner).toHaveBeenCalledWith(
      expect.any(String),
      ['version', '--format', '{{.Server.Version}}'],
      expect.any(Number),
    );

    now += 20_000;
    runtime.getStatus('javascript');
    expect(syncRunner).toHaveBeenCalledTimes(2);
  });

  describe('deterministic container cleanup', () => {
    function buildFakeRuntime() {
      const syncCalls: Array<{ command: string; args: string[] }> = [];
      const syncRunner = jest.fn((command: string, args: string[]) => {
        syncCalls.push({ command, args });
        return { status: 0, stdout: '', stderr: '' };
      });
      const tempBasePath = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-docker-sbx-test-'));
      return { syncCalls, syncRunner, tempBasePath };
    }

    it('runs with a deterministic --name and force-removes the container after failure', async () => {
      const { syncCalls, syncRunner, tempBasePath } = buildFakeRuntime();
      const asyncRunner = jest.fn().mockRejectedValue(new Error('docker cli killed on timeout'));
      const runtime = new DockerSandboxRuntime({ syncRunner, asyncRunner, tempBasePath });

      await expect(
        runtime.execute({ language: 'javascript', code: 'console.log(1)', timeoutMs: 1000 }),
      ).rejects.toThrow('docker cli killed on timeout');

      expect(asyncRunner).toHaveBeenCalledTimes(1);
      const runArgs = asyncRunner.mock.calls[0][1] as string[];
      expect(runArgs[0]).toBe('run');
      expect(runArgs[1]).toBe('--rm');
      const nameIndex = runArgs.indexOf('--name');
      expect(nameIndex).toBeGreaterThan(1);
      const containerName = runArgs[nameIndex + 1];
      expect(containerName).toMatch(/^zavorth-sandbox-[0-9a-f]{24}$/);

      const rmCalls = syncCalls.filter(
        (call) => call.args[0] === 'rm' && call.args[1] === '-f',
      );
      expect(rmCalls).toHaveLength(1);
      expect(rmCalls[0].args[2]).toBe(containerName);

      fs.rmSync(tempBasePath, { recursive: true, force: true });
    });

    it('force-removes the container by name even when execution succeeds', async () => {
      const { syncCalls, syncRunner, tempBasePath } = buildFakeRuntime();
      const asyncRunner = jest.fn().mockResolvedValue({
        stdout: 'ok\n',
        stderr: '',
        exitCode: 0,
      });
      const runtime = new DockerSandboxRuntime({ syncRunner, asyncRunner, tempBasePath });

      const result = await runtime.execute({
        language: 'javascript',
        code: 'console.log(1)',
        timeoutMs: 1000,
      });
      expect(result.exitCode).toBe(0);

      const runArgs = asyncRunner.mock.calls[0][1] as string[];
      const nameIndex = runArgs.indexOf('--name');
      const containerName = runArgs[nameIndex + 1];
      expect(containerName).toMatch(/^zavorth-sandbox-[0-9a-f]{24}$/);

      const rmCalls = syncCalls.filter(
        (call) => call.args[0] === 'rm' && call.args[1] === '-f',
      );
      expect(rmCalls).toHaveLength(1);
      expect(rmCalls[0].args[2]).toBe(containerName);

      fs.rmSync(tempBasePath, { recursive: true, force: true });
    });

    it('generates a fresh deterministic name per execution', async () => {
      const { syncRunner, tempBasePath } = buildFakeRuntime();
      const asyncRunner = jest.fn().mockResolvedValue({
        stdout: 'ok\n',
        stderr: '',
        exitCode: 0,
      });
      const runtime = new DockerSandboxRuntime({ syncRunner, asyncRunner, tempBasePath });

      const first = await runtime.execute({ language: 'javascript', code: '1', timeoutMs: 1000 });
      const second = await runtime.execute({ language: 'javascript', code: '2', timeoutMs: 1000 });
      expect(first.exitCode).toBe(0);
      expect(second.exitCode).toBe(0);

      const firstName = asyncRunner.mock.calls[0][1][asyncRunner.mock.calls[0][1].indexOf('--name') + 1];
      const secondName = asyncRunner.mock.calls[1][1][asyncRunner.mock.calls[1][1].indexOf('--name') + 1];
      expect(firstName).toMatch(/^zavorth-sandbox-[0-9a-f]{24}$/);
      expect(secondName).toMatch(/^zavorth-sandbox-[0-9a-f]{24}$/);
      expect(firstName).not.toBe(secondName);

      fs.rmSync(tempBasePath, { recursive: true, force: true });
    });
  });
});
