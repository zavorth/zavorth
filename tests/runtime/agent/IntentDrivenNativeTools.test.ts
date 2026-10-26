import { AgentRunNativeToolLoopService } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunNativeToolLoopService.js';
import { AgentRunLlmRequestBuilder } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRequestBuilder.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
} from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';
import type { ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

function tool(name: string): ToolDefinition {
  return { name, description: name, parameters: { type: 'object', properties: {} } };
}

function fixtureToolRuntime(tools: ToolDefinition[]) {
  return {
    getToolDefinitions: () => tools,
    hasTool: (name: string) => tools.some((entry) => entry.name === name),
    isAvailable: () => true,
    executeTool: jest.fn(),
  };
}

function buildService(): AgentRunNativeToolLoopService {
  return new AgentRunNativeToolLoopService({
    llmRuntime: null,
    toolRuntime: fixtureToolRuntime([tool('read_file'), tool('zavorth_delegate'), tool('agent_manager')]),
    requestBuilder: new AgentRunLlmRequestBuilder({ hallucinationInstruction: () => '' }),
    mutationPlaneService: null,
    speculativeAutonomyService: null,
    canvasSessionService: null,
    terminalBackendsService: null,
  });
}

function runWithDiscovery(): UniversalAgentRun {
  return {
    id: 'run-intent',
    traceId: 'trace-intent',
    requestId: 'request-intent',
    sessionId: 'session-intent',
    userId: 'user-1',
    channel: 'cli',
    title: 'call external agent',
    input: 'call external agent',
    status: 'running',
    createdAt: '2026-05-21T00:00:00.000Z',
    updatedAt: '2026-05-21T00:00:00.000Z',
    summary: '',
    events: [],
    toolExposure: { mode: 'safe', summary: '', tools: [] },
    replyPorts: [],
    modelProfile: { providerLabel: 'test', modelLabel: 'test-model', routingPolicy: 'direct' },
    approvals: [],
    artifacts: [],
    memorySignals: [],
    metadata: {
      profileBundle: {
        runtimePolicyBundle: {
          profileId: 'personal',
          checksum: 'test-checksum',
          approvalMode: 'risk-based',
          allow: ['read_file'],
          deny: [],
          requireApproval: [],
        },
      },
      naturalCapabilityDiscovery: {
        recommendedToolNames: ['zavorth_delegate'],
        recommendations: [{ toolIds: ['zavorth_delegate'] }],
        toolHintProfile: { recommendedToolNames: ['zavorth_delegate'] },
      },
    },
  };
}

function request(): UniversalAgentRequest {
  return { userId: 'user-1', channel: 'cli', text: 'call external agent', requestedTools: [] };
}

describe('intent-driven native tool resolution', () => {
  it('exposes discovery-recommended tools despite a restrictive profile allow-list', () => {
    const service = buildService();
    const names = service.resolveNativeTools(runWithDiscovery(), request()).map((tool) => tool.name);
    expect(names).toContain('zavorth_delegate');
  });

  it('keeps non-recommended tools out of the intent path', () => {
    const service = buildService();
    const run = runWithDiscovery();
    (run.metadata as Record<string, unknown>).naturalCapabilityDiscovery = {
      recommendedToolNames: ['read_file'],
      recommendations: [],
      toolHintProfile: {},
    };
    const names = service.resolveNativeTools(run, request()).map((tool) => tool.name);
    expect(names).toContain('read_file');
    expect(names).not.toContain('agent_manager');
  });

  it('keeps posture-denied tools hidden even with intent', () => {
    const service = buildService();
    const run = runWithDiscovery();
    const bundle = (run.metadata as Record<string, unknown>).profileBundle as Record<string, unknown>;
    (bundle.runtimePolicyBundle as Record<string, unknown>).deny = ['zavorth_delegate'];
    const names = service.resolveNativeTools(run, request()).map((tool) => tool.name);
    expect(names).not.toContain('zavorth_delegate');
  });
});
