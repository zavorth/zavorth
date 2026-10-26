import {
  ZavorthSubagentLifecycleSupervisor,
  type SubagentLifecyclePolicy,
  type SubagentHeartbeatPayload,
  type SubagentExecutionStatus,
} from '../../../src/shared/runtime/agents/ZavorthSubagentLifecycleSupervisor.js';

describe('ZavorthSubagentLifecycleSupervisor', () => {
  let supervisor: ZavorthSubagentLifecycleSupervisor;

  const basePolicy: SubagentLifecyclePolicy = {
    subagentId: 'sub-agent-001',
    parentId: 'parent-agent-main',
    heartbeatIntervalMs: 50,
    silenceThresholdMs: 150,
    hardDeadlineMs: 400,
    maxMemoryBytes: 1024 * 1024 * 50, // 50MB
    allowedToolCalls: 10,
  };

  beforeEach(() => {
    jest.useFakeTimers();
    supervisor = new ZavorthSubagentLifecycleSupervisor({
      watchdogIntervalMs: 50,
      autoStartWatchdog: false,
    });
  });

  afterEach(() => {
    supervisor.dispose();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  describe('Registration and Queries', () => {
    it('should successfully register a new subagent with REGISTERED status', () => {
      supervisor.registerSubagent(basePolicy);

      expect(supervisor.getStatus('sub-agent-001')).toBe('REGISTERED');

      const record = supervisor.getSubagent('sub-agent-001');
      expect(record).toBeDefined();
      expect(record?.policy.subagentId).toBe('sub-agent-001');
      expect(record?.policy.parentId).toBe('parent-agent-main');
      expect(record?.status).toBe('REGISTERED');
      expect(record?.startedAt).toBeNull();
      expect(record?.completedAt).toBeNull();
      expect(record?.heartbeats).toEqual([]);
    });

    it('should throw an error when registering a duplicate subagent ID', () => {
      supervisor.registerSubagent(basePolicy);

      expect(() => {
        supervisor.registerSubagent(basePolicy);
      }).toThrow('Subagent with ID "sub-agent-001" is already registered.');
    });

    it('should throw an error when registering with an invalid policy', () => {
      expect(() => {
        supervisor.registerSubagent({} as unknown as SubagentLifecyclePolicy);
      }).toThrow('Invalid subagent policy: subagentId is required.');
    });

    it('should throw an error when getting status of an unregistered subagent', () => {
      expect(() => {
        supervisor.getStatus('non-existent');
      }).toThrow('Subagent with ID "non-existent" is not registered.');
    });

    it('should list registered subagents with optional filters', () => {
      supervisor.registerSubagent(basePolicy);
      supervisor.registerSubagent({
        ...basePolicy,
        subagentId: 'sub-agent-002',
        parentId: 'parent-agent-other',
      });

      const all = supervisor.listSubagents();
      expect(all).toHaveLength(2);

      const parentMain = supervisor.listSubagents({ parentId: 'parent-agent-main' });
      expect(parentMain).toHaveLength(1);
      expect(parentMain[0]?.policy.subagentId).toBe('sub-agent-001');

      const parentOther = supervisor.listSubagents({ parentId: 'parent-agent-other' });
      expect(parentOther).toHaveLength(1);
      expect(parentOther[0]?.policy.subagentId).toBe('sub-agent-002');
    });

    it('should provide an AbortSignal for registered subagents', () => {
      supervisor.registerSubagent(basePolicy);
      const signal = supervisor.getAbortSignal('sub-agent-001');

      expect(signal).toBeDefined();
      expect(signal?.aborted).toBe(false);
    });
  });

  describe('Lifecycle State Transitions & Heartbeats', () => {
    it('should transition to RUNNING when startSubagent is invoked', () => {
      supervisor.registerSubagent(basePolicy);
      supervisor.startSubagent('sub-agent-001');

      expect(supervisor.getStatus('sub-agent-001')).toBe('RUNNING');
      const record = supervisor.getSubagent('sub-agent-001');
      expect(record?.startedAt).toBeGreaterThan(0);
    });

    it('should transition from REGISTERED to RUNNING upon first heartbeat', () => {
      supervisor.registerSubagent(basePolicy);

      const heartbeat: SubagentHeartbeatPayload = {
        subagentId: 'sub-agent-001',
        currentStep: 'Analyzing codebase',
        toolCallsCount: 1,
        memoryUsageBytes: 1024 * 1024 * 10,
        timestamp: Date.now(),
      };

      supervisor.recordHeartbeat(heartbeat);

      expect(supervisor.getStatus('sub-agent-001')).toBe('RUNNING');
      const record = supervisor.getSubagent('sub-agent-001');
      expect(record?.heartbeats).toHaveLength(1);
      expect(record?.heartbeats[0]?.currentStep).toBe('Analyzing codebase');
    });

    it('should recover STALLED subagent back to RUNNING upon receiving heartbeat', () => {
      supervisor.registerSubagent(basePolicy);
      supervisor.startSubagent('sub-agent-001');

      // Advance time beyond silence threshold
      jest.advanceTimersByTime(200);
      const liveness = supervisor.checkLiveness();
      expect(liveness.stalled).toContain('sub-agent-001');
      expect(supervisor.getStatus('sub-agent-001')).toBe('STALLED');

      // Record a new heartbeat
      supervisor.recordHeartbeat({
        subagentId: 'sub-agent-001',
        toolCallsCount: 2,
        timestamp: Date.now(),
      });

      expect(supervisor.getStatus('sub-agent-001')).toBe('RUNNING');
    });

    it('should cap retained heartbeats at the last 50 entries', () => {
      supervisor.registerSubagent(basePolicy);
      supervisor.startSubagent('sub-agent-001');

      for (let i = 1; i <= 120; i++) {
        supervisor.recordHeartbeat({
          subagentId: 'sub-agent-001',
          currentStep: `step-${i}`,
          toolCallsCount: 1,
          timestamp: Date.now(),
        });
      }

      const record = supervisor.getSubagent('sub-agent-001');
      expect(record?.heartbeats).toHaveLength(50);
      expect(record?.heartbeats[0]?.currentStep).toBe('step-71');
      expect(record?.heartbeats[49]?.currentStep).toBe('step-120');
    });

    it('should fail subagent if tool calls exceed allowed quota', () => {
      supervisor.registerSubagent(basePolicy);
      supervisor.startSubagent('sub-agent-001');

      supervisor.recordHeartbeat({
        subagentId: 'sub-agent-001',
        toolCallsCount: 15, // Allowed is 10
        timestamp: Date.now(),
      });

      expect(supervisor.getStatus('sub-agent-001')).toBe('FAILED');
      const record = supervisor.getSubagent('sub-agent-001');
      expect(record?.failureReason).toContain('Allowed tool calls exceeded');
      expect(supervisor.getAbortSignal('sub-agent-001')?.aborted).toBe(true);
    });

    it('should fail subagent if memory usage exceeds quota', () => {
      supervisor.registerSubagent(basePolicy);
      supervisor.startSubagent('sub-agent-001');

      supervisor.recordHeartbeat({
        subagentId: 'sub-agent-001',
        toolCallsCount: 3,
        memoryUsageBytes: 1024 * 1024 * 100, // Allowed is 50MB
        timestamp: Date.now(),
      });

      expect(supervisor.getStatus('sub-agent-001')).toBe('FAILED');
      const record = supervisor.getSubagent('sub-agent-001');
      expect(record?.failureReason).toContain('Memory limit exceeded');
    });

    it('should ignore heartbeats for terminal states', () => {
      supervisor.registerSubagent(basePolicy);
      supervisor.markCompleted('sub-agent-001', 'Done');

      supervisor.recordHeartbeat({
        subagentId: 'sub-agent-001',
        toolCallsCount: 1,
        timestamp: Date.now(),
      });

      expect(supervisor.getStatus('sub-agent-001')).toBe('COMPLETED');
    });
  });

  describe('Completion, Failure, and Termination', () => {
    it('should mark subagent as COMPLETED with result summary', () => {
      supervisor.registerSubagent(basePolicy);
      supervisor.startSubagent('sub-agent-001');
      supervisor.markCompleted('sub-agent-001', 'Successfully executed task.');

      expect(supervisor.getStatus('sub-agent-001')).toBe('COMPLETED');
      const record = supervisor.getSubagent('sub-agent-001');
      expect(record?.resultSummary).toBe('Successfully executed task.');
      expect(record?.completedAt).toBeGreaterThan(0);
    });

    it('should mark subagent as FAILED and abort signal', () => {
      supervisor.registerSubagent(basePolicy);
      supervisor.startSubagent('sub-agent-001');
      supervisor.markFailed('sub-agent-001', new Error('Execution error'));

      expect(supervisor.getStatus('sub-agent-001')).toBe('FAILED');
      const record = supervisor.getSubagent('sub-agent-001');
      expect(record?.failureReason).toBe('Execution error');
      expect(supervisor.getAbortSignal('sub-agent-001')?.aborted).toBe(true);
    });

    it('should terminate active subagent with KILLED status and call termination callback', async () => {
      const terminationMock = jest.fn();
      const supervisorWithCallback = new ZavorthSubagentLifecycleSupervisor({
        onTermination: terminationMock,
        autoStartWatchdog: false,
      });

      supervisorWithCallback.registerSubagent(basePolicy);
      supervisorWithCallback.startSubagent('sub-agent-001');

      const killed = await supervisorWithCallback.terminateSubagent(
        'sub-agent-001',
        'Operator requested cancellation',
      );

      expect(killed).toBe(true);
      expect(supervisorWithCallback.getStatus('sub-agent-001')).toBe('KILLED');
      expect(terminationMock).toHaveBeenCalledWith(
        'sub-agent-001',
        'Operator requested cancellation',
      );
      expect(supervisorWithCallback.getAbortSignal('sub-agent-001')?.aborted).toBe(true);

      supervisorWithCallback.dispose();
    });

    it('should return false when terminating already terminal or unknown subagent', async () => {
      supervisor.registerSubagent(basePolicy);
      supervisor.markCompleted('sub-agent-001');

      const result = await supervisor.terminateSubagent('sub-agent-001', 'Reason');
      expect(result).toBe(false);

      const unknownResult = await supervisor.terminateSubagent('unknown-id', 'Reason');
      expect(unknownResult).toBe(false);
    });
  });

  describe('Watchdog & Silence / Hard Deadline Enforcement', () => {
    it('should detect silence and transition to STALLED', () => {
      supervisor.registerSubagent(basePolicy);
      supervisor.startSubagent('sub-agent-001');

      // Silence threshold is 150ms
      jest.advanceTimersByTime(100);
      let liveness = supervisor.checkLiveness();
      expect(liveness.stalled).toHaveLength(0);
      expect(supervisor.getStatus('sub-agent-001')).toBe('RUNNING');

      jest.advanceTimersByTime(60); // 160ms total
      liveness = supervisor.checkLiveness();
      expect(liveness.stalled).toContain('sub-agent-001');
      expect(supervisor.getStatus('sub-agent-001')).toBe('STALLED');
    });

    it('should detect hard deadline expiration and transition to TIMED_OUT', () => {
      supervisor.registerSubagent(basePolicy);
      supervisor.startSubagent('sub-agent-001');

      // Send frequent heartbeats to avoid stalling
      jest.advanceTimersByTime(100);
      supervisor.recordHeartbeat({ subagentId: 'sub-agent-001', toolCallsCount: 1, timestamp: Date.now() });

      jest.advanceTimersByTime(100);
      supervisor.recordHeartbeat({ subagentId: 'sub-agent-001', toolCallsCount: 2, timestamp: Date.now() });

      jest.advanceTimersByTime(100);
      supervisor.recordHeartbeat({ subagentId: 'sub-agent-001', toolCallsCount: 3, timestamp: Date.now() });

      // Total time is 300ms, deadline is 400ms
      let liveness = supervisor.checkLiveness();
      expect(liveness.timedOut).toHaveLength(0);

      jest.advanceTimersByTime(110); // Total 410ms
      liveness = supervisor.checkLiveness();
      expect(liveness.timedOut).toContain('sub-agent-001');
      expect(supervisor.getStatus('sub-agent-001')).toBe('TIMED_OUT');
      expect(supervisor.getAbortSignal('sub-agent-001')?.aborted).toBe(true);
    });

    it('should run background watchdog automatically when enabled', () => {
      const autoSupervisor = new ZavorthSubagentLifecycleSupervisor({
        watchdogIntervalMs: 50,
        autoStartWatchdog: true,
      });

      expect(autoSupervisor.isWatchdogRunning()).toBe(true);

      autoSupervisor.registerSubagent(basePolicy);
      autoSupervisor.startSubagent('sub-agent-001');

      // Fast forward past silence threshold
      jest.advanceTimersByTime(200);

      expect(autoSupervisor.getStatus('sub-agent-001')).toBe('STALLED');

      autoSupervisor.stopWatchdog();
      expect(autoSupervisor.isWatchdogRunning()).toBe(false);
      autoSupervisor.dispose();
    });
  });

  describe('Events and Disposal', () => {
    it('should emit status_change event and invoke callback', () => {
      const statusChanges: Array<{ id: string; old: SubagentExecutionStatus; next: SubagentExecutionStatus }> = [];

      const eventSupervisor = new ZavorthSubagentLifecycleSupervisor({
        onStatusChange: (id, oldStatus, newStatus) => {
          statusChanges.push({ id, old: oldStatus, next: newStatus });
        },
        autoStartWatchdog: false,
      });

      eventSupervisor.registerSubagent(basePolicy);
      eventSupervisor.startSubagent('sub-agent-001');
      eventSupervisor.markCompleted('sub-agent-001');

      expect(statusChanges).toEqual([
        { id: 'sub-agent-001', old: 'REGISTERED', next: 'RUNNING' },
        { id: 'sub-agent-001', old: 'RUNNING', next: 'COMPLETED' },
      ]);

      eventSupervisor.dispose();
    });

    it('should clean up all active subagents and abort signals on dispose', () => {
      supervisor.registerSubagent(basePolicy);
      supervisor.startSubagent('sub-agent-001');

      supervisor.dispose();

      expect(supervisor.getAbortSignal('sub-agent-001')?.aborted).toBe(true);
      expect(supervisor.isWatchdogRunning()).toBe(false);

      expect(() => {
        supervisor.registerSubagent(basePolicy);
      }).toThrow('ZavorthSubagentLifecycleSupervisor has been disposed.');
    });
  });
});
