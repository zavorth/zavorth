import { DelegatingCapabilityTool } from '../../../../src/domain/orchestration/capabilities/DelegatingCapabilityTool.js';
import { ExecutionBudgetSupervisor } from '../../../../src/domain/execution/kernel/ExecutionBudgetSupervisor.js';
import { manifest } from './DelegatedCapabilityManifest.fixture.js';
import { AgentContextTaintTracker } from '../../../../src/domain/security/sentinel/AgentContextTaintTracker.js';
import type { ZavorthExternalAgentGatewayService } from '../../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';

const MANIFEST = manifest();
const CAPABILITY_ID = 'external:discovery-demo-cli:tool.search';
const AGENT_ID = 'discovery-demo-cli';

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function makeRuntime(invokeStatus: string) {
  const supervisor = new ExecutionBudgetSupervisor({ now: () => 1_780_000_000_000 });
  const events: Array<{ type: string; executionId: string; agentId: string; detail: string }> = [];
  const isolationReleases: string[] = [];
  let cancelled = false;
  const gateway = {
    invoke: async () => {
      await delay(30);
      return { status: cancelled ? 'failed' : invokeStatus };
    },
  } as unknown as Pick<ZavorthExternalAgentGatewayService, 'invoke'>;
  const isolation = {
    prepareForAgent: async () => ({
      prepared: true,
      kind: 'process-direct',
      degradedFrom: null,
      handleId: 'iso-1',
      reason: 'prepared',
    }),
    releaseForAgent: async (agentId: string) => {
      isolationReleases.push(agentId);
      return { released: true, reason: 'released' };
    },
  };
  const tool = new DelegatingCapabilityTool({
    arsenal: {
      resolve: (capabilityId: string) => (capabilityId === CAPABILITY_ID ? MANIFEST : null),
    },
    gateway,
    taintTracker: new AgentContextTaintTracker(),
    selectTransport: () => ({ selected: 'cli', fallbackOrder: ['cli'], reason: "Selected 'cli'." }),
    budgetSupervisor: supervisor,
    isolation,
    emit: (event) => {
      events.push(event);
    },
  });
  return { supervisor, events, isolationReleases, tool, setCancelled: () => { cancelled = true; } };
}

describe('DelegatingCapabilityTool budget wiring — revised — activity-driven', () => {
  it('supervises a delegation end-to-end: the session opens and closes with the outcome', async () => {
    const { supervisor, tool } = makeRuntime('completed');
    const outcome = await tool.delegate({
      capabilityId: CAPABILITY_ID,
      prompt: 'run the demo task',
      sessionId: 'budget-1',
      budget: { idleTimeoutMs: 5_000 },
    });

    expect(outcome.status).toBe('delegated');
    // The session was released from supervision when the delegation settled.
    expect(supervisor.listExecutions()).toEqual([]);
  });

  it('routes the user cancellation through the port: event + isolation release', async () => {
    const { supervisor, events, isolationReleases, tool, setCancelled } = makeRuntime('completed');
    const promise = tool.delegate({
      capabilityId: CAPABILITY_ID,
      prompt: 'long-running task',
      sessionId: 'budget-2',
      budget: { idleTimeoutMs: 5_000 },
    });

    await delay(10);
    const [executionId] = supervisor.listExecutions();
    expect(executionId).toBeDefined();
    expect(tool.cancelDelegation({ executionId: executionId ?? '', reason: 'user pressed stop' })).toBe(true);
    setCancelled();

    const outcome = await promise;
    expect(outcome.status).toBe('blocked');
    expect(events.some((event) => event.type === 'agent.budget.cancelled')).toBe(true);
    expect(isolationReleases).toContain(AGENT_ID);
  });

  it('emits stall_detected through the public seam (adapter-originated)', () => {
    const { events, tool } = makeRuntime('completed');
    tool.emitBudgetEvent({
      type: 'agent.budget.stall_detected',
      executionId: 'iso-1',
      agentId: AGENT_ID,
      detail: 'output silent beyond the 300ms idle budget',
    });
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('agent.budget.stall_detected');
  });

  it('runs unsupervised when no budget is declared (zero friction by default)', async () => {
    const { supervisor, tool } = makeRuntime('completed');
    const outcome = await tool.delegate({
      capabilityId: CAPABILITY_ID,
      prompt: 'quick task',
      sessionId: 'budget-3',
    });

    expect(outcome.status).toBe('delegated');
    expect(supervisor.listExecutions()).toEqual([]);
  });
});
