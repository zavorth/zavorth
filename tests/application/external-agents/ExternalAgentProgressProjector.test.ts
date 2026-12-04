import { ExternalAgentProgressProjector } from '../../../src/application/external-agents/ExternalAgentProgressProjector.js';
import type { ExternalAgentInvocationState } from '../../../src/domain/ecosystem/domain/external-agents/ExternalAgentInvocationState.js';
import { SURFACE_RESPONSE_CONTRACT_VERSION } from '../../../src/contracts/surface/SurfaceResponseContract.js';
import { ZavorthExternalAgentGatewayService } from '../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';
import { CliAsyncInvocationService } from '../../../src/application/external-agents/CliAsyncInvocationService.js';
import { ZavorthProcessKillswitch } from '../../../src/domain/execution/infrastructure/killswitch/ZavorthProcessKillswitch.js';
import { ExternalAgentInvocationQueueAdapter } from '../../../src/shared/infrastructure/external-agents/ExternalAgentInvocationQueueAdapter.js';
import { MemoryAgentWorkflowQueueStore } from '../../../src/domain/execution/infrastructure/agent/AgentWorkflowQueueStore.js';
import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';

class MockChildProcess extends EventEmitter {
  public pid = 88888;
  public stdout = new EventEmitter();
  public stderr = new EventEmitter();
  public stdin = { write: jest.fn(), end: jest.fn() };
  public simulateStdout(chunk: string) {
    this.stdout.emit('data', Buffer.from(chunk));
  }
  public simulateClose(code: number | null = 0) {
    this.emit('close', code);
  }
}

describe('ExternalAgentProgressProjector (PLANO-5 U2)', () => {
  const projector = new ExternalAgentProgressProjector({
    now: () => '2026-06-01T12:00:00.000Z',
  });

  function makeState(overrides: Partial<ExternalAgentInvocationState> = {}): ExternalAgentInvocationState {
    return {
      invocationId: 'inv-test-1',
      profileId: 'agent-codex',
      status: 'running',
      startedAt: '2026-06-01T11:58:00.000Z',
      lastProgressAt: '2026-06-01T11:59:30.000Z',
      lastSignal: 'structured',
      heartbeatMisses: 0,
      stdoutTail: 'Processing chunk step 3...',
      stderrTail: '',
      exitCode: null,
      terminationReason: null,
      recentSignals: [
        {
          timestamp: '2026-06-01T11:59:30.000Z',
          signal: 'structured',
          details: 'Emitted 42 stdout bytes.',
        },
      ],
      ...overrides,
    };
  }

  it('projects running state to SurfaceResponse with progress block, cancel action, and allowed receipt', () => {
    const state = makeState({ status: 'running', lastSignal: 'file-diff' });
    const surface = projector.projectToSurfaceResponse(state, { channel: 'telegram' });

    expect(surface.version).toBe(SURFACE_RESPONSE_CONTRACT_VERSION);
    expect(surface.intent).toBe('status');
    expect(surface.tone).toBe('info');
    expect(surface.title).toContain('agent-codex');
    expect(surface.summary).toContain('last pulse: file-diff signal');

    // Progress block
    const progressBlock = surface.blocks.find((b) => b.kind === 'progress');
    expect(progressBlock).toBeDefined();
    if (progressBlock && progressBlock.kind === 'progress') {
      expect(progressBlock.progress.status).toBe('running');
      expect(progressBlock.progress.detail).toContain('workspace file modifications detected');
    }

    // Cancel action
    const cancelAction = surface.actions?.find((a) => a.id.startsWith('cancel-'));
    expect(cancelAction).toBeDefined();
    expect(cancelAction?.style).toBe('danger');
    expect(cancelAction?.command).toBe('zavorth external cancel inv-test-1');

    // Receipts
    expect(surface.receipts).toHaveLength(1);
    expect(surface.receipts?.[0].status).toBe('allowed');
  });

  it('projects completed state with done progress, inspect action, and success tone', () => {
    const state = makeState({
      status: 'completed',
      exitCode: 0,
      stdoutTail: 'Done in 4.2s.',
    });
    const surface = projector.projectToSurfaceResponse(state);

    expect(surface.intent).toBe('receipt');
    expect(surface.tone).toBe('success');
    expect(surface.summary).toContain('completed successfully with exit code 0');

    const progressBlock = surface.blocks.find((b) => b.kind === 'progress');
    if (progressBlock && progressBlock.kind === 'progress') {
      expect(progressBlock.progress.status).toBe('done');
    }

    const inspectAction = surface.actions?.find((a) => a.id.startsWith('inspect-'));
    expect(inspectAction).toBeDefined();
    expect(inspectAction?.style).toBe('primary');

    expect(surface.receipts?.[0].status).toBe('done');
  });

  it('projects timeout-heartbeat with warning tone, failed receipt, and retry action', () => {
    const state = makeState({
      status: 'timeout-heartbeat',
      terminationReason: 'Idle threshold exceeded for 30s.',
      exitCode: null,
    });
    const surface = projector.projectToSurfaceResponse(state);

    expect(surface.tone).toBe('warning');
    expect(surface.summary).toContain('Terminated on heartbeat timeout');

    const progressBlock = surface.blocks.find((b) => b.kind === 'progress');
    if (progressBlock && progressBlock.kind === 'progress') {
      expect(progressBlock.progress.status).toBe('failed');
      expect(progressBlock.progress.detail).toContain('Idle threshold exceeded for 30s.');
    }

    const retryAction = surface.actions?.find((a) => a.id.startsWith('retry-'));
    expect(retryAction).toBeDefined();
    expect(surface.receipts?.[0].status).toBe('failed');
  });

  it('projects state transitions to typed ExternalAgentSessionEvent', () => {
    const runningState = makeState({ status: 'running', lastSignal: 'cpu' });
    const pulseEvent = projector.projectToSessionEvent(runningState);

    expect(pulseEvent.type).toBe('invocation:pulse');
    expect(pulseEvent.invocationId).toBe('inv-test-1');
    expect(pulseEvent.profileId).toBe('agent-codex');
    expect(pulseEvent.summary).toContain('last pulse: cpu signal');

    const completedState = makeState({ status: 'completed', exitCode: 0 });
    const completedEvent = projector.projectToSessionEvent(completedState);
    expect(completedEvent.type).toBe('invocation:completed');
    expect(completedEvent.summary).toContain('completed successfully');
  });

  it('enriches ZavorthExternalAgentGatewayReceipt with liveness timeline', () => {
    const state = makeState();
    const mockReceipt = {
      generatedAt: '2026-06-01T12:00:00.000Z',
      contractVersion: 'zavorth-external-agent-gateway/1' as const,
      surface: 'external-agent-gateway' as const,
      kind: 'agent-invocation' as const,
      status: 'completed' as const,
      profile: null,
      request: {
        requestedBy: 'operator',
        promptHash: null,
        promptPreview: 'test',
        approvalProvided: true,
        dryRun: false,
      },
      execution: {
        adapterInvoked: true,
        adapter: 'cli' as const,
        transportUsed: 'cli' as const,
        transportFailed: false,
        sessionInvalidated: false,
        command: 'codex',
        args: [],
        cwd: null,
        endpoint: null,
        exitCode: 0,
        durationMs: 1000,
        timedOut: false,
        isolationKind: null,
        isolationStrongBoundary: false,
        sandboxCommand: null,
        liveExecutionPerformed: true,
        liveNetworkPerformed: false,
      },
      degradation: null,
      unified: null,
      output: { text: 'ok', stdout: 'ok', stderr: null },
      nextAction: { label: 'inspect', command: null },
      safety: {
        approvalRequired: true,
        approvalBypassAllowed: false,
        noShellInterpolation: true,
        rawSecretsSerialized: false,
        profileOnlyNoDefaultBinding: true,
        filesystemSandboxClaimed: false,
        localCliIsNotOsSandbox: false,
        strongIsolationRequiredForUntrustedCli: true,
      },
    };

    const enriched = projector.projectToReceiptUpdate(mockReceipt, state);
    const liveness = (enriched.execution as Record<string, unknown>).liveness as {
      lastSignal: string;
      timeline: unknown[];
    };
    expect(liveness).toBeDefined();
    expect(liveness.lastSignal).toBe('structured');
    expect(liveness.timeline).toHaveLength(1);
  });
});

describe('Gateway Async Rollout and Surface Integration (PLANO-5 U2)', () => {
  it('defaults ZAVORTH_EXTERNAL_AGENT_ASYNC to enabled when unset', async () => {
    const originalFlag = process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC;
    delete process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC;

    try {
      let spawnedChild: MockChildProcess | null = null;
      const spawnMock = jest.fn(() => {
        spawnedChild = new MockChildProcess();
        return spawnedChild as unknown as ChildProcess;
      });

      const killswitch = ZavorthProcessKillswitch.getInstance();
      const cliAsyncService = new CliAsyncInvocationService({
        spawnImpl: spawnMock as unknown as typeof import('node:child_process').spawn,
        killswitch,
        queueAdapter: new ExternalAgentInvocationQueueAdapter(new MemoryAgentWorkflowQueueStore()),
      });

      const gateway = new ZavorthExternalAgentGatewayService({
        cliAsyncService,
      });

      gateway.registerProfile({
        id: 'u2-agent',
        adapter: 'cli',
        command: 'node',
        args: ['-e', 'console.log("u2")'],
        enableLive: true,
        approvalGranted: true,
      });

      const invokePromise = gateway.invoke({
        profileId: 'u2-agent',
        prompt: 'test u2',
        approvalGranted: true,
      });

      // Child is spawned asynchronously by default
      expect(spawnMock).toHaveBeenCalled();
      spawnedChild!.simulateStdout('u2 success output');
      spawnedChild!.simulateClose(0);

      const receipt = await invokePromise;
      expect(receipt.status).toBe('completed');
      expect(receipt.output.stdout).toContain('u2 success output');

      // Check that receipt was enriched with liveness metadata
      const liveness = (receipt.execution as Record<string, unknown>).liveness as {
        signalsCount: number;
      };
      expect(liveness).toBeDefined();
    } finally {
      if (originalFlag === undefined) {
        delete process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC;
      } else {
        process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC = originalFlag;
      }
    }
  });

  it('reverts to synchronous execution when ZAVORTH_EXTERNAL_AGENT_ASYNC=0', async () => {
    const originalFlag = process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC;
    process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC = '0';

    try {
      const spawnSyncMock = jest.fn(() => ({
        status: 0,
        stdout: Buffer.from('sync fallback executed'),
        stderr: Buffer.from(''),
        signal: null,
        error: undefined,
        pid: 77777,
        output: [],
      }));

      const gateway = new ZavorthExternalAgentGatewayService({
        spawnSync: spawnSyncMock as unknown as typeof import('node:child_process').spawnSync,
      });

      gateway.registerProfile({
        id: 'sync-agent',
        adapter: 'cli',
        command: 'node',
        args: ['-e', 'console.log("sync")'],
        enableLive: true,
        approvalGranted: true,
      });

      const receipt = await gateway.invoke({
        profileId: 'sync-agent',
        prompt: 'test sync',
        approvalGranted: true,
      });

      expect(spawnSyncMock).toHaveBeenCalled();
      expect(receipt.status).toBe('completed');
      expect(receipt.output.stdout).toContain('sync fallback executed');
    } finally {
      if (originalFlag === undefined) {
        delete process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC;
      } else {
        process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC = originalFlag;
      }
    }
  });
});
