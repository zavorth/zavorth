import { AgentRunToolRuntimeHandsExecutor } from '../../../../../../src/domain/execution/infrastructure/agent/flows/AgentRunToolRuntimeHandsExecutor.js';
import { AgentRunEvidenceFlows } from '../../../../../../src/domain/execution/infrastructure/agent/flows/AgentRunEvidenceFlows.js';
import { AgentRunWatchModeFlows } from '../../../../../../src/domain/execution/infrastructure/agent/flows/AgentRunWatchModeFlows.js';
import { AgentRunSelfModificationFlows } from '../../../../../../src/domain/execution/infrastructure/agent/flows/AgentRunSelfModificationFlows.js';
import { AgentRunSwarmFlows } from '../../../../../../src/domain/execution/infrastructure/agent/AgentRunSwarmFlows.js';
import { AgentRunPlanningFlows } from '../../../../../../src/domain/execution/infrastructure/agent/flows/AgentRunPlanningFlows.js';
import { AgentRunService } from '../../../../../../src/domain/execution/infrastructure/agent/AgentRunService.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
} from '../../../../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

function run(): UniversalAgentRun {
  return {
    id: 'run-review-council-hands',
    traceId: 'trace-1',
    requestId: 'request-1',
    sessionId: 'session-1',
    userId: 'operator',
    channel: 'cli',
    title: 'Review council',
    input: 'antes de commitar, revisa isso com o conselho',
    status: 'running',
    createdAt: '2026-10-31T00:00:00.000Z',
    updatedAt: '2026-10-31T00:00:00.000Z',
    summary: '',
    events: [],
    toolExposure: { mode: 'safe', summary: '', tools: [] },
    replyPorts: [],
    modelProfile: { providerLabel: 'Zavorth', modelLabel: 'model', routingPolicy: 'direct' },
    approvals: [],
    artifacts: [],
    memorySignals: [],
    metadata: {},
  };
}

function request(): UniversalAgentRequest {
  return {
    userId: 'operator',
    channel: 'cli',
    text: 'antes de commitar, revisa isso com o conselho',
    requestedTools: ['review_council'],
  };
}

describe('AgentRunToolRuntimeHandsExecutor review council', () => {
  it('executes review_council directly when explicitly requested', async () => {
    const executor = new AgentRunToolRuntimeHandsExecutor();
    const executeTool = jest.fn().mockResolvedValue('Council output\nCouncil control snapshot for zavorth_show_widget:');

    const result = await executor.executeIfRequested(run(), request(), {
      executeTool,
      isAvailable: () => true,
      hasTool: (toolName: string) => toolName === 'review_council',
    });

    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(executeTool.mock.calls[0][0]).toBe('review_council');
    expect(executeTool.mock.calls[0][1]).toEqual(expect.objectContaining({
      request: 'antes de commitar, revisa isso com o conselho',
      target: 'workspace',
      runId: 'run-review-council-hands',
    }));
    expect(result?.replyText).toContain('Council control snapshot for zavorth_show_widget:');
    expect(result?.events?.[0]).toEqual(expect.objectContaining({
      kind: 'tool',
      title: 'review_council',
      status: 'done',
    }));
  });

  it('does not execute review_council when it was not requested', async () => {
    const executor = new AgentRunToolRuntimeHandsExecutor();
    const executeTool = jest.fn();

    const result = await executor.executeIfRequested(run(), { ...request(), requestedTools: [] }, {
      executeTool,
      isAvailable: () => true,
      hasTool: () => true,
    });

    expect(executeTool).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });

  describe('AgentRunEvidenceFlows typed composition (ADR-001)', () => {
    it('instantiates AgentRunEvidenceFlows and delegates applyProviderArena through typed composition', () => {
      const service = new AgentRunService();
      expect(service.flows).toBeDefined();
      expect(service.flows.evidence).toBeInstanceOf(AgentRunEvidenceFlows);

      const testRun = run();
      const result = service.applyProviderArena(testRun);
      expect(result).toBeNull();
    });
  });

  describe('AgentRunWatchModeFlows typed composition (ADR-001)', () => {
    it('instantiates AgentRunWatchModeFlows and delegates watchMode methods through typed composition', () => {
      const service = new AgentRunService();
      expect(service.flows).toBeDefined();
      expect((service.flows as any).watchMode).toBeInstanceOf(AgentRunWatchModeFlows);

      const request = service.resolveWatchModeVisualRequest({
        userId: 'operator',
        channel: 'cli',
        text: 'open website',
        requestedTools: [],
      });
      expect(request).toBeNull();
    });
  });

  describe('AgentRunSelfModificationFlows typed composition (ADR-001)', () => {
    it('instantiates AgentRunSelfModificationFlows and delegates selfModification methods through typed composition', () => {
      const service = new AgentRunService();
      expect(service.flows).toBeDefined();
      expect((service.flows as any).selfModification).toBeInstanceOf(AgentRunSelfModificationFlows);

      const request = service.resolveSelfModificationActionRequest({
        userId: 'operator',
        channel: 'cli',
        text: 'hello world',
        requestedTools: [],
      });
      expect(request).toBeNull();
    });
  });

  describe('AgentRunSwarmFlows typed composition (ADR-001)', () => {
    it('instantiates AgentRunSwarmFlows and delegates swarm methods through typed composition', () => {
      const service = new AgentRunService();
      expect(service.flows).toBeDefined();
      expect((service.flows as any).swarm).toBeInstanceOf(AgentRunSwarmFlows);

      const subagents = service.resolveSuggestedSubagents();
      expect(Array.isArray(subagents)).toBe(true);
    });
  });

  describe('AgentRunPlanningFlows typed composition (ADR-001)', () => {
    it('instantiates AgentRunPlanningFlows and delegates planning methods through typed composition', () => {
      const service = new AgentRunService();
      expect(service.flows).toBeDefined();
      expect((service.flows as any).planning).toBeInstanceOf(AgentRunPlanningFlows);

      const canExec = service.canExecute({});
      expect(typeof canExec).toBe('boolean');
    });
  });
});
