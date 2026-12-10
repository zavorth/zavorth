import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { isCommandResolvable, ZavorthExternalAgentGatewayService } from '../../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';
import type { AcpLiveSessionService } from '../../../../src/domain/sessions/application/AcpLiveSessionService.js';

describe('isCommandResolvable', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cmd-resolvable-'));
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function writeTool(name: string): string {
    const toolPath = path.join(tmpDir, name);
    fs.writeFileSync(toolPath, 'x');
    return toolPath;
  }

  it('accepts a command that names an existing file', () => {
    const toolPath = writeTool('agent.cmd');
    expect(isCommandResolvable(toolPath, {}, 'win32', fs.existsSync)).toBe(true);
  });

  it('rejects a command that names a missing file', () => {
    const missing = path.join(tmpDir, 'missing.cmd');
    expect(isCommandResolvable(missing, {}, 'win32', fs.existsSync)).toBe(false);
  });

  it('resolves a bare command name through PATH with PATHEXT on Windows', () => {
    // PATHEXT candidates are uppercase. Windows filesystems are
    // case-insensitive, so the fixture must carry the canonical extension for
    // the lookup to be meaningful on case-sensitive CI hosts.
    writeTool('agent.CMD');
    const env = { PATH: tmpDir, PATHEXT: '.COM;.EXE;.BAT;.CMD' };
    expect(isCommandResolvable('agent', env, 'win32', fs.existsSync)).toBe(true);
    expect(isCommandResolvable('absent', env, 'win32', fs.existsSync)).toBe(false);
  });

  it('resolves a bare command name through PATH on posix', () => {
    writeTool('agent');
    const env = { PATH: tmpDir };
    expect(isCommandResolvable('agent', env, 'linux', fs.existsSync)).toBe(true);
    expect(isCommandResolvable('absent', env, 'linux', fs.existsSync)).toBe(false);
  });

  it('rejects a bare command when PATH is empty', () => {
    expect(isCommandResolvable('agent', {}, 'win32', fs.existsSync)).toBe(false);
  });
});

describe('ZavorthExternalAgentGatewayService cli chain degradation for missing executables', () => {
  let tmpDir: string;
  let registryFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-gateway-missing-bin-'));
    registryFile = path.join(tmpDir, 'external-agent-profiles.json');
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function makeService(overrides: Partial<ConstructorParameters<typeof ZavorthExternalAgentGatewayService>[0]> = {}) {
    return new ZavorthExternalAgentGatewayService({
      projectRoot: tmpDir,
      registryFile,
      now: () => new Date('2026-08-31T00:00:00.000Z'),
      // Exercise the synchronous CLI transport; the async transport requires
      // the durable queue adapter injected by the production composition root.
      spawnSync: spawnSync as NonNullable<
        ConstructorParameters<typeof ZavorthExternalAgentGatewayService>[0]['spawnSync']
      >,
      ...overrides,
    });
  }

  function registerChain(
    service: ZavorthExternalAgentGatewayService,
    transports: Array<{ kind: 'acp' | 'cli'; command: string | null; endpoint?: string | null }>,
  ): void {
    service.registerProfile({
      id: 'chained',
      label: 'Chained Agent',
      adapter: transports[0].kind,
      command: transports[0].command,
      endpoint: transports[0].endpoint ?? null,
      args: [],
      transports: transports.map((t) => ({
        kind: t.kind,
        command: t.command,
        args: [],
        endpoint: t.endpoint ?? null,
        promptMode: 'arg' as const,
        lastProbe: { ok: true, status: 'ok' as const, at: '2026-08-31T00:00:00.000Z', latencyMs: 1, error: null },
      })),
      approvalGranted: true,
      enableLive: true,
    });
  }

  it('marks a missing executable as a failed transport, not an agent failure', async () => {
    const service = makeService();
    registerChain(service, [{ kind: 'cli', command: path.join(tmpDir, 'missing-agent.cmd') }]);
    const receipt = await service.invoke({
      profileId: 'chained',
      prompt: 'anything',
      approvalGranted: true,
      timeoutMs: 30_000,
    });
    expect(receipt.status).toBe('failed');
    expect(receipt.execution.transportFailed).toBe(true);
    expect(receipt.degradation).toMatchObject({ from: 'cli', to: null });
    expect(receipt.degradation?.reason).toContain('Executable not found');
    expect(receipt.output.text).toContain('[transport chain exhausted: cli -> none');
  }, 60_000);

  it('keeps degrading to a resolvable cli entry after an acp failure', async () => {
    const fakeAcp = {
      run: async () => ({
        status: 'failed',
        session: { liveExecutionPerformed: true },
        output: { text: 'ACP spawn failed: process unavailable' },
      }),
      renderText: (receipt: { output: { text: string } }) => receipt.output.text,
    } as unknown as AcpLiveSessionService;
    const service = makeService({ acpSessionService: fakeAcp });
    registerChain(service, [
      { kind: 'acp', command: 'acp-binary-that-will-be-mocked' },
      { kind: 'cli', command: process.execPath },
    ]);
    const receipt = await service.invoke({
      profileId: 'chained',
      prompt: 'anything',
      approvalGranted: true,
      timeoutMs: 30_000,
    });
    expect(receipt.execution.transportUsed).toBe('cli');
    expect(receipt.execution.transportFailed).toBe(false);
    expect(receipt.status).toBe('failed');
  }, 60_000);
});
