import { AgentRunLlmRuntimeExecutor } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRuntimeExecutor.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
} from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

type Structural<T> = { _brand?: T } & Record<string, unknown>;

function run(): UniversalAgentRun {
  return {
    id: 'run-progressive',
    sessionId: 'session-1',
    userId: 'operator-1',
    metadata: {},
    events: [],
    approvals: [],
    toolExposure: { tools: [] },
  } as unknown as UniversalAgentRun;
}

function request(): UniversalAgentRequest {
  return {
    id: 'req-progressive',
    text: 'mostre o status do deploy numa tela',
    channel: 'web',
    chatId: 'chat-1',
    sessionId: 'session-1',
  } as unknown as UniversalAgentRequest;
}

function route(): Structural<never> {
  return { providerId: 'openai', modelId: 'gpt-test', taskKey: 'code/refactor' };
}

type StreamHook = (event: Record<string, unknown>) => Promise<void> | void;

describe('AgentRunLlmRuntimeExecutor progressive widget painting', () => {
  it('paints the generated surface while the model streams its tool call', async () => {
    const streamed: Array<{ type: string; payload?: Record<string, unknown> }> = [];
    const llmRuntime = {
      chatDetailed: jest.fn(async (_messages: unknown, _tools: unknown, options: { stream?: { onEvent?: StreamHook } }) => {
        await options?.stream?.onEvent?.({
          type: 'tool_call_delta',
          toolCallDelta: {
            index: 0,
            id: 'call-paint',
            name: 'zavorth_show_widget',
            argumentsDelta:
              '{"title":"Deploy Status","widget_code":"<style>.a{color:red;padding:8px;font-size:14px}</style>',
          },
          providerName: 'openai',
          modelName: 'gpt-test',
        });
        await options?.stream?.onEvent?.({
          type: 'done',
          accumulated: '',
          response: { content: 'Painting.', toolCalls: [], finishReason: 'stop' },
          done: true,
          providerName: 'openai',
          modelName: 'gpt-test',
        });
        return {
          providerName: 'openai',
          modelName: 'gpt-test',
          route: route(),
          response: { content: 'Painting.', toolCalls: [], finishReason: 'stop' },
        };
      }),
      getPreferredProviderName: jest.fn(() => 'openai'),
    };

    const executor = new AgentRunLlmRuntimeExecutor({
      llmRuntime: llmRuntime as unknown as never,
      publishRuntimeEvent: async () => undefined,
      publishWidgetStream: async (_run, type, payload) => {
        streamed.push({ type, payload });
      },
      runtimeEventStreamingEnabled: true,
    });

    await executor.executeIfAvailable(run(), request());

    const widgetChunks = streamed.filter((event) => event.type === 'agent.widget.stream');
    expect(widgetChunks.length).toBeGreaterThanOrEqual(2);
    expect(widgetChunks[0]?.payload?.progressive).toBe(true);
    expect(widgetChunks[0]?.payload?.placeholderMessages).toBeDefined();
    expect(
      widgetChunks.some(
        (chunk) => typeof chunk.payload?.css === 'string' && chunk.payload.css.includes('.a'),
      ),
    ).toBe(true);
  });

  it('emits nothing for tools that are not painted', async () => {
    const streamed: Array<{ type: string; payload?: Record<string, unknown> }> = [];
    const llmRuntime = {
      chatDetailed: jest.fn(async (_messages: unknown, _tools: unknown, options: { stream?: { onEvent?: StreamHook } }) => {
        await options?.stream?.onEvent?.({
          type: 'tool_call_delta',
          toolCallDelta: {
            index: 0,
            id: 'call-read',
            name: 'read_file',
            argumentsDelta: '{"path":"README.md"}',
          },
          providerName: 'openai',
          modelName: 'gpt-test',
        });
        await options?.stream?.onEvent?.({
          type: 'done',
          accumulated: '',
          response: { content: 'Done.', toolCalls: [], finishReason: 'stop' },
          done: true,
          providerName: 'openai',
          modelName: 'gpt-test',
        });
        return {
          providerName: 'openai',
          modelName: 'gpt-test',
          route: route(),
          response: { content: 'Done.', toolCalls: [], finishReason: 'stop' },
        };
      }),
      getPreferredProviderName: jest.fn(() => 'openai'),
    };

    const executor = new AgentRunLlmRuntimeExecutor({
      llmRuntime: llmRuntime as unknown as never,
      publishRuntimeEvent: async () => undefined,
      publishWidgetStream: async (_run, type, payload) => {
        streamed.push({ type, payload });
      },
      runtimeEventStreamingEnabled: true,
    });

    await executor.executeIfAvailable(run(), request());

    expect(streamed.filter((event) => event.type === 'agent.widget.stream')).toHaveLength(0);
  });
});
