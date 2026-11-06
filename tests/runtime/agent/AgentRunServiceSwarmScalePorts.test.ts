import { AgentRunService } from '../../../src/domain/execution/infrastructure/agent/AgentRunService.js';
import { type UniversalAgentLlmRuntime } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRuntimeExecutor.js';
import { type UniversalAgentToolRuntime } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunToolRuntimeHandsExecutor.js';
import { type LlmRuntimeResult } from '../../../src/domain/providers/infrastructure/llm/runtime-service/LlmRuntimeContracts.js';

const PLANNER_LANE_JSON = JSON.stringify({
  lanes: [
    {
      lane: 'researcher',
      title: 'Research',
      instruction: 'Research the objective and report findings.',
    },
  ],
});

function createStubLlmResult(content: string): LlmRuntimeResult {
  return {
    providerName: 'stub-provider',
    modelName: 'stub-model',
    response: {
      content,
      toolCalls: [],
      finishReason: 'stop',
    },
    route: {
      source: 'LlmRuntimeService',
      requestedProviderName: 'stub-provider',
      primaryProviderName: 'stub-provider',
      providerName: 'stub-provider',
      modelName: 'stub-model',
      fallbackAllowed: false,
      fallbackUsed: false,
      providerChain: ['stub-provider'],
      attempts: [],
      request: { messageCount: 2, toolCount: 0, inputChars: 128 },
    },
  };
}

describe('AgentRunService swarm scale runtime ports', () => {
  it('routes the default swarm scale plane through the adapted canonical runtimes', async () => {
    const chatCalls: Array<{ surface: string | null; messageCount: number; toolCount: number }> = [];
    const executedTools: Array<{ toolName: string; args: unknown }> = [];
    const llmRuntime: UniversalAgentLlmRuntime = {
      chatDetailed: async (messages, tools, options) => {
        chatCalls.push({
          surface: options?.telemetry?.surface ?? null,
          messageCount: messages.length,
          toolCount: tools?.length ?? 0,
        });
        return createStubLlmResult(chatCalls.length === 1 ? PLANNER_LANE_JSON : 'Worker finished the isolated task.');
      },
    };
    const toolRuntime: UniversalAgentToolRuntime = {
      executeTool: async (toolName, args) => {
        executedTools.push({ toolName, args });
        return 'tool output';
      },
      // getToolDefinitions intentionally omitted: the adapter must normalize it to [].
    };

    const service = new AgentRunService({ llmRuntime, toolRuntime });
    const swarmScalePlane = service.swarmScalePlaneService;
    expect(swarmScalePlane).not.toBeNull();

    const snapshot = await swarmScalePlane!.launch({
      objective: 'Verify the typed swarm scale runtime ports end to end.',
      desiredAgents: 1,
      maxAgents: 2,
      maxSteps: 20,
      persistState: false,
    });

    expect(snapshot.status).toBe('completed');
    expect(snapshot.planner.mode).toBe('llm');
    expect(snapshot.metrics.completedAgents).toBe(1);
    expect(chatCalls.length).toBe(2);
    expect(chatCalls[0].surface).toBe('swarm-scale-plane');
    expect(executedTools).toEqual([]);
  });

  it('defaults the swarm scale plane to null ports when no runtimes are provided', async () => {
    const service = new AgentRunService({});
    const swarmScalePlane = service.swarmScalePlaneService;
    expect(swarmScalePlane).not.toBeNull();

    const snapshot = await swarmScalePlane!.launch({
      objective: 'Heuristic planning must not require an LLM runtime.',
      desiredAgents: 1,
      maxAgents: 2,
      maxSteps: 20,
      persistState: false,
    });

    expect(snapshot.status).toBe('completed');
    expect(snapshot.planner.mode).toBe('heuristic');
    expect(snapshot.metrics.completedAgents).toBe(1);
  });
});
