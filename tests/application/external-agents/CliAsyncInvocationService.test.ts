import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { type ChildProcess } from 'node:child_process';
import { CliAsyncInvocationService } from '../../../src/application/external-agents/CliAsyncInvocationService.js';
import { ExternalAgentInvocationQueueAdapter } from '../../../src/shared/infrastructure/external-agents/ExternalAgentInvocationQueueAdapter.js';
import { MemoryAgentWorkflowQueueStore } from '../../../src/domain/execution/infrastructure/agent/AgentWorkflowQueueStore.js';
import { SqliteAgentWorkflowQueueStore } from '../../../src/domain/execution/infrastructure/agent/SqliteAgentWorkflowQueueStore.js';
import {
  getSharedExternalAgentGateway,
  resetSharedExternalAgentGatewayForTests,
} from '../../../src/domain/execution/application/ExternalAgentGatewayCompositionRoot.js';
import { ZavorthProcessKillswitch } from '../../../src/domain/execution/infrastructure/killswitch/ZavorthProcessKillswitch.js';
import { ZavorthExternalAgentGatewayService } from '../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';
import type { ExternalAgentInvocationState } from '../../../src/domain/ecosystem/domain/external-agents/ExternalAgentInvocationState.js';

class MockChildProcess extends EventEmitter {
  public pid = 99999;
  public stdout = new EventEmitter();
  public stderr = new EventEmitter();
  public stdin = {
    write: jest.fn(),
    end: jest.fn(),
  };

  public simulateStdout(chunk: string) {
    this.stdout.emit('data', Buffer.from(chunk));
  }

  public simulateStderr(chunk: string) {
    this.stderr.emit('data', Buffer.from(chunk));
  }

  public simulateClose(code: number | null = 0) {
    this.emit('close', code);
  }

  public simulateError(err: Error) {
    this.emit('error', err);
  }
}

describe('CliAsyncInvocationService (PLANO-5 L3)', () => {
  let tempDir: string;
  let killswitch: ZavorthProcessKillswitch;
  let queueAdapter: ExternalAgentInvocationQueueAdapter;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cli-async-test-'));
    killswitch = ZavorthProcessKillswitch.getInstance();
    queueAdapter = new ExternalAgentInvocationQueueAdapter(new MemoryAgentWorkflowQueueStore());
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it('completes successfully and redacts sensitive secrets in output', async () => {
    let spawnedChild: MockChildProcess | null = null;
    const spawnMock = jest.fn((_cmd, _args, _opts) => {
      spawnedChild = new MockChildProcess();
      return spawnedChild as unknown as ChildProcess;
    });

    const service = new CliAsyncInvocationService({
      spawnImpl: spawnMock as unknown as typeof import('node:child_process').spawn,
      killswitch,
      queueAdapter,
    });

    const invokePromise = service.invokeAsync({
      invocationId: 'inv-1',
      profileId: 'agent-codex',
      command: 'codex',
      args: ['run'],
      inputText: 'hello prompt',
      idleWindowSec: 10,
      pollIntervalMs: 25,
      workspaceRoot: tempDir,
    });

    expect(spawnMock).toHaveBeenCalled();
    expect(spawnedChild).toBeDefined();

    // Verify stdin write
    expect(spawnedChild!.stdin.write).toHaveBeenCalledWith('hello prompt');
    expect(spawnedChild!.stdin.end).toHaveBeenCalled();

    // Emit secret output
    spawnedChild!.simulateStdout('Token output: xoxb-123456789012 and ghp_123456789012.\nOPENAI_API_KEY=sk-supersecret123');
    spawnedChild!.simulateStderr('Warning: SLACK_TOKEN=xoxp-123456789012');

    // Close with exit code 0
    spawnedChild!.simulateClose(0);

    const result = await invokePromise;
    expect(result.status).toBe('completed');
    expect(result.exitCode).toBe(0);
    expect(result.stdout).not.toContain('xoxb-123456789012');
    expect(result.stdout).toContain('xox-[redacted]');
    expect(result.stdout).not.toContain('ghp_123456789012');
    expect(result.stdout).toContain('gh_[redacted]');
    expect(result.stdout).toContain('OPENAI_API_KEY=[redacted]');
    expect(result.stderr).toContain('SLACK_TOKEN=[redacted]');
  });

  it('handles non-zero exit codes as failed invocations', async () => {
    let spawnedChild: MockChildProcess | null = null;
    const spawnMock = jest.fn(() => {
      spawnedChild = new MockChildProcess();
      return spawnedChild as unknown as ChildProcess;
    });

    const service = new CliAsyncInvocationService({
      spawnImpl: spawnMock as unknown as typeof import('node:child_process').spawn,
      killswitch,
      queueAdapter,
    });

    const invokePromise = service.invokeAsync({
      invocationId: 'inv-err',
      profileId: 'agent-err',
      command: 'failing-cmd',
      args: [],
      pollIntervalMs: 25,
    });

    spawnedChild!.simulateStderr('Command crashed');
    spawnedChild!.simulateClose(1);

    const result = await invokePromise;
    expect(result.status).toBe('failed');
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('Command crashed');
  });

  it('records structured output liveness signals during execution', async () => {
    let spawnedChild: MockChildProcess | null = null;
    const spawnMock = jest.fn(() => {
      spawnedChild = new MockChildProcess();
      return spawnedChild as unknown as ChildProcess;
    });

    const progressUpdates: string[] = [];
    const service = new CliAsyncInvocationService({
      spawnImpl: spawnMock as unknown as typeof import('node:child_process').spawn,
      killswitch,
      queueAdapter,
    });

    const invokePromise = service.invokeAsync({
      invocationId: 'inv-liveness-structured',
      profileId: 'agent-chatty',
      command: 'chatty',
      args: [],
      pollIntervalMs: 25,
      idleWindowSec: 5,
      workspaceRoot: tempDir,
      onProgress: (state) => {
        if (state.lastSignal) {
          progressUpdates.push(state.lastSignal);
        }
      },
    });

    // Send chunks across intervals
    spawnedChild!.simulateStdout('progress chunk 1\n');
    await new Promise((r) => setTimeout(r, 80));

    const state = service.getInvocationState('inv-liveness-structured');
    expect(state).not.toBeNull();
    expect(state?.lastSignal).toBe('structured');

    spawnedChild!.simulateClose(0);
    const result = await invokePromise;

    expect(result.status).toBe('completed');
    expect(result.signalsCount).toBeGreaterThanOrEqual(1);
    expect(progressUpdates).toContain('structured');
  });

  it('records file-diff liveness signal when workspace files are modified', async () => {
    let spawnedChild: MockChildProcess | null = null;
    const spawnMock = jest.fn(() => {
      spawnedChild = new MockChildProcess();
      return spawnedChild as unknown as ChildProcess;
    });

    const service = new CliAsyncInvocationService({
      spawnImpl: spawnMock as unknown as typeof import('node:child_process').spawn,
      killswitch,
      queueAdapter,
    });

    const invokePromise = service.invokeAsync({
      invocationId: 'inv-liveness-file',
      profileId: 'agent-coder',
      command: 'coder',
      args: [],
      pollIntervalMs: 25,
      idleWindowSec: 5,
      workspaceRoot: tempDir,
    });

    // Create/touch a file in workspace
    await new Promise((r) => setTimeout(r, 40));
    fs.writeFileSync(path.join(tempDir, 'generated-file.ts'), 'export const a = 1;');

    await new Promise((r) => setTimeout(r, 80));

    const state = service.getInvocationState('inv-liveness-file');
    expect(state).not.toBeNull();
    expect(state?.recentSignals.some((s) => s.signal === 'file-diff')).toBe(true);

    spawnedChild!.simulateClose(0);
    await invokePromise;
  });

  it('cancels invocation immediately and delegates tree kill to killswitch', async () => {
    let spawnedChild: MockChildProcess | null = null;
    const spawnMock = jest.fn(() => {
      spawnedChild = new MockChildProcess();
      return spawnedChild as unknown as ChildProcess;
    });

    const killSpy = jest.spyOn(killswitch, 'terminateProcessTree').mockResolvedValue({
      killedPids: [99999],
      success: true,
    });

    const service = new CliAsyncInvocationService({
      spawnImpl: spawnMock as unknown as typeof import('node:child_process').spawn,
      killswitch,
      queueAdapter,
    });

    const invokePromise = service.invokeAsync({
      invocationId: 'inv-cancel-test',
      profileId: 'agent-runaway',
      command: 'runaway',
      args: [],
      idleWindowSec: 60,
      pollIntervalMs: 25,
    });

    const cancelled = await service.cancelInvocation('inv-cancel-test', 'Operator abort');
    expect(cancelled).toBe(true);
    expect(killSpy).toHaveBeenCalledWith(spawnedChild!.pid, expect.any(Object));

    spawnedChild!.simulateClose(null);
    const result = await invokePromise;

    expect(result.status).toBe('cancelled');
    expect(result.terminationReason).toContain('Operator abort');

    killSpy.mockRestore();
  });

  it('triggers timeout-heartbeat when all 3 signals stop for 2 x idleWindowSec', async () => {
    let spawnedChild: MockChildProcess | null = null;
    const spawnMock = jest.fn(() => {
      spawnedChild = new MockChildProcess();
      return spawnedChild as unknown as ChildProcess;
    });

    const killSpy = jest.spyOn(killswitch, 'terminateProcessTree').mockResolvedValue({
      killedPids: [99999],
      success: true,
    });

    const service = new CliAsyncInvocationService({
      spawnImpl: spawnMock as unknown as typeof import('node:child_process').spawn,
      killswitch,
      queueAdapter,
    });

    const invokePromise = service.invokeAsync({
      invocationId: 'inv-timeout-test',
      profileId: 'agent-frozen',
      command: 'frozen',
      args: [],
      idleWindowSec: 1, // 2x idle window = 2s
      pollIntervalMs: 30,
      workspaceRoot: tempDir,
    });

    // Wait 2.2s for timeout to trigger
    await new Promise((r) => setTimeout(r, 2200));

    expect(killSpy).toHaveBeenCalledWith(spawnedChild!.pid, expect.any(Object));

    spawnedChild!.simulateClose(null);
    const result = await invokePromise;

    expect(result.status).toBe('timeout-heartbeat');
    expect(result.terminationReason).toContain('Heartbeat timeout');

    killSpy.mockRestore();
  });

  it('persists lifecycle and heartbeats to AgentWorkflowQueueStore via adapter', async () => {
    const queueStore = new MemoryAgentWorkflowQueueStore();
    const queueAdapter = new ExternalAgentInvocationQueueAdapter(queueStore);

    let spawnedChild: MockChildProcess | null = null;
    const spawnMock = jest.fn(() => {
      spawnedChild = new MockChildProcess();
      return spawnedChild as unknown as ChildProcess;
    });

    const service = new CliAsyncInvocationService({
      spawnImpl: spawnMock as unknown as typeof import('node:child_process').spawn,
      queueAdapter,
      killswitch,
    });

    const invokePromise = service.invokeAsync({
      invocationId: 'inv-queue-test',
      profileId: 'agent-queued',
      command: 'queued-agent',
      args: [],
      pollIntervalMs: 25,
      idleWindowSec: 5,
      workspaceRoot: tempDir,
    });

    // Check enqueued job in queue store
    const jobBefore = queueAdapter.getInvocation('inv-queue-test');
    expect(jobBefore).not.toBeNull();
    expect(jobBefore?.kind).toBe('external_agent_invocation');
    expect(jobBefore?.status).toBe('running');

    // Simulate progress
    spawnedChild!.simulateStdout('worker step 1\n');
    await new Promise((r) => setTimeout(r, 60));

    // Finish
    spawnedChild!.simulateClose(0);
    const result = await invokePromise;
    expect(result.status).toBe('completed');

    // Check completed job in queue store
    const jobAfter = queueAdapter.getInvocation('inv-queue-test');
    expect(jobAfter?.status).toBe('completed');
    expect(jobAfter?.metadata?.exitCode).toBe(0);
    expect(jobAfter?.metadata?.stdoutTail).toContain('worker step 1');
  });

  it('rejects stale external heartbeats and completions after a newer claim', () => {
    const queueStore = new MemoryAgentWorkflowQueueStore();
    let now = '2026-04-26T15:00:00.000Z';
    const queueAdapter = new ExternalAgentInvocationQueueAdapter(queueStore, { now: () => now });
    const state: ExternalAgentInvocationState = {
      invocationId: 'inv-stale-claim',
      profileId: 'agent-stale-claim',
      status: 'running',
      startedAt: now,
      lastProgressAt: now,
      lastSignal: null,
      heartbeatMisses: 0,
      stdoutTail: '',
      stderrTail: '',
      exitCode: null,
      terminationReason: null,
      recentSignals: [],
    };
    const queued = queueAdapter.enqueueInvocation(state);
    const retryable = queueStore.upsertJob({
      ...queued,
      maxAttempts: 2,
    }, { expectedVersion: queued.version });
    expect(retryable).not.toBeNull();

    const first = queueAdapter.enqueueInvocation(state, undefined, {
      workerId: 'external-worker-a',
      leaseMs: 1000,
    });
    if (typeof first.fencingToken !== 'number') {
      throw new Error('Expected the first external claim to have a fencing token.');
    }
    const staleClaim = {
      workerId: 'external-worker-a',
      fencingToken: first.fencingToken,
    };
    now = '2026-04-26T15:00:03.000Z';
    queueStore.releaseExpiredLeases({ now });
    const second = queueAdapter.enqueueInvocation(state, undefined, {
      workerId: 'external-worker-b',
      leaseMs: 1000,
    });
    if (typeof second.fencingToken !== 'number') {
      throw new Error('Expected the second external claim to have a fencing token.');
    }

    expect(second.fencingToken).toBeGreaterThan(staleClaim.fencingToken);
    expect(queueAdapter.heartbeatInvocation(state.invocationId, staleClaim, 1000)).toBeNull();
    expect(queueAdapter.completeInvocation(state.invocationId, staleClaim, 0)).toBeNull();
    expect(queueStore.getJob(state.invocationId)).toEqual(expect.objectContaining({
      status: 'running',
      leaseOwner: 'external-worker-b',
      fencingToken: second.fencingToken,
      version: second.version,
    }));
    expect(queueAdapter.completeInvocation(state.invocationId, {
      workerId: 'external-worker-b',
      fencingToken: second.fencingToken,
    }, 0)).toEqual(expect.objectContaining({
      status: 'completed',
      fencingToken: second.fencingToken,
    }));
  });

  it('does not spawn an external process when its durable claim fails', async () => {
    const queueStore = new MemoryAgentWorkflowQueueStore();
    const queueAdapter = new ExternalAgentInvocationQueueAdapter(queueStore, {
      now: () => '2026-04-26T15:00:00.000Z',
    });
    const state: ExternalAgentInvocationState = {
      invocationId: 'inv-claim-denied',
      profileId: 'agent-claim-denied',
      status: 'running',
      startedAt: '2026-04-26T15:00:00.000Z',
      lastProgressAt: '2026-04-26T15:00:00.000Z',
      lastSignal: null,
      heartbeatMisses: 0,
      stdoutTail: '',
      stderrTail: '',
      exitCode: null,
      terminationReason: null,
      recentSignals: [],
    };
    queueAdapter.enqueueInvocation(state, undefined, {
      workerId: 'external-owner',
      leaseMs: 60_000,
    });
    const spawnMock = jest.fn(() => new MockChildProcess() as unknown as ChildProcess);
    const service = new CliAsyncInvocationService({
      spawnImpl: spawnMock as unknown as typeof import('node:child_process').spawn,
      queueAdapter,
      killswitch,
    });

    await expect(service.invokeAsync({
      invocationId: state.invocationId,
      profileId: state.profileId,
      command: 'must-not-spawn',
      args: [],
      workspaceRoot: tempDir,
    })).rejects.toThrow('Could not claim external agent invocation');
    expect(spawnMock).not.toHaveBeenCalled();
  });

  it('fails closed before spawn when no durable queue adapter is configured', async () => {
    const spawnMock = jest.fn(() => new MockChildProcess() as unknown as ChildProcess);
    const service = new CliAsyncInvocationService({
      spawnImpl: spawnMock as unknown as typeof import('node:child_process').spawn,
      killswitch,
    });

    await expect(service.invokeAsync({
      invocationId: 'inv-no-queue',
      profileId: 'agent-no-queue',
      command: 'must-not-spawn-without-queue',
      args: [],
      workspaceRoot: tempDir,
    })).rejects.toThrow('requires a durable queue claim before spawn');
    expect(spawnMock).not.toHaveBeenCalled();
  });

  it('persists canonical-root invocations even when the legacy sync flag is disabled', async () => {
    const originalFlag = process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC;
    const dbPath = path.join(tempDir, 'canonical-runtime.db');
    const queueStore = new SqliteAgentWorkflowQueueStore({ dbPath });
    let reopenedStore: SqliteAgentWorkflowQueueStore | null = null;
    resetSharedExternalAgentGatewayForTests();
    process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC = '0';

    try {
      const queueAdapter = new ExternalAgentInvocationQueueAdapter(queueStore);
      let spawnedChild: MockChildProcess | null = null;
      const spawnMock = jest.fn(() => {
        spawnedChild = new MockChildProcess();
        return spawnedChild as unknown as ChildProcess;
      });
      const cliAsyncService = new CliAsyncInvocationService({
        spawnImpl: spawnMock as unknown as typeof import('node:child_process').spawn,
        killswitch,
        queueAdapter,
      });
      const gateway = getSharedExternalAgentGateway({
        projectRoot: tempDir,
        registryFile: path.join(tempDir, 'canonical-profiles.json'),
        queueAdapter,
        cliAsyncService,
      });
      gateway.registerProfile({
        id: 'canonical-durable-agent',
        adapter: 'cli',
        command: process.execPath,
        args: ['-e', 'process.stdout.write("canonical-durable-ok")'],
        enableLive: true,
        approvalGranted: true,
      });

      const invokePromise = gateway.invoke({
        profileId: 'canonical-durable-agent',
        prompt: 'Verify canonical durable execution',
        approvalGranted: true,
        timeoutMs: 10_000,
      });
      expect(spawnMock).toHaveBeenCalled();
      spawnedChild!.simulateStdout('canonical-durable-ok');
      spawnedChild!.simulateClose(0);
      const receipt = await invokePromise;
      expect(receipt.status).toBe('completed');
      expect(receipt.output.stdout).toContain('canonical-durable-ok');
      const externalJob = queueStore.listJobs({ limit: 10 })
        .find((job) => job.kind === 'external_agent_invocation');
      expect(externalJob).toEqual(expect.objectContaining({
        kind: 'external_agent_invocation',
        status: 'completed',
        fencingToken: 1,
        metadata: expect.objectContaining({ profileId: 'canonical-durable-agent' }),
      }));
      if (!externalJob) {
        throw new Error('Expected a persisted canonical external invocation job.');
      }

      queueStore.close();
      reopenedStore = new SqliteAgentWorkflowQueueStore({ dbPath });
      expect(reopenedStore.getJob(externalJob.id)).toEqual(expect.objectContaining({
        status: 'completed',
        fencingToken: 1,
      }));
    } finally {
      resetSharedExternalAgentGatewayForTests();
      queueStore.close();
      reopenedStore?.close();
      if (originalFlag === undefined) {
        delete process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC;
      } else {
        process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC = originalFlag;
      }
    }
  });

  it('respects ZAVORTH_EXTERNAL_AGENT_ASYNC=1 flag in ZavorthExternalAgentGatewayService', async () => {
    const originalFlag = process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC;
    try {
      process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC = '1';

      let spawnedChild: MockChildProcess | null = null;
      const spawnMock = jest.fn(() => {
        spawnedChild = new MockChildProcess();
        return spawnedChild as unknown as ChildProcess;
      });

      const cliAsyncService = new CliAsyncInvocationService({
        spawnImpl: spawnMock as unknown as typeof import('node:child_process').spawn,
        killswitch,
        queueAdapter,
      });

      const gateway = new ZavorthExternalAgentGatewayService({
        cliAsyncService,
      });

      gateway.registerProfile({
        id: 'flag-agent',
        adapter: 'cli',
        command: 'node',
        args: ['-e', 'console.log("flag test")'],
        enableLive: true,
        approvalGranted: true,
      });

      const invokePromise = gateway.invoke({
        profileId: 'flag-agent',
        prompt: 'test prompt',
        approvalGranted: true,
      });

      // Child was spawned through async service
      expect(spawnMock).toHaveBeenCalled();
      spawnedChild!.simulateStdout('async flag success output');
      spawnedChild!.simulateClose(0);

      const receipt = await invokePromise;
      expect(receipt.status).toBe('completed');
      expect(receipt.execution.adapterInvoked).toBe(true);
      expect(receipt.output.stdout).toContain('async flag success output');
    } finally {
      if (originalFlag === undefined) {
        delete process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC;
      } else {
        process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC = originalFlag;
      }
    }
  });
});
