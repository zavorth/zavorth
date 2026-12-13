import { ProviderFactory } from '../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import type { ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import { AgentRunLlmRequestBuilder } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRequestBuilder.js';
import { AgentRunLlmRuntimeExecutor } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRuntimeExecutor.js';
import { AgentRunNativeToolLoopService } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunNativeToolLoopService.js';
import { LlmRuntimeService } from '../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { RuntimeRouteResolver, type RuntimeRouteResolverDeps } from '../../../src/domain/providers/infrastructure/llm/RuntimeRouteResolver.js';
import { CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION } from '../../../src/contracts/runtime/model/CanonicalModelRuntime.js';
import { type ResolvedModelRoute } from '../../../src/contracts/runtime/model/ResolvedModelRoute.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
} from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('AgentRunNativeToolLoopService Phase 4 (official loop unification)', () => {
  it('returns a normalized turn state for a chat without tools (no rounds, no receipts)', async () => {
    const llmRuntime = {
      chatDetailed: jest.fn(async () => runtimeResult('Plain answer.', [], 'stop')),
    };
    const service = buildService({ llmRuntime });

    const result = await service.run({
      messages: [{ role: 'user', content: 'hi' }],
      initialResult: runtimeResult('Plain answer.', [], 'stop'),
      tools: [],
      options: {},
      run: run(),
      request: request('hi'),
    });

    expect(result.roundReceipts).toEqual([]);
    expect(result.turnState).toEqual(expect.objectContaining({
      contractVersion: 'agent-turn-state/v1',
      rounds: 0,
      executed: 0,
      nativeExecuted: 0,
      emulatedExecuted: 0,
      approvalDeferred: false,
      aborted: false,
    }));
  });

  it('emits one receipt per governed round and advances to the next round after a tool result', async () => {
    const llmRuntime = {
      chatDetailed: jest.fn().mockResolvedValue(runtimeResult('Final answer with tool evidence.', [], 'stop')),
    };
    const executeTool = jest.fn(async () => 'README content');
    const service = buildService({
      llmRuntime,
      toolRuntime: fixtureToolRuntime([tool('read_file')], executeTool),
    });

    const result = await service.run({
      messages: [{ role: 'user', content: 'read README' }],
      initialResult: runtimeResult('', [{ id: 'call-1', name: 'read_file', arguments: { filePath: 'README.md' } }], 'tool_calls'),
      tools: [tool('read_file')],
      options: {},
      run: run(),
      request: request('read README'),
    });

    expect(llmRuntime.chatDetailed).toHaveBeenCalledTimes(1);
    const recallMessages = (llmRuntime.chatDetailed as jest.Mock).mock.calls[0]![0] as Array<{ role: string; content: string }>;
    expect(recallMessages.some((message) => message.role === 'tool' && message.content.includes('README content'))).toBe(true);
    expect(result.roundReceipts).toHaveLength(1);
    expect(result.roundReceipts[0]).toEqual(expect.objectContaining({
      round: 1,
      source: 'declared',
      calls: [expect.objectContaining({
        toolCallId: 'call-1',
        name: 'read_file',
        status: 'executed',
        repaired: false,
        durationMs: expect.any(Number),
      })],
    }));
    expect(result.turnState).toEqual(expect.objectContaining({
      rounds: 1,
      executed: 1,
      nativeExecuted: 1,
      emulatedExecuted: 0,
      approvalDeferred: false,
    }));
  });

  it('marks emulated rounds and keeps native/emulated execution metrics apart', async () => {
    const llmRuntime = {
      chatDetailed: jest.fn().mockResolvedValue(runtimeResult('Final after the emulated call.', [], 'stop')),
    };
    const executeTool = jest.fn(async () => 'README content');
    const service = buildService({
      llmRuntime,
      toolRuntime: fixtureToolRuntime([tool('read_file')], executeTool),
    });

    const result = await service.run({
      messages: [{ role: 'user', content: 'read README' }],
      initialResult: runtimeResult(
        'Calling via text: {"tool":"read_file","arguments":{"filePath":"README.md"}}',
        [],
        'stop',
      ),
      tools: [tool('read_file')],
      options: {},
      run: run(),
      request: request('read README'),
    });

    expect(result.roundReceipts[0]!.source).toBe('emulated');
    expect(result.roundReceipts[0]!.calls[0]).toEqual(expect.objectContaining({
      name: 'read_file',
      status: 'executed',
    }));
    expect(result.turnState).toEqual(expect.objectContaining({
      executed: 1,
      emulatedExtracted: 1,
      emulatedExecuted: 1,
      nativeExecuted: 0,
    }));
  });

  it('records unknown-tool outcomes in the round receipt', async () => {
    const llmRuntime = {
      chatDetailed: jest.fn(async () => runtimeResult('Final.', [], 'stop')),
    };
    const executeTool = jest.fn(async () => 'unused');
    const service = buildService({
      llmRuntime,
      toolRuntime: fixtureToolRuntime([tool('read_file')], executeTool),
    });

    const result = await service.run({
      messages: [{ role: 'user', content: 'do thing' }],
      initialResult: runtimeResult('', [{ id: 'call-x', name: 'not_exposed', arguments: {} }], 'tool_calls'),
      tools: [tool('read_file')],
      options: {},
      run: run(),
      request: request('do thing'),
    });

    expect(result.roundReceipts[0]!.calls[0]).toEqual(expect.objectContaining({
      name: 'not_exposed',
      status: 'unknown_tool',
    }));
    expect(result.turnState).toEqual(expect.objectContaining({ denied: 1, executed: 0 }));
    expect(executeTool).not.toHaveBeenCalled();
  });

  it('flags the turn state as aborted and stops before further rounds on cancellation', async () => {
    const controller = new AbortController();
    const llmRuntime = {
      chatDetailed: jest.fn(async () => runtimeResult('unused', [], 'stop')),
    };
    const executeTool = jest.fn(async () => {
      controller.abort();
      return 'partial result';
    });
    const service = buildService({
      llmRuntime,
      toolRuntime: fixtureToolRuntime([tool('read_file')], executeTool),
    });

    const result = await service.run({
      messages: [{ role: 'user', content: 'read README' }],
      initialResult: runtimeResult('', [{ id: 'call-1', name: 'read_file', arguments: { filePath: 'README.md' } }], 'tool_calls'),
      tools: [tool('read_file')],
      options: { signal: controller.signal },
      run: run(),
      request: request('read README'),
    });

    expect(result.turnState.aborted).toBe(true);
    expect(result.turnState.executed).toBe(1);
    expect(llmRuntime.chatDetailed).not.toHaveBeenCalled();
  });

  it('stops at the configured max rounds and reports the budget', async () => {
    const llmRuntime = {
      chatDetailed: jest.fn(async () => runtimeResult('', [{ id: 'loop', name: 'read_file', arguments: { filePath: 'x' } }], 'tool_calls')),
    };
    const executeTool = jest.fn(async () => 'result');
    const service = buildService({
      llmRuntime,
      toolRuntime: fixtureToolRuntime([tool('read_file')], executeTool),
    });
    const limitedRequest = request('loop forever');
    (limitedRequest as unknown as { metadata: Record<string, unknown> }).metadata = { nativeToolMaxRounds: 6 };

    const result = await service.run({
      messages: [{ role: 'user', content: 'loop' }],
      initialResult: runtimeResult('', [{ id: 'loop-0', name: 'read_file', arguments: { filePath: 'x' } }], 'tool_calls'),
      tools: [tool('read_file')],
      options: {},
      run: run(),
      request: limitedRequest,
    });

    expect(result.turnState.rounds).toBe(6);
    expect(result.turnState.maxRounds).toBe(6);
    expect(result.roundReceipts).toHaveLength(6);
    expect(llmRuntime.chatDetailed).toHaveBeenCalledTimes(6);
  });

  it('passes an empty provider response through without inventing rounds', async () => {
    const llmRuntime = {
      chatDetailed: jest.fn(async () => runtimeResult('', [], 'stop')),
    };
    const service = buildService({
      llmRuntime,
      toolRuntime: fixtureToolRuntime([tool('read_file')], jest.fn(async () => 'unused')),
    });

    const result = await service.run({
      messages: [{ role: 'user', content: 'hello' }],
      initialResult: runtimeResult('', [], 'stop'),
      tools: [tool('read_file')],
      options: {},
      run: run(),
      request: request('hello'),
    });

    expect(result.turnState.rounds).toBe(0);
    expect(result.roundReceipts).toEqual([]);
    expect(llmRuntime.chatDetailed).not.toHaveBeenCalled();
  });

  it('keeps failure and recovery visible in the round receipt', async () => {
    const llmRuntime = {
      chatDetailed: jest.fn(async () => runtimeResult('Recovered final.', [], 'stop')),
    };
    const executeTool = jest.fn()
      .mockRejectedValueOnce(new Error('timeout while reading file'))
      .mockResolvedValueOnce('README content after retry');
    const service = buildService({
      llmRuntime,
      toolRuntime: fixtureToolRuntime([tool('read_file')], executeTool),
    });

    const result = await service.run({
      messages: [{ role: 'user', content: 'read README' }],
      initialResult: runtimeResult('', [{ id: 'call-1', name: 'read_file', arguments: { filePath: 'README.md' } }], 'tool_calls'),
      tools: [tool('read_file')],
      options: {},
      run: run(),
      request: request('read README'),
    });

    expect(result.roundReceipts[0]!.calls[0]).toEqual(expect.objectContaining({
      status: 'executed',
      durationMs: expect.any(Number),
    }));
    expect(result.turnState).toEqual(expect.objectContaining({
      retriedToolCalls: 1,
      successfulRetries: 1,
      failed: 0,
    }));
  });
});

describe('AgentRunLlmRuntimeExecutor Phase 4 (canonical runtime consumption)', () => {
  it('surfaces the canonical contract version and resolved route when the runtime is canonical', async () => {
    const route = canonicalRouteFixture();
    const llmRuntime = {
      chatDetailed: jest.fn(async () => runtimeResult('Canonical answer.', [], 'stop')),
      contractVersion: CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION,
      resolveRoute: jest.fn(() => route),
    };
    const executor = new AgentRunLlmRuntimeExecutor({ llmRuntime: llmRuntime as never });

    const result = await executor.executeIfAvailable(run(), request('hello'));

    expect(result).toBeTruthy();
    const metadata = result!.metadata as { canonicalModelRuntime?: { contractVersion: string; route: ResolvedModelRoute }; agentTurnState?: { contractVersion: string } };
    expect(metadata.canonicalModelRuntime?.contractVersion).toBe(CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION);
    expect(metadata.canonicalModelRuntime?.route.providerId).toBe('openrouter');
    expect(JSON.stringify(metadata.canonicalModelRuntime)).not.toContain('secret-openrouter-value');
    expect(metadata.agentTurnState?.contractVersion).toBe('agent-turn-state/v1');
  });

  it('omits canonical metadata when the runtime is not canonical-shaped', async () => {
    const llmRuntime = {
      chatDetailed: jest.fn(async () => runtimeResult('Legacy answer.', [], 'stop')),
    };
    const executor = new AgentRunLlmRuntimeExecutor({ llmRuntime: llmRuntime as never });

    const result = await executor.executeIfAvailable(run(), request('hello'));

    const metadata = result!.metadata as Record<string, unknown>;
    expect(metadata.canonicalModelRuntime).toBeUndefined();
    expect(metadata.agentTurnState).toEqual(expect.objectContaining({ contractVersion: 'agent-turn-state/v1' }));
  });

  it('consumes the real canonical LlmRuntimeService end to end without leaking credentials', async () => {
    const chat = jest.fn().mockResolvedValue({ content: 'canonical loop answer', toolCalls: [], finishReason: 'stop' });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    const runtime = new LlmRuntimeService('openrouter', {
      routeResolver: new RuntimeRouteResolver(canonicalResolverDeps('openrouter')),
    });
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    const executor = new AgentRunLlmRuntimeExecutor({ llmRuntime: runtime });

    const result = await executor.executeIfAvailable(run(), request('hello'));

    expect(result?.status).toBe('completed');
    const metadata = result!.metadata as {
      canonicalModelRuntime?: { contractVersion: string; route: { providerId: string; credentialRef: string } };
      agentTurnState?: { rounds: number };
    };
    expect(metadata.canonicalModelRuntime?.contractVersion).toBe(CANONICAL_MODEL_RUNTIME_CONTRACT_VERSION);
    expect(metadata.canonicalModelRuntime?.route.providerId).toBe('openrouter');
    expect(metadata.canonicalModelRuntime?.route.credentialRef).toBe('env:OPENROUTER_API_KEY');
    expect(JSON.stringify(metadata.canonicalModelRuntime)).not.toContain('secret-openrouter-value');
    expect(metadata.agentTurnState?.rounds).toBe(0);
  });
});

function canonicalRouteFixture(): ResolvedModelRoute {
  return {
    providerId: 'openrouter',
    modelId: 'openrouter-default-model',
    protocol: 'openai_compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    credentialRef: 'env:OPENROUTER_API_KEY',
    toolCalling: 'unknown',
    streaming: 'adapted',
    structuredOutput: 'unsupported',
    capabilities: { chat: true, tools: false, structuredOutput: false, streaming: true, vision: false, reasoning: false, promptCaching: false },
    routeReceiptId: 'route-receipt-phase4',
    contractVersion: 'resolved-model-route/v1',
  };
}

function canonicalResolverDeps(preferredProviderName: string): RuntimeRouteResolverDeps {
  return {
    preferredProviderName: () => preferredProviderName,
    normalizeProviderName: (name) => name.toLowerCase().trim(),
    resolveRuntimeTarget: (providerId) => ({
      providerName: providerId,
      runtimeSupported: true,
      adapterKind: 'openai_compatible',
      baseUrl: `https://api.${providerId}.test/v1`,
      modelName: `${providerId}-default-model`,
      apiKey: `secret-${providerId}-value`,
    }),
    resolveDefaultModel: (providerId) => `${providerId}-default-model`,
    resolveSelection: () => ({ providerId: preferredProviderName, modelId: null }),
    lookupModelDefinition: () => null,
    lookupRegisteredProvider: (providerId) => ({
      id: providerId,
      name: providerId,
      category: 'aggregator',
      envKey: `${providerId.toUpperCase()}_API_KEY`,
      protocol: 'openai_compatible',
      runtimeSupported: true,
      custom: false,
      apiKeyEnv: `${providerId.toUpperCase()}_API_KEY`,
      baseUrl: `https://api.${providerId}.test/v1`,
    }),
  };
}

function buildService(runtime: { llmRuntime: unknown; toolRuntime: unknown }): AgentRunNativeToolLoopService {
  return new AgentRunNativeToolLoopService({
    llmRuntime: runtime.llmRuntime,
    toolRuntime: runtime.toolRuntime,
    requestBuilder: new AgentRunLlmRequestBuilder({
      hallucinationInstruction: () => '',
    }),
    mutationPlaneService: null,
    speculativeAutonomyService: null,
    canvasSessionService: null,
    terminalBackendsService: null,
  });
}

function fixtureToolRuntime(tools: ToolDefinition[], executeTool: jest.Mock) {
  return {
    getToolDefinitions: () => tools,
    hasTool: (name: string) => tools.some((entry) => entry.name === name),
    isAvailable: () => true,
    executeTool,
  };
}

function tool(name: string, description = name): ToolDefinition {
  return {
    name,
    description,
    parameters: { type: 'object', properties: {} },
  };
}

function runtimeResult(content: string, toolCalls: Array<Record<string, unknown>>, finishReason: string): unknown {
  return {
    providerName: 'openrouter',
    modelName: 'openrouter-default-model',
    route: { providerName: 'openrouter', fallbackUsed: false },
    response: { content, toolCalls, finishReason },
  };
}

function request(text: string): UniversalAgentRequest {
  return {
    userId: 'user-1',
    channel: 'cli',
    text,
    requestedTools: [],
  };
}

function run(overrides: Partial<UniversalAgentRun> = {}): UniversalAgentRun {
  return {
    id: 'run-phase4',
    traceId: 'trace-phase4',
    requestId: 'request-phase4',
    sessionId: 'session-phase4',
    userId: 'user-1',
    channel: 'cli',
    title: 'Phase 4 unification',
    input: 'Phase 4 unification',
    status: 'running',
    createdAt: '2026-05-31T00:00:00.000Z',
    updatedAt: '2026-05-31T00:00:00.000Z',
    summary: '',
    events: [],
    toolExposure: { mode: 'safe', summary: 'Tools exposed.', tools: [] },
    replyPorts: [],
    modelProfile: { providerLabel: 'test', modelLabel: 'test', routingPolicy: 'direct' },
    approvals: [],
    artifacts: [],
    memorySignals: [],
    metadata: {},
    ...overrides,
  };
}
