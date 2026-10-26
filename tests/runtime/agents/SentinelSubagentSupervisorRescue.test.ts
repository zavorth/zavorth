import {
  ZavorthSubagentLifecycleSupervisor,
  type SubagentLifecyclePolicy,
  type SubagentHeartbeatPayload,
  type RescuedPartialProgress,
} from '../../../src/shared/runtime/agents/ZavorthSubagentLifecycleSupervisor.js';
import type { ZavorthProcessKillswitch } from '../../../src/domain/execution/infrastructure/killswitch/ZavorthProcessKillswitch.js';

/**
 * Drains pending microtask rounds. The supervisor's process kill path is
 * fire-and-forget and awaits pid ownership verification before touching the
 * killswitch, so assertions about terminateProcessTree / refusal warnings must
 * let those continuation rounds settle first.
 */
const flushMicrotasks = async (rounds = 5): Promise<void> => {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
  }
};

describe('SentinelSubagentSupervisorRescue', () => {
  let supervisor: ZavorthSubagentLifecycleSupervisor;
  let mockKillswitch: jest.Mocked<ZavorthProcessKillswitch> & { verifyOwnedPid: jest.Mock };

  const basePolicy: SubagentLifecyclePolicy = {
    subagentId: 'sub-rescue-001',
    parentId: 'parent-orchestrator',
    heartbeatIntervalMs: 50,
    silenceThresholdMs: 150,
    hardDeadlineMs: 300,
    allowedToolCalls: 10,
    pid: 12345,
  };

  beforeEach(() => {
    jest.useFakeTimers();
    mockKillswitch = {
      terminateProcessTree: jest.fn().mockResolvedValue({ killedPids: [12345], success: true }),
      // H5: the killswitch lane exposes verifyOwnedPid; the supervisor defers
      // pid ownership verification to it when present.
      verifyOwnedPid: jest.fn().mockReturnValue(true),
      registerProcess: jest.fn(),
      unregisterProcess: jest.fn(),
      discoverProcessTree: jest.fn().mockResolvedValue([12345]),
      emergencyStopAll: jest.fn().mockResolvedValue({ totalTerminated: 1, errors: [] }),
      getTrackedProcesses: jest.fn().mockReturnValue([]),
    } as unknown as jest.Mocked<ZavorthProcessKillswitch> & { verifyOwnedPid: jest.Mock };

    supervisor = new ZavorthSubagentLifecycleSupervisor({
      watchdogIntervalMs: 50,
      autoStartWatchdog: false,
      killswitch: mockKillswitch,
    });
  });

  afterEach(() => {
    supervisor.dispose();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('should rescue partial progress when a subagent completes successfully', () => {
    supervisor.registerSubagent(basePolicy);
    supervisor.startSubagent(basePolicy.subagentId);

    const heartbeat: SubagentHeartbeatPayload = {
      subagentId: basePolicy.subagentId,
      currentStep: 'Step 2: Processing data files',
      toolCallsCount: 4,
      timestamp: Date.now(),
      partialArtifacts: ['output/result.json', 'output/metrics.csv'],
      partialObservations: ['Found 42 data entries', 'Validated checksums'],
    };
    supervisor.recordHeartbeat(heartbeat);

    supervisor.markCompleted(basePolicy.subagentId, 'Task successfully completed');

    const rescued = supervisor.rescuePartialProgress(basePolicy.subagentId);
    expect(rescued).toBeDefined();
    expect(rescued.subagentId).toBe('sub-rescue-001');
    expect(rescued.status).toBe('COMPLETED');
    expect(rescued.toolCallsCount).toBe(4);
    expect(rescued.lastStep).toBe('Step 2: Processing data files');
    expect(rescued.artifacts).toEqual(['output/metrics.csv', 'output/result.json']);
    expect(rescued.observations).toEqual(['Found 42 data entries', 'Validated checksums']);
    expect(rescued.receipt.status).toBe('completed');
    expect(rescued.receipt.policyTags).toContain('subagent-evidentiary-rescue');
  });

  it('should rescue partial progress and terminate process tree when hard deadline expires', async () => {
    const rescuedEvents: RescuedPartialProgress[] = [];
    supervisor.on('rescued', (r) => rescuedEvents.push(r));

    supervisor.registerSubagent(basePolicy);
    supervisor.startSubagent(basePolicy.subagentId);

    supervisor.recordHeartbeat({
      subagentId: basePolicy.subagentId,
      currentStep: 'Step 1: Reading large directory',
      toolCallsCount: 2,
      timestamp: Date.now(),
      partialArtifacts: ['partial/index.txt'],
      partialObservations: ['Discovered 15 files'],
    });

    jest.advanceTimersByTime(350);
    supervisor.checkLiveness();
    await flushMicrotasks();

    expect(supervisor.getStatus(basePolicy.subagentId)).toBe('TIMED_OUT');
    expect(mockKillswitch.verifyOwnedPid).toHaveBeenCalledWith(12345, 12345);
    expect(mockKillswitch.terminateProcessTree).toHaveBeenCalledWith(12345, { gracefulTimeoutMs: 500 });

    expect(rescuedEvents).toHaveLength(1);
    const rescued = rescuedEvents[0];
    expect(rescued.status).toBe('TIMED_OUT');
    expect(rescued.artifacts).toEqual(['partial/index.txt']);
    expect(rescued.observations).toEqual(['Discovered 15 files']);
    expect(rescued.receipt.status).toBe('failed');
    expect(rescued.receipt.risks).toContain('hard-deadline-exceeded');
  });

  it('should rescue partial progress and terminate process tree when subagent is killed manually', async () => {
    supervisor.registerSubagent(basePolicy);
    supervisor.startSubagent(basePolicy.subagentId);

    supervisor.recordHeartbeat({
      subagentId: basePolicy.subagentId,
      currentStep: 'Step 3: Training local weights',
      toolCallsCount: 7,
      timestamp: Date.now(),
      partialArtifacts: ['checkpoint_epoch_1.pt'],
      partialObservations: ['Epoch 1 loss: 0.24'],
    });

    const killed = await supervisor.terminateSubagent(basePolicy.subagentId, 'Manual operator intervention');
    await flushMicrotasks();
    expect(killed).toBe(true);
    expect(supervisor.getStatus(basePolicy.subagentId)).toBe('KILLED');
    expect(mockKillswitch.verifyOwnedPid).toHaveBeenCalledWith(12345, 12345);
    expect(mockKillswitch.terminateProcessTree).toHaveBeenCalledWith(12345, { gracefulTimeoutMs: 500 });

    const rescued = supervisor.rescuePartialProgress(basePolicy.subagentId);
    expect(rescued.status).toBe('KILLED');
    expect(rescued.failureReason).toBe('Manual operator intervention');
    expect(rescued.artifacts).toEqual(['checkpoint_epoch_1.pt']);
    expect(rescued.receipt.status).toBe('failed');
  });

  it('should rescue partial progress when a subagent fails due to quota exceedance', () => {
    supervisor.registerSubagent(basePolicy);
    supervisor.startSubagent(basePolicy.subagentId);

    supervisor.recordHeartbeat({
      subagentId: basePolicy.subagentId,
      toolCallsCount: 15, // basePolicy allowed is 10
      timestamp: Date.now(),
      partialArtifacts: ['dump.log'],
    });

    expect(supervisor.getStatus(basePolicy.subagentId)).toBe('FAILED');
    const rescued = supervisor.rescuePartialProgress(basePolicy.subagentId);
    expect(rescued.status).toBe('FAILED');
    expect(rescued.artifacts).toEqual(['dump.log']);
    expect(rescued.receipt.status).toBe('failed');
    expect(rescued.receipt.risks[0]).toContain('Allowed tool calls exceeded');
  });

  it('(a) must NOT create TIMED_OUT for a time-based-only task whose heartbeat stream is silent (enforcement off)', async () => {
    supervisor.registerSubagent({
      ...basePolicy,
      hardDeadlineMs: 0, // no heartbeat stream -> no hard-deadline enforcement
      silenceThresholdMs: 0, // silence defaults to no action
    });
    supervisor.startSubagent(basePolicy.subagentId);

    // Swallowed heartbeat stream: no heartbeat ever arrives.
    jest.advanceTimersByTime(600_000);

    const liveness = supervisor.checkLiveness();
    expect(liveness.timedOut).toHaveLength(0);
    expect(liveness.stalled).toHaveLength(0);
    expect(supervisor.getStatus(basePolicy.subagentId)).toBe('RUNNING');
    expect(mockKillswitch.terminateProcessTree).not.toHaveBeenCalled();

    // A time-based-only task stays responsive to explicit terminate calls.
    const killed = await supervisor.terminateSubagent(basePolicy.subagentId, 'operator cancellation');
    await flushMicrotasks();
    expect(killed).toBe(true);
    expect(supervisor.getStatus(basePolicy.subagentId)).toBe('KILLED');
    expect(mockKillswitch.verifyOwnedPid).toHaveBeenCalledWith(12345, 12345);
    expect(mockKillswitch.terminateProcessTree).toHaveBeenCalledWith(12345, { gracefulTimeoutMs: 500 });

    const rescued = supervisor.rescuePartialProgress(basePolicy.subagentId);
    expect(rescued.status).toBe('KILLED');
    expect(rescued.failureReason).toBe('operator cancellation');
  });

  it('(b) refuses to kill a pid when killswitch ownership verification rejects it (remote pid claim)', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockKillswitch.verifyOwnedPid = jest.fn().mockReturnValue(false);
    try {
      supervisor.registerSubagent(basePolicy);
      supervisor.startSubagent(basePolicy.subagentId);

      const killed = await supervisor.terminateSubagent(basePolicy.subagentId, 'Manual operator intervention');
      await flushMicrotasks();
      expect(killed).toBe(true);
      expect(supervisor.getStatus(basePolicy.subagentId)).toBe('KILLED');

      expect(mockKillswitch.terminateProcessTree).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('cannot verify ownership of pid 12345'),
      );
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('(b) refuses to kill when a heartbeat claims the supervisor host pid (self-kill claim, inline ownership walk)', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    // Killswitch without verifyOwnedPid: the supervisor falls back to its own
    // inline parent-chain ownership check.
    const bareKillswitch = {
      terminateProcessTree: jest.fn().mockResolvedValue({ killedPids: [], success: true }),
    } as unknown as jest.Mocked<ZavorthProcessKillswitch>;
    const localSupervisor = new ZavorthSubagentLifecycleSupervisor({
      watchdogIntervalMs: 50,
      autoStartWatchdog: false,
      killswitch: bareKillswitch,
    });
    try {
      localSupervisor.registerSubagent({ ...basePolicy, pid: undefined });
      localSupervisor.startSubagent(basePolicy.subagentId);

      localSupervisor.recordHeartbeat({
        subagentId: basePolicy.subagentId,
        toolCallsCount: 1,
        timestamp: Date.now(),
        // Forged heartbeat pid claim pointing at the supervisor's own host pid.
        pid: process.pid,
      });

      const killed = await localSupervisor.terminateSubagent(basePolicy.subagentId, 'Manual operator intervention');
      await flushMicrotasks();
      expect(killed).toBe(true);
      expect(localSupervisor.getStatus(basePolicy.subagentId)).toBe('KILLED');

      expect(bareKillswitch.terminateProcessTree).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining(`cannot verify ownership of pid ${process.pid}`),
      );
    } finally {
      warnSpy.mockRestore();
      localSupervisor.dispose();
    }
  });

  it('emits rescued receipts for every terminal transition so failure handlers can consume them', () => {
    const rescuedEvents: RescuedPartialProgress[] = [];
    supervisor.on('rescued', (r) => rescuedEvents.push(r));

    supervisor.registerSubagent(basePolicy);
    supervisor.startSubagent(basePolicy.subagentId);
    supervisor.markCompleted(basePolicy.subagentId, 'done');

    expect(rescuedEvents).toHaveLength(1);
    expect(rescuedEvents[0].status).toBe('COMPLETED');
    expect(rescuedEvents[0].receipt.status).toBe('completed');
  });
});
