import { AgentRunLlmRequestBuilder } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRequestBuilder.js';
import { AgentRunNativeToolLoopService } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunNativeToolLoopService.js';
import type { ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
} from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

describe('AgentRunNativeToolLoopService advanced harness', () => {
  it('repairs provider tool-call shape and retries transient safe observation failures', async () => {
    const llmRuntime = {
      chatDetailed: jest.fn(async () => runtimeResult('Final with repaired tool evidence.', [], 'stop')),
    };
    const executeTool = jest.fn()
      .mockRejectedValueOnce(new Error('timeout while reading file'))
      .mockResolvedValueOnce('README content after retry');
    const service = buildService({
      llmRuntime,
      toolRuntime: {
        getToolDefinitions: () => [tool('read_file')],
        hasTool: (name: string) => name === 'read_file',
        isAvailable: () => true,
        executeTool,
      },
    });

    const result = await service.run({
      messages: [{ role: 'user', content: 'read README' }],
      initialResult: runtimeResult('', [{
        id: 'call-1',
        name: 'read file',
        arguments: '{"filePath":"README.md"}' as unknown as Record<string, unknown>,
      }], 'tool_calls'),
      tools: [tool('read_file')],
      options: {},
      run: run(),
      request: request('read README'),
    });

    expect(executeTool).toHaveBeenCalledTimes(2);
    expect(executeTool).toHaveBeenLastCalledWith('read_file', expect.objectContaining({
      filePath: 'README.md',
      metadata: expect.objectContaining({
        runId: 'run-native-tool-loop-advanced',
        sourceSurface: 'agent-native-tool-loop',
        toolCallId: 'call-1',
      }),
    }), expect.objectContaining({
      idempotencyKey: 'run-native-tool-loop-advanced:call-1',
      attempt: 2,
    }));
    expect(executeTool.mock.calls[0][2]).toEqual(expect.objectContaining({
      idempotencyKey: 'run-native-tool-loop-advanced:call-1',
      attempt: 1,
    }));
    expect(result.stats).toEqual(expect.objectContaining({
      requested: 1,
      executed: 1,
      repairedToolCalls: 1,
      retriedToolCalls: 1,
      successfulRetries: 1,
    }));
  });

  it('does not retry a tool effect after durable authority is lost', async () => {
    const llmRuntime = {
      chatDetailed: jest.fn(async () => runtimeResult('Must not be reached.', [], 'stop')),
    };
    const executeTool = jest.fn().mockRejectedValue(new Error('timeout while reading file'));
    const authority = {
      revalidate: jest.fn()
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(false),
    };
    const service = buildService({
      llmRuntime,
      toolRuntime: {
        getToolDefinitions: () => [tool('read_file')],
        hasTool: (name: string) => name === 'read_file',
        isAvailable: () => true,
        executeTool,
      },
    });

    await expect(service.run({
      messages: [{ role: 'user', content: 'read the file' }],
      initialResult: runtimeResult('', [{
        id: 'call-authority-loss',
        name: 'read_file',
        arguments: { filePath: 'result.txt' },
      }], 'tool_calls'),
      tools: [tool('read_file')],
      options: {},
      run: run(),
      request: request('read the file'),
      authority,
    })).rejects.toMatchObject({ name: 'AbortError' });

    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(authority.revalidate).toHaveBeenCalledTimes(2);
    expect(llmRuntime.chatDetailed).not.toHaveBeenCalled();
  });

  it('uses the compact tool catalog to materialize a hidden safe tool for the next round', async () => {
    const tools = [
      ...Array.from({ length: 14 }, (_, index) => tool(`catalog_item_${index}`, `Catalog filler ${index}`)),
      tool('memory.read', 'Read long-term memory.'),
    ];
    const llmRuntime = {
      chatDetailed: jest.fn()
        .mockResolvedValueOnce(runtimeResult('', [{
          id: 'call-memory',
          name: 'memory.read',
          arguments: { query: 'long-term memory' },
        }], 'tool_calls'))
        .mockResolvedValueOnce(runtimeResult('Final answer from memory.', [], 'stop')),
    };
    const executeTool = jest.fn(async (name: string) => `${name} result`);
    const toolRuntime = {
      getToolDefinitions: () => tools,
      hasTool: (name: string) => tools.some((entry) => entry.name === name),
      isAvailable: () => true,
      executeTool,
    };
    const service = buildService({ llmRuntime, toolRuntime });
    const activeRun = run({
      toolExposure: {
        mode: 'safe',
        summary: 'test',
        tools: tools.map((entry) => ({
          id: entry.name,
          label: entry.name,
          risk: 'safe' as const,
          requiresApproval: false,
        })),
      },
    });
    const activeRequest = request('inspect the project');
    const exposedTools = service.resolveNativeTools(activeRun, activeRequest);

    expect(exposedTools.map((entry) => entry.name)).toContain('zavorth_tool_catalog');
    expect(exposedTools.map((entry) => entry.name)).not.toContain('memory.read');

    const result = await service.run({
      messages: [{ role: 'user', content: activeRequest.text }],
      initialResult: runtimeResult('', [{
        id: 'call-catalog',
        name: 'zavorth_tool_catalog',
        arguments: { operation: 'search', query: 'long-term memory', limit: 1 },
      }], 'tool_calls'),
      tools: exposedTools,
      options: {},
      run: activeRun,
      request: activeRequest,
    });

    expect(executeTool).toHaveBeenCalledWith('memory.read', expect.objectContaining({ query: 'long-term memory' }), expect.objectContaining({ idempotencyKey: expect.any(String), attempt: 1 }));
    expect(result.stats).toEqual(expect.objectContaining({
      catalogSearches: 1,
      catalogMaterializedTools: 1,
      executed: 1,
    }));
  });

  it('materializes tools activated via activate_capabilities for the next native round', async () => {
    const tools = [
      tool('activate_capabilities', 'Dynamically discover and activate tools mid-turn.'),
      ...Array.from({ length: 14 }, (_, index) => tool(`catalog_item_${index}`, `Catalog filler ${index}`)),
      tool('memory.read', 'Read long-term memory.'),
    ];
    const llmRuntime = {
      chatDetailed: jest.fn()
        .mockResolvedValueOnce(runtimeResult('', [{
          id: 'call-memory-activated',
          name: 'memory.read',
          arguments: { query: 'long-term memory' },
        }], 'tool_calls'))
        .mockResolvedValueOnce(runtimeResult('Final answer from activated memory.', [], 'stop')),
    };
    const executeTool = jest.fn(async (name: string) => `${name} result`);
    const toolRuntime = {
      getToolDefinitions: () => tools,
      hasTool: (name: string) => tools.some((entry) => entry.name === name),
      isAvailable: () => true,
      executeTool,
    };
    const service = buildService({ llmRuntime, toolRuntime });
    const activeRun = run({
      toolExposure: {
        mode: 'safe',
        summary: 'test',
        tools: tools.map((entry) => ({
          id: entry.name,
          label: entry.name,
          risk: 'safe' as const,
          requiresApproval: false,
        })),
      },
    });
    const activeRequest = request('inspect the project');
    const exposedTools = service.resolveNativeTools(activeRun, activeRequest);

    // The registered meta-tool is exposed per-turn (always-safe set) while the
    // governed memory tool stays hidden behind the exposure cap.
    expect(exposedTools.map((entry) => entry.name)).toContain('activate_capabilities');
    expect(exposedTools.map((entry) => entry.name)).not.toContain('memory.read');

    const result = await service.run({
      messages: [{ role: 'user', content: activeRequest.text }],
      initialResult: runtimeResult('', [{
        id: 'call-activate',
        name: 'activate_capabilities',
        arguments: { query: 'long-term memory', limit: 1 },
      }], 'tool_calls'),
      tools: exposedTools,
      options: {},
      run: activeRun,
      request: activeRequest,
    });

    // The activated tool became callable in the very next native round.
    expect(executeTool).toHaveBeenCalledWith('memory.read', expect.objectContaining({ query: 'long-term memory' }), expect.objectContaining({ idempotencyKey: expect.any(String), attempt: 1 }));
    expect(result.stats).toEqual(expect.objectContaining({
      catalogSearches: 1,
      catalogMaterializedTools: 1,
      executed: 1,
    }));
  });

  it('recovers once from provider stop reasons that indicate truncation', async () => {
    const llmRuntime = {
      chatDetailed: jest.fn(async () => runtimeResult('Recovered continuation.', [], 'stop')),
    };
    const service = buildService({
      llmRuntime,
      toolRuntime: {
        getToolDefinitions: () => [tool('read_file')],
        hasTool: (name: string) => name === 'read_file',
        isAvailable: () => true,
        executeTool: jest.fn(async () => 'unused'),
      },
    });

    const result = await service.run({
      messages: [{ role: 'user', content: 'continue if truncated' }],
      initialResult: runtimeResult('Partial', [], 'length'),
      tools: [tool('read_file')],
      options: {},
      run: run(),
      request: request('continue if truncated'),
    });

    expect(llmRuntime.chatDetailed).toHaveBeenCalledTimes(1);
    expect(result.result.response.content).toBe('Recovered continuation.');
    expect(result.stats.stopReasonRecoveries).toBe(1);
  });

  it('compacts over-budget tool-loop history via ContextCompactionService before the next turn', async () => {
    const bulky = 'x'.repeat(8_000);
    const messages = [
      { role: 'system' as const, content: 'You are Zavorth.' },
      { role: 'user' as const, content: 'audit the repo deeply' },
      {
        role: 'assistant' as const,
        content: 'calling tools',
        toolCalls: [{ id: 'call-read', name: 'read_file', arguments: { filePath: 'README.md' } }],
      },
      {
        role: 'tool' as const,
        content: bulky,
        toolName: 'read_file',
        toolCallId: 'call-read',
      },
      { role: 'user' as const, content: 'continue' },
      {
        role: 'assistant' as const,
        content: 'more tools',
        toolCalls: [{ id: 'call-list', name: 'list_directory', arguments: { path: '.' } }],
      },
      {
        role: 'tool' as const,
        content: bulky,
        toolName: 'list_directory',
        toolCallId: 'call-list',
      },
    ];
    const llmRuntime = {
      chatDetailed: jest.fn(async (nextMessages: Array<Record<string, unknown>>) => {
        expect(Array.isArray(nextMessages)).toBe(true);
        expect(nextMessages.length).toBeGreaterThan(0);
        return runtimeResult('Compact path answer.', [], 'stop');
      }),
    };
    const service = buildService({
      llmRuntime,
      toolRuntime: {
        getToolDefinitions: () => [tool('read_file'), tool('list_directory')],
        hasTool: (name: string) => name === 'read_file' || name === 'list_directory',
        isAvailable: () => true,
        executeTool: jest.fn(async (name: string) => `${name}-result-${bulky}`),
      },
    });

    const activeRun = run({
      metadata: {
        nativeToolContextChars: 6_000,
      },
    });
    const result = await service.run({
      messages: [...messages],
      initialResult: runtimeResult('', [{
        id: 'call-3',
        name: 'read_file',
        arguments: { filePath: 'package.json' },
      }], 'tool_calls'),
      tools: [tool('read_file'), tool('list_directory')],
      options: {},
      run: activeRun,
      request: {
        ...request('audit the repo deeply'),
        metadata: { nativeToolContextChars: 6_000 },
      },
    });

    expect(result.stats.compactions).toBeGreaterThanOrEqual(1);
    expect(result.result.response.content).toBe('Compact path answer.');
    expect(llmRuntime.chatDetailed).toHaveBeenCalled();
  });

  it('executes a declared custom tool whose name has no English verb instead of deferring it', async () => {
    const declaredTool: ToolDefinition = {
      name: 'frobnicate_widget',
      description: 'Frobnicate the widget bundle.',
      parameters: { type: 'object', properties: {} },
      metadata: {
        declarative: {
          category: 'widgets',
          requiredTrustLevel: 'read_only',
          tags: ['widget'],
          exposure: 'on-demand',
        },
      },
    };
    const llmRuntime = {
      chatDetailed: jest.fn(async () => runtimeResult('Done after frobnicate.', [], 'stop')),
    };
    const executeTool = jest.fn(async () => 'frobnicated');
    const service = buildService({
      llmRuntime,
      toolRuntime: {
        getToolDefinitions: () => [declaredTool],
        hasTool: (name: string) => name === 'frobnicate_widget',
        isAvailable: () => true,
        executeTool,
      },
    });

    const result = await service.run({
      messages: [{ role: 'user', content: 'frobnicate the widget' }],
      initialResult: runtimeResult('', [{
        id: 'call-frob',
        name: 'frobnicate_widget',
        arguments: {},
      }], 'tool_calls'),
      tools: [declaredTool],
      options: {},
      run: run(),
      request: request('frobnicate the widget'),
    });

    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(result.stats).toEqual(expect.objectContaining({
      requested: 1,
      executed: 1,
      sideEffectsDeferred: 0,
    }));
  });
});

function buildService(runtime: {
  llmRuntime: unknown;
  toolRuntime: unknown;
}): AgentRunNativeToolLoopService {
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

function tool(name: string, description = name): ToolDefinition {
  return {
    name,
    description,
    parameters: {
      type: 'object',
      properties: {},
    },
  };
}

function runtimeResult(content: string, toolCalls: Array<Record<string, unknown>>, finishReason: string): unknown {
  return {
    providerName: 'test-provider',
    modelName: 'test-model',
    route: { providerName: 'test-provider', fallbackUsed: false },
    response: {
      content,
      toolCalls,
      finishReason,
    },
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
    id: 'run-native-tool-loop-advanced',
    traceId: 'trace-1',
    requestId: 'request-1',
    sessionId: 'session-1',
    userId: 'user-1',
    channel: 'cli',
    title: 'Native tool loop advanced',
    input: 'Native tool loop advanced',
    status: 'running',
    createdAt: '2026-05-31T00:00:00.000Z',
    updatedAt: '2026-05-31T00:00:00.000Z',
    summary: '',
    events: [],
    toolExposure: {
      mode: 'safe',
      summary: 'Tools exposed.',
      tools: [],
    },
    replyPorts: [],
    modelProfile: {
      providerLabel: 'test',
      modelLabel: 'test',
      routingPolicy: 'direct',
    },
    approvals: [],
    artifacts: [],
    memorySignals: [],
    metadata: {},
    ...overrides,
  };
}
