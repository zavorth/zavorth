import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SpawnSyncReturns } from 'node:child_process';
import { ZavorthExternalAgentGatewayService } from '../../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';
import { ExternalAgentSessionStore } from '../../../../src/shared/infrastructure/external-agents/ExternalAgentSessionStore.js';

describe('ZavorthExternalAgentGatewayService session resume (T6)', () => {
  let tmpDir: string;
  let registryFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-resume-'));
    registryFile = path.join(tmpDir, 'external-agent-profiles.json');
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function hasPersistedBinding(profileId: string): boolean {
    const store = new ExternalAgentSessionStore({ projectRoot: tmpDir });
    try {
      return store.load(profileId) !== null;
    } finally {
      store.close();
    }
  }

  function makeService(spawnSyncImpl?: (command: string, args: readonly string[]) => SpawnSyncReturns<string>) {
    return new ZavorthExternalAgentGatewayService({
      projectRoot: tmpDir,
      registryFile,
      now: () => new Date('2026-08-31T00:00:00.000Z'),
      ...(spawnSyncImpl ? { spawnSync: spawnSyncImpl as unknown as typeof import('node:child_process').spawnSync } : {}),
    });
  }

  function fullCommandLine(command: string, args: readonly string[]): string {
    return [command, ...args].join(' ');
  }

  function successResult(): SpawnSyncReturns<string> {
    return { status: 0, stdout: 'cli answer', stderr: '', pid: 1, signal: null, output: [], spawnargs: [] } as SpawnSyncReturns<string>;
  }

  function registerFlagAgent(service: ZavorthExternalAgentGatewayService): void {
    service.registerProfile({
      id: 'resumable',
      label: 'Resumable Agent',
      adapter: 'cli',
      command: process.execPath,
      args: ['agent.js'],
      sessionResume: { mode: 'flag', flagTemplate: '--session {sessionId}' },
      approvalGranted: true,
      enableLive: true,
    });
  }

  it('injects the persisted session id into the cli args on resume', async () => {
    const capturedLines: string[] = [];
    const service = makeService((command, args) => {
      capturedLines.push(fullCommandLine(command, args));
      return successResult();
    });
    registerFlagAgent(service);

    await service.invoke({ profileId: 'resumable', prompt: 'first task', approvalGranted: true, timeoutMs: 10_000 });
    // First invocation has no binding: no --session injected.
    expect(capturedLines[0]).not.toContain('--session ');
    // A binding was persisted after success.
    expect(hasPersistedBinding('resumable')).toBe(true);

    await service.invoke({ profileId: 'resumable', prompt: 'second task', approvalGranted: true, timeoutMs: 10_000 });
    const sessionMatch = capturedLines[1].match(/--session (cli-[A-Za-z0-9]+)/u);
    expect(sessionMatch).not.toBeNull();
  }, 30_000);

  it('clears the binding when the transport fails so the next run starts fresh', async () => {
    let call = 0;
    const service = makeService((_command, _args) => {
      call += 1;
      if (call === 1) return successResult();
      return {
        status: 1, stdout: '', stderr: 'transport died', pid: 1, signal: 'SIGTERM', output: [], spawnargs: [],
      } as SpawnSyncReturns<string>;
    });
    registerFlagAgent(service);

    await service.invoke({ profileId: 'resumable', prompt: 'ok task', approvalGranted: true, timeoutMs: 10_000 });
    expect(hasPersistedBinding('resumable')).toBe(true);

    // Transport-level failure (SIGTERM) clears the binding.
    await service.invoke({ profileId: 'resumable', prompt: 'breaking task', approvalGranted: true, timeoutMs: 10_000 });
    expect(hasPersistedBinding('resumable')).toBe(false);
  }, 30_000);

  it('never injects --session when resume mode is none', async () => {
    const capturedLines: string[] = [];
    const service = makeService((command, args) => {
      capturedLines.push(fullCommandLine(command, args));
      return successResult();
    });
    service.registerProfile({
      id: 'plain',
      label: 'Plain Agent',
      adapter: 'cli',
      command: process.execPath,
      args: ['agent.js'],
      approvalGranted: true,
      enableLive: true,
    });
    await service.invoke({ profileId: 'plain', prompt: 'one', approvalGranted: true, timeoutMs: 10_000 });
    await service.invoke({ profileId: 'plain', prompt: 'two', approvalGranted: true, timeoutMs: 10_000 });
    for (const line of capturedLines) {
      expect(line).not.toContain('--session ');
    }
  }, 30_000);

  it('records the sessionResume audit in the receipt', async () => {
    const service = makeService(() => successResult());
    registerFlagAgent(service);
    const first = await service.invoke({ profileId: 'resumable', prompt: 'one', approvalGranted: true, timeoutMs: 10_000 });
    expect(first.sessionResume?.attempted).toBe(true);
    expect(first.sessionResume?.applied).toBe(false);
    expect(first.sessionResume?.reason).toContain('no previous session binding');

    const second = await service.invoke({ profileId: 'resumable', prompt: 'two', approvalGranted: true, timeoutMs: 10_000 });
    expect(second.sessionResume?.applied).toBe(true);
    expect(second.sessionResume?.sessionIdUsed).toMatch(/^cli-/);
  }, 30_000);
});
