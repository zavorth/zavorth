import { buildSupervisorGraph } from '../../../src/domain/execution/orchestrator/graph/SupervisorGraph.js';
import { EnsemblePersonaTaskRunner } from '../../../src/domain/execution/infrastructure/agent/roster/EnsemblePersonaTaskRunner.js';
import type { ChatMessage, LlmResponse, ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

const tool: ToolDefinition = {
  name: 'read_file',
  description: 'read a file',
  parameters: { type: 'object', properties: {} },
};

type ChatDouble = {
  chat: jest.Mock;
  chatDetailed?: jest.Mock;
  contractVersion?: string;
  instanceId?: string;
};

function nativeToolCallResponse(): LlmResponse {
  return {
    content: null,
    toolCalls: [{ id: 'tool-1', name: 'read_file', arguments: { path: 'README.md' } }],
    finishReason: 'tool_calls',
  };
}

function finalResponse(text: string): LlmResponse {
  return { content: text, toolCalls: [], finishReason: 'stop' };
}

describe('SupervisorGraph Phase 8 (canonical delegation + parent/child receipts)', () => {
  it('records parent/child receipts for a supervisor with a native tool call', async () => {
    const llmRuntime: ChatDouble = {
      chat: jest
        .fn()
        .mockResolvedValueOnce(nativeToolCallResponse())
        .mockResolvedValueOnce(finalResponse('Work complete.'))
        .mockResolvedValueOnce(finalResponse('APPROVED')),
      chatDetailed: jest.fn()
        .mockImplementation(async (messages: ChatMessage[], tools?: ToolDefinition[]) => ({
          providerName: 'openrouter',
          modelName: 'openrouter-default-model',
          route: { providerName: 'openrouter', fallbackUsed: false },
          response: tools && tools.length > 0 && llmRuntime.chat.mock.calls.length === 1
            ? nativeToolCallResponse()
            : finalResponse('Work complete.'),
        })),
      contractVersion: 'canonical-model-runtime/v1',
      instanceId: 'engine-8',
    };
    // Drive through chatDetailed: sequence = generator tool call, tool round, critic.
    llmRuntime.chatDetailed = jest.fn()
      .mockResolvedValueOnce({
        providerName: 'openrouter',
        modelName: 'openrouter-default-model',
        route: { providerName: 'openrouter', fallbackUsed: false },
        response: nativeToolCallResponse(),
      })
      .mockResolvedValueOnce({
        providerName: 'openrouter',
        modelName: 'openrouter-default-model',
        route: { providerName: 'openrouter', fallbackUsed: false },
        response: finalResponse('Work complete.'),
      })
      .mockResolvedValueOnce({
        providerName: 'openrouter',
        modelName: 'openrouter-default-model',
        route: { providerName: 'openrouter', fallbackUsed: false },
        response: finalResponse('APPROVED'),
      });

    const graph = buildSupervisorGraph({
      llmRuntime: llmRuntime as never,
      toolRuntime: {
        getToolDefinitions: () => [tool],
        executeTool: jest.fn(async () => 'file content'),
      },
      providerName: 'openrouter',
    });

    const result = await graph.invoke({ task_goal: 'analyze the README' });

    expect(result.status).toBe('approved');
    expect(result.modelCalls).toHaveLength(3);
    const [generator, toolRound, critic] = result.modelCalls!;
    expect(generator).toEqual(expect.objectContaining({
      callId: 'supervisor-call-1',
      parentCallId: null,
      step: 'generator',
      providerName: 'openrouter',
      modelName: 'openrouter-default-model',
      toolCallCount: 1,
      emulated: false,
    }));
    expect(toolRound).toEqual(expect.objectContaining({
      callId: 'supervisor-call-2',
      parentCallId: 'supervisor-call-1',
      step: 'tool-round',
    }));
    expect(critic).toEqual(expect.objectContaining({
      step: 'critic',
      providerName: 'openrouter',
    }));
    expect(result.engine).toEqual({ contractVersion: 'canonical-model-runtime/v1', instanceId: 'engine-8' });
  });

  it('handles emulated tool calls through the shared adapter and marks the receipt', async () => {
    const llmRuntime = {
      chat: jest
        .fn()
        .mockResolvedValueOnce({
          content: 'Let me check. {"tool":"read_file","arguments":{"path":"README.md"}}',
          toolCalls: [],
          finishReason: 'stop',
        })
        .mockResolvedValueOnce(finalResponse('Work complete.'))
        .mockResolvedValueOnce(finalResponse('APPROVED')),
    };
    const executeTool = jest.fn(async () => 'file content');
    const graph = buildSupervisorGraph({
      llmRuntime: llmRuntime as never,
      toolRuntime: {
        getToolDefinitions: () => [tool],
        executeTool,
      },
    });

    const result = await graph.invoke({ task_goal: 'analyze the README' });

    expect(result.status).toBe('approved');
    expect(executeTool).toHaveBeenCalledWith('read_file', expect.objectContaining({ path: 'README.md' }));
    const generator = result.modelCalls![0]!;
    expect(generator.emulated).toBe(true);
    expect(generator.toolCallCount).toBe(1);
    const toolRound = result.modelCalls![1]!;
    expect(toolRound.parentCallId).toBe(generator.callId);
    expect(toolRound.step).toBe('tool-round');
  });

  it('works with a narrow chat-only double and still records receipts (no silent divergence)', async () => {
    const llmRuntime = {
      chat: jest
        .fn()
        .mockResolvedValueOnce(finalResponse('Direct answer.'))
        .mockResolvedValueOnce(finalResponse('APPROVED')),
    };
    const graph = buildSupervisorGraph({ llmRuntime: llmRuntime as never });

    const result = await graph.invoke({ task_goal: 'answer directly' });

    expect(result.status).toBe('approved');
    expect(result.modelCalls).toHaveLength(2);
    expect(result.modelCalls![0]).toEqual(expect.objectContaining({
      step: 'generator',
      providerName: null,
      fallbackUsed: null,
    }));
    expect(result.engine).toBeNull();
  });

  it('carries a different pinned provider per invocation through the receipts', async () => {
    const llmRuntime = {
      chat: jest.fn()
        .mockResolvedValueOnce(finalResponse('Answer from pinned provider.'))
        .mockResolvedValueOnce(finalResponse('APPROVED')),
      chatDetailed: jest.fn()
        .mockResolvedValueOnce({
          providerName: 'deepseek',
          modelName: 'deepseek-chat',
          route: { providerName: 'deepseek', fallbackUsed: true },
          response: finalResponse('Answer from pinned provider.'),
        })
        .mockResolvedValueOnce({
          providerName: 'deepseek',
          modelName: 'deepseek-chat',
          route: { providerName: 'deepseek', fallbackUsed: false },
          response: finalResponse('APPROVED'),
        }),
    };
    const graph = buildSupervisorGraph({
      llmRuntime: llmRuntime as never,
      providerName: 'deepseek',
    });

    const result = await graph.invoke({ task_goal: 'answer' });

    expect(result.modelCalls!.every((call) => call.providerName === 'deepseek')).toBe(true);
    expect(result.modelCalls![0]!.fallbackUsed).toBe(true);
  });

  it('keeps parent/child call ids unique across multiple iterations', async () => {
    const llmRuntime = {
      chat: jest.fn()
        .mockResolvedValueOnce(nativeToolCallResponse())
        .mockResolvedValueOnce(finalResponse('Still not done.'))
        .mockResolvedValueOnce(finalResponse('Fix the ending.'))
        .mockResolvedValueOnce(nativeToolCallResponse())
        .mockResolvedValueOnce(finalResponse('Now complete.'))
        .mockResolvedValueOnce(finalResponse('APPROVED')),
    };
    const graph = buildSupervisorGraph({
      llmRuntime: llmRuntime as never,
      toolRuntime: {
        getToolDefinitions: () => [tool],
        executeTool: jest.fn(async () => 'file content'),
      },
      maxIterations: 3,
    });

    const result = await graph.invoke({ task_goal: 'long task' });

    const ids = result.modelCalls!.map((call) => call.callId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(result.modelCalls!.filter((call) => call.step === 'generator')).toHaveLength(2);
    expect(result.modelCalls!.filter((call) => call.step === 'tool-round')).toHaveLength(2);
    const generatorReceipts = result.modelCalls!.filter((call) => call.step === 'generator');
    const childReceipts = result.modelCalls!.filter((call) => call.step === 'tool-round');
    for (const child of childReceipts) {
      expect(generatorReceipts.some((parent) => parent.callId === child.parentCallId)).toBe(true);
    }
  });

  it('allows a subagent to run on a different provider through the canonical engine', async () => {
    const chatDetailed = jest.fn().mockResolvedValue({
      providerName: 'deepseek',
      modelName: 'deepseek-chat',
      route: { providerName: 'deepseek', fallbackUsed: false },
      response: { content: 'Subagent answer from deepseek.', toolCalls: [], finishReason: 'stop' },
    });
    const runner = new EnsemblePersonaTaskRunner(null, { chatDetailed } as never);
    const persona = { id: 'auditor', name: 'Auditor', systemPrompt: 'You audit.', isolationMode: 'direct' } as never;

    const result = await runner.runPersonaTask({
      persona,
      prompt: 'audit the module',
      providerName: 'deepseek',
      modelName: 'deepseek-chat',
    });

    expect(result.ok).toBe(true);
    expect(result.output).toBe('Subagent answer from deepseek.');
    expect(chatDetailed).toHaveBeenCalledWith(
      expect.any(Array),
      [],
      expect.objectContaining({ providerName: 'deepseek', modelName: 'deepseek-chat' }),
    );
  });

  it('keeps the subagent on the canonical default when no provider pin is given', async () => {
    const chatDetailed = jest.fn().mockResolvedValue({
      providerName: 'openrouter',
      modelName: null,
      route: { providerName: 'openrouter', fallbackUsed: false },
      response: { content: 'Default provider answer.', toolCalls: [], finishReason: 'stop' },
    });
    const runner = new EnsemblePersonaTaskRunner(null, { chatDetailed } as never);
    const persona = { id: 'planner', name: 'Planner', systemPrompt: 'You plan.', isolationMode: 'direct' } as never;

    const result = await runner.runPersonaTask({ persona, prompt: 'plan it' });

    expect(result.ok).toBe(true);
    expect(chatDetailed).toHaveBeenCalledWith(
      expect.any(Array),
      [],
      expect.not.objectContaining({ providerName: expect.anything() }),
    );
  });
});
