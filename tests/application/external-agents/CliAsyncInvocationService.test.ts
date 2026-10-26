import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { type ChildProcess } from 'node:child_process';
import {
  CliAsyncInvocationService,
  type CliAsyncInvocationOptions,
} from '../../../src/application/external-agents/CliAsyncInvocationService.js';
import { ExternalAgentInvocationQueueAdapter } from '../../../src/shared/infrastructure/external-agents/ExternalAgentInvocationQueueAdapter.js';
import { MemoryAgentWorkflowQueueStore } from '../../../src/domain/execution/infrastructure/agent/AgentWorkflowQueueStore.js';
import { ZavorthProcessKillswitch } from '../../../src/domain/execution/infrastructure/killswitch/ZavorthProcessKillswitch.js';
import { ZavorthExternalAgentGatewayService } from '../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';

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

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cli-async-test-'));
    killswitch = ZavorthProcessKillswitch.getInstance();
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
