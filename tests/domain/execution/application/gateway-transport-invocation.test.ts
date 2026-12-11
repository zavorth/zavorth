import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ZavorthExternalAgentGatewayService } from '../../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';
import type { AcpLiveSessionService } from '../../../../src/domain/sessions/application/AcpLiveSessionService.js';

describe('ZavorthExternalAgentGatewayService transport chain invocation (T3)', () => {
  let tmpDir: string;
  let registryFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-gateway-invoke-'));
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
      // The production composition root injects a durable queue adapter for
      // the async CLI path; this suite exercises the synchronous transport.
      spawnSync: spawnSync as NonNullable<
        ConstructorParameters<typeof ZavorthExternalAgentGatewayService>[0]['spawnSync']
      >,
      ...overrides,
    });
  }

  function registerChain(
    service: ZavorthExternalAgentGatewayService,
    transports: Array<{ kind: 'acp' | 'cli' | 'http' | 'mcp'; command?: string | null; endpoint?: string | null }>,
    profileArgs: string[] = [],
  ): void {
    service.registerProfile({
      id: 'chained',
      label: 'Chained Agent',
      adapter: transports[0].kind,
      command: transports[0].command ?? null,
      endpoint: transports[0].endpoint ?? null,
      args: profileArgs,
      transports: transports.map((t) => ({
        kind: t.kind,
        command: t.command ?? null,
        args: t.kind === 'cli' ? [] : [],
        endpoint: t.endpoint ?? null,
        promptMode: 'arg' as const,
        lastProbe: { ok: true, status: 'ok' as const, at: '2026-08-31T00:00:00.000Z', latencyMs: 1, error: null },
      })),
      approvalGranted: true,
      enableLive: true,
    });
  }

  it('invokes through the chain entry and completes without degradation', async () => {
    const service = makeService();
    registerChain(service, [{ kind: 'cli', command: process.execPath }], ['-e', 'process.exit(0)']);
    const receipt = await service.invoke({
      profileId: 'chained',
      prompt: 'anything',
      approvalGranted: true,
      timeoutMs: 30_000,
    });
    expect(receipt.execution.transportUsed).toBe('cli');
    expect(receipt.execution.transportFailed).toBe(false);
    expect(receipt.degradation).toBeNull();
    expect(receipt.status).toBe('completed');
  }, 60_000);

  it('falls back to cli when the richer transport fails, with degradation receipt and visible notice', async () => {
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
    ], ['-e', 'process.exit(0)']);
    const receipt = await service.invoke({
      profileId: 'chained',
      prompt: 'anything',
      approvalGranted: true,
      timeoutMs: 30_000,
    });
    expect(receipt.execution.transportUsed).toBe('cli');
    expect(receipt.execution.transportFailed).toBe(false);
    expect(receipt.degradation).toMatchObject({ from: 'acp', to: 'cli' });
    expect(receipt.degradation?.reason).toContain('ACP');
    expect(receipt.output.text).toContain('[transport degraded: acp -> cli');
    expect(receipt.status).toBe('completed');
  }, 60_000);

  it('reports transport failure and exhaustion when every http endpoint in the chain is unreachable', async () => {
    const service = makeService();
    registerChain(service, [
      { kind: 'http', endpoint: 'http://127.0.0.1:1/agent' },
      { kind: 'http', endpoint: 'http://127.0.0.1:2/agent' },
    ]);
    const receipt = await service.invoke({
      profileId: 'chained',
      prompt: 'anything',
      approvalGranted: true,
      timeoutMs: 3_000,
    });
    expect(receipt.status).toBe('failed');
    expect(receipt.execution.transportFailed).toBe(true);
    expect(receipt.execution.transportUsed).toBe('http');
    expect(receipt.degradation).toMatchObject({ from: 'http', to: null });
  }, 60_000);

  it('blocks when the chain has no usable transport (fail closed)', async () => {
    const service = makeService();
    service.registerProfile({
      id: 'empty-chain',
      label: 'Empty Chain',
      adapter: 'http',
      endpoint: 'http://127.0.0.1:9099',
      transports: [
        { kind: 'acp', command: null, args: [], endpoint: null, promptMode: 'stdin', lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 1, error: null } },
      ],
      approvalGranted: true,
      enableLive: true,
    });
    const receipt = await service.invoke({
      profileId: 'empty-chain',
      prompt: 'anything',
      approvalGranted: true,
    });
    expect(receipt.status).toBe('blocked');
    expect(receipt.output.text).toContain('No usable transport in the chain');
  });
});
