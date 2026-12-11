import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ZavorthExternalAgentGatewayService } from '../../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';
import type { AcpLiveSessionService } from '../../../../src/domain/sessions/application/AcpLiveSessionService.js';

describe('ZavorthExternalAgentGatewayService unified receipt fields (T4)', () => {
  let tmpDir: string;
  let registryFile: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-gateway-unified-'));
    registryFile = path.join(tmpDir, 'external-agent-profiles.json');
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function makeService(acpSessionService?: AcpLiveSessionService) {
    return new ZavorthExternalAgentGatewayService({
      projectRoot: tmpDir,
      registryFile,
      now: () => new Date('2026-08-31T00:00:00.000Z'),
      // The CLI transport is exercised synchronously here; the async path is
      // covered separately with the durable queue adapter.
      spawnSync: spawnSync as NonNullable<
        ConstructorParameters<typeof ZavorthExternalAgentGatewayService>[0]['spawnSync']
      >,
      ...(acpSessionService ? { acpSessionService } : {}),
    });
  }

  it('acp invocation exposes sessionId and tool observations in the unified block', async () => {
    const fakeAcp = {
      run: async () => ({
        status: 'completed',
        session: { id: 'acp-unified-0001', serverId: 'srv', transport: 'local-jsonrpc', liveExecutionPerformed: true },
        events: [{ kind: 'tool-request', at: '2026-08-31T00:00:01.000Z', summary: 'agent asked for bash' }],
        toolDecisions: [
          { requestId: 'r1', toolName: 'bash', decision: 'allow', reason: 'within scope', approvalRequired: false },
        ],
        output: { text: 'acp answer text', eventCount: 2 },
      }),
      renderText: (receipt: { output: { text: string } }) => receipt.output.text,
    } as unknown as AcpLiveSessionService;

    const service = makeService(fakeAcp);
    service.registerProfile({
      id: 'acp-agent',
      label: 'ACP Agent',
      adapter: 'acp',
      command: 'acp-binary',
      approvalGranted: true,
      enableLive: true,
    });
    const receipt = await service.invoke({ profileId: 'acp-agent', prompt: 'task', approvalGranted: true });
    expect(receipt.unified).not.toBeNull();
    expect(receipt.unified?.sessionId).toBe('acp-unified-0001');
    expect(receipt.unified?.toolObservations.length).toBeGreaterThanOrEqual(1);
    expect(receipt.unified?.toolObservations[0]).toMatchObject({ toolName: 'bash', decision: 'allow' });
    expect(receipt.unified?.eventCount).toBe(2);
  }, 30_000);

  it('cli invocation exposes the same unified shape with null session and no observations', async () => {
    const service = makeService();
    service.registerProfile({
      id: 'cli-agent',
      label: 'CLI Agent',
      adapter: 'cli',
      command: process.execPath,
      args: ['-e', 'process.exit(0)'],
      approvalGranted: true,
      enableLive: true,
    });
    const receipt = await service.invoke({ profileId: 'cli-agent', prompt: 'task', approvalGranted: true, timeoutMs: 30_000 });
    expect(receipt.unified).not.toBeNull();
    expect(receipt.unified?.sessionId).toBeNull();
    expect(receipt.unified?.toolObservations).toEqual([]);
    expect(receipt.unified?.eventCount).toBe(0);
    expect(receipt.unified).not.toHaveProperty('outputText');
  }, 60_000);

  it('unified fields survive the degradation path and carry the cli fallback shape', async () => {
    const fakeAcp = {
      run: async () => ({
        status: 'failed',
        session: { id: 'acp-dead-0002', serverId: 'srv', transport: 'local-jsonrpc', liveExecutionPerformed: true },
        events: [],
        toolDecisions: [],
        output: { text: 'ACP spawn failed: mocked outage', eventCount: 0 },
      }),
      renderText: (receipt: { output: { text: string } }) => receipt.output.text,
    } as unknown as AcpLiveSessionService;
    const service = makeService(fakeAcp);
    service.registerProfile({
      id: 'chained',
      label: 'Chained',
      adapter: 'acp',
      command: 'acp-binary-mock',
      transports: [
        { kind: 'acp', command: 'acp-binary-mock', args: [], endpoint: null, promptMode: 'stdin', lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 1, error: null } },
        { kind: 'cli', command: process.execPath, args: [], endpoint: null, promptMode: 'arg', lastProbe: { ok: true, status: 'ok', at: '', latencyMs: 1, error: null } },
      ],
      approvalGranted: true,
      enableLive: true,
    });
    const receipt = await service.invoke({
      profileId: 'chained',
      prompt: 'task',
      approvalGranted: true,
      timeoutMs: 30_000,
    });
    expect(receipt.execution.transportUsed).toBe('cli');
    expect(receipt.degradation).toMatchObject({ from: 'acp', to: 'cli' });
    expect(receipt.unified?.sessionId).toBeNull();
    expect(receipt.unified?.toolObservations).toEqual([]);
  }, 60_000);

  it('redacts tool observation summaries when re-reading a persisted receipt', async () => {
    const receiptPayload = {
      generatedAt: '2026-08-31T00:00:00.000Z',
      contractVersion: 'zavorth-external-agent-gateway/1',
      surface: 'external-agent-gateway',
      kind: 'agent-invocation',
      status: 'completed',
      profile: null,
      request: { requestedBy: 'operator', promptHash: null, promptPreview: null, approvalProvided: true, dryRun: false },
      execution: {
        adapterInvoked: true, adapter: 'acp', transportUsed: 'acp', transportFailed: false,
        command: null, args: [], cwd: null, endpoint: null, exitCode: null, durationMs: 1, timedOut: false,
        isolationKind: 'local-supervised', isolationStrongBoundary: false, sandboxCommand: null,
        liveExecutionPerformed: true, liveNetworkPerformed: false,
      },
      degradation: null,
      unified: {
        sessionId: 'acp-xyz',
        toolObservations: [{ toolName: 'bash', decision: 'observed', summary: 'ran with token sk-secret-token-value', at: '' }],
        eventCount: 1,
      },
      output: { text: 'ok', stdout: null, stderr: null },
      nextAction: { label: 'done', command: null },
      safety: { approvalRequired: true, approvalBypassAllowed: false, noShellInterpolation: true },
    };

    const service = makeService();
    const receiptFile = path.join(tmpDir, 'data', 'runtime', 'external-agent-last-receipt.json');
    fs.mkdirSync(path.dirname(receiptFile), { recursive: true });
    fs.writeFileSync(receiptFile, `${JSON.stringify(receiptPayload, null, 2)}\n`, 'utf8');

    const reloaded = service.readLatestReceipt();
    expect(reloaded).not.toBeNull();
    expect(reloaded?.unified?.sessionId).toBe('acp-xyz');
    const summary = reloaded?.unified?.toolObservations[0]?.summary ?? '';
    expect(summary).not.toContain('sk-secret-token-value');
  });
});
