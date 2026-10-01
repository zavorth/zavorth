import {
  ZavorthSubagentLifecycleSupervisor,
  type SubagentLifecyclePolicy,
  type SubagentHeartbeatPayload,
} from '../../../src/runtime/agents/ZavorthSubagentLifecycleSupervisor.js';
import type { ZavorthProcessKillswitch } from '../../../src/execution/ZavorthProcessKillswitch.js';

describe('SentinelSubagentSupervisorRescue', () => {
  let supervisor: ZavorthSubagentLifecycleSupervisor;
  let mockKillswitch: jest.Mocked<ZavorthProcessKillswitch>;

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
      registerProcess: jest.fn(),
      unregisterProcess: jest.fn(),
      discoverProcessTree: jest.fn().mockResolvedValue([12345]),
      emergencyStopAll: jest.fn().mockResolvedValue({ totalTerminated: 1, errors: [] }),
      getTrackedProcesses: jest.fn().mockReturnValue([]),
    } as unknown as jest.Mocked<ZavorthProcessKillswitch>;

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

  it('should rescue partial progress and terminate process tree when hard deadline expires', () => {
    const rescuedEvents: any[] = [];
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

    expect(supervisor.getStatus(basePolicy.subagentId)).toBe('TIMED_OUT');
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
    expect(killed).toBe(true);
    expect(supervisor.getStatus(basePolicy.subagentId)).toBe('KILLED');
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
});
