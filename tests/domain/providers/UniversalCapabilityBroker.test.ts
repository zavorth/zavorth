import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { UniversalCapabilityBroker } from '../../../src/domain/providers/application/services/UniversalCapabilityBroker.js';
import type { ChatMessage, ILlmProvider, LlmResponse, LlmStreamEvent, ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import { ModelToolCallingCapabilityTracker } from '../../../src/domain/providers/infrastructure/llm/ModelToolCallingCapabilityTracker.js';
import { DialectLearningService } from '../../../src/domain/providers/infrastructure/llm/emulation/DialectLearningService.js';

function createMockResponse(overrides: Partial<LlmResponse> = {}): LlmResponse {
  return {
    content: 'Default mock answer',
    toolCalls: [],
    finishReason: 'stop',
    ...overrides,
  };
}

function createMockProvider(
  handler: (messages: unknown, tools?: unknown, options?: unknown) => Promise<LlmResponse>,
): ILlmProvider {
  return {
    name: 'mock-universal-provider',
    chat: (messages, tools, options) => handler(messages, tools, options),
  };
}

describe('UniversalCapabilityBroker (Phase 2 Canonical Test Suite)', () => {
  beforeEach(() => {
    ModelToolCallingCapabilityTracker.resetForTests();
    DialectLearningService.resetForTests();
    ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    DialectLearningService.getInstance({ stateFilePath: null, learnedDir: null });
  });

  afterEach(() => {
    DialectLearningService.resetForTests();
  });

  describe('Tool Calling Compensation', () => {
    it('passes through native tool calls untouched', async () => {
      const mock = createMockProvider(async () =>
        createMockResponse({
          content: 'ok',
          toolCalls: [{ id: 'call_1', name: 'search_database', arguments: { query: 'test' } }],
          finishReason: 'tool_calls',
        }),
      );
      const broker = new UniversalCapabilityBroker(mock);

      const result = await broker.chat(
        [{ role: 'user', content: 'search for test' }],
        [{ name: 'search_database', description: 'Search', parameters: { type: 'object', properties: {} } }],
      );

      expect(result.toolCalls).toHaveLength(1);
      expect(result.toolCalls[0].name).toBe('search_database');
      expect(result.metadata?.emulatedToolCalling).toBeUndefined();
    });

    it('extracts emulated tool calls from text and updates compensation summary', async () => {
      const mock = createMockProvider(async () =>
        createMockResponse({
          content: 'I will read the file. {"tool": "read_file", "arguments": {"path": "src/main.ts"}}',
        }),
      );
      const broker = new UniversalCapabilityBroker(mock);

      const result = await broker.chat(
        [{ role: 'user', content: 'read src/main.ts' }],
        [{ name: 'read_file', description: 'Read', parameters: { type: 'object', properties: {} } }],
      );

      expect(result.toolCalls).toHaveLength(1);
      expect(result.toolCalls[0].name).toBe('read_file');
      expect(result.toolCalls[0].arguments.path).toBe('src/main.ts');
      expect(result.metadata?.emulatedToolCalling).toBe(true);

      const summary = broker.getLastCompensationSummary();
      expect(summary?.compensated).toBe(true);
      expect(summary?.receipts.some((r) => r.kind === 'tool_calling' && r.applied)).toBe(true);
    });

    it('repairs a near-miss tool name to the offered canonical name with an auditable receipt', async () => {
      const mock = createMockProvider(async () =>
        createMockResponse({
          content: 'Vou ler agora: {"tool": "Read-File", "arguments": {"path": "src/main.ts"}}',
        }),
      );
      const broker = new UniversalCapabilityBroker(mock);

      const result = await broker.chat(
        [{ role: 'user', content: 'read src/main.ts' }],
        [{ name: 'read_file', description: 'Read', parameters: { type: 'object', properties: {} } }],
      );

      expect(result.toolCalls).toHaveLength(1);
      expect(result.toolCalls[0].name).toBe('read_file');
      const receipts = result.metadata?.emulatedCallReceipts as Array<{ nameRepaired: boolean }> | undefined;
      expect(receipts?.[0].nameRepaired).toBe(true);
      const quality = result.metadata?.toolCallQuality as { nameRepaired: number } | undefined;
      expect(quality?.nameRepaired).toBe(1);
    });

    it('refuses the repair retry when the output was truncated mid tool call', async () => {
      let callCount = 0;
      const mock = createMockProvider(async () => {
        callCount++;
        return createMockResponse({
          content: 'Vou pesquisar agora. <tool_call>web_search<arg_key>query</arg_key><arg_value>stripe',
          finishReason: 'length',
        });
      });
      const broker = new UniversalCapabilityBroker(mock, { repairRetry: true });

      const result = await broker.chat(
        [{ role: 'user', content: 'pesquise stripe' }],
        [{ name: 'web_search', description: 'Search', parameters: { type: 'object', properties: {} } }],
      );

      expect(callCount).toBe(1);
      expect(result.metadata?.toolCallRefusedTruncated).toBe(true);
      expect(result.metadata?.repairedViaPromptRerun).toBeUndefined();
      const summary = broker.getLastCompensationSummary();
      expect(summary?.receipts.some((r) => r.reason.includes('truncated'))).toBe(true);
    });

    it('teaches the XML emulation contract in the repair retry when XML was the injected dialect', async () => {
      let callCount = 0;
      let retryPrompt = '';
      const mock = createMockProvider(async (messages: any) => {
        callCount++;
        if (callCount === 1) {
          return createMockResponse({
            content: 'Vou chamar: {"ferramenta": "read_file", "parametros": {"path": "a.ts"}}',
          });
        }
        const last = (messages as Array<{ role: string; content: string | null }>)[messages.length - 1];
        retryPrompt = last?.content || '';
        return createMockResponse({
          content: '<tool_call><name>read_file</name><parameters>{"path": "a.ts"}</parameters></tool_call>',
        });
      });
      const broker = new UniversalCapabilityBroker(mock, { repairRetry: true, injectEmulationPrompt: true });

      const result = await broker.chat(
        [{ role: 'user', content: 'read a.ts' }],
        [{ name: 'read_file', description: 'Read', parameters: { type: 'object', properties: {} } }],
      );

      expect(callCount).toBe(2);
      expect(retryPrompt).toContain('format was not recognized');
      expect(retryPrompt).toContain('<tool_call>');
      expect(retryPrompt).not.toContain('"tool": "tool_name"');
      expect(result.toolCalls).toHaveLength(1);
      expect(result.toolCalls[0].name).toBe('read_file');
      expect(result.metadata?.repairedViaPromptRerun).toBe(true);
    });

    it('exposes dropped candidates in the tool-call quality entry without forcing a retry', async () => {
      const mock = createMockProvider(async () =>
        createMockResponse({
          content: 'Vou tentar: {"name": "ghost_tool", "parameters": {}}',
        }),
      );
      const broker = new UniversalCapabilityBroker(mock, { repairRetry: true });

      const result = await broker.chat(
        [{ role: 'user', content: 'do something' }],
        [{ name: 'read_file', description: 'Read', parameters: { type: 'object', properties: {} } }],
      );

      expect(result.toolCalls).toHaveLength(0);
      const quality = result.metadata?.toolCallQuality as
        | { droppedInvalidName: number; executable: number }
        | undefined;
      expect(quality?.droppedInvalidName).toBe(1);
      expect(quality?.executable).toBe(0);
    });
  });

  describe('Structured Output / JSON Schema Compensation', () => {
    it('validates and extracts structured JSON when json_object response format is requested', async () => {
      const mock = createMockProvider(async () =>
        createMockResponse({
          content: '```json\n{"status": "ok", "count": 42}\n```',
        }),
      );
      const broker = new UniversalCapabilityBroker(mock);

      const result = await broker.chat(
        [{ role: 'user', content: 'give me count' }],
        undefined,
        {
          responseFormat: { type: 'json_object' },
        } as any,
      );

      expect(result.metadata?.structuredOutputValid).toBe(true);
      expect(JSON.parse(result.content || '{}')).toEqual({ status: 'ok', count: 42 });

      const summary = broker.getLastCompensationSummary();
      expect(summary?.compensated).toBe(true);
      expect(summary?.receipts.some((r) => r.kind === 'structured_output' && r.applied)).toBe(true);
    });

    it('triggers a 1-turn repair retry when model returns malformed JSON', async () => {
      let callCount = 0;
      const mock = createMockProvider(async (messages: any) => {
        callCount++;
        if (callCount === 1) {
          return createMockResponse({
            content: 'Sure! Here is your json: {status: ok, count: 42', // Malformed JSON
          });
        }
        return createMockResponse({
          content: '{"status": "ok", "count": 42}', // Repaired valid JSON
        });
      });

      const broker = new UniversalCapabilityBroker(mock, { repairRetry: true });

      const result = await broker.chat(
        [{ role: 'user', content: 'give me count' }],
        undefined,
        {
          responseFormat: { type: 'json_object' },
        } as any,
      );

      expect(callCount).toBe(2);
      expect(result.metadata?.structuredOutputRepaired).toBe(true);
      expect(result.metadata?.structuredOutputValid).toBe(true);
      expect(JSON.parse(result.content || '{}')).toEqual({ status: 'ok', count: 42 });
    });

    it('repairs repairable JSON locally through the shared boundary without spending an LLM retry', async () => {
      let callCount = 0;
      const mock = createMockProvider(async () => {
        callCount++;
        return createMockResponse({
          content: "Here you go: {'status': 'ok', 'count': 42}",
        });
      });
      const broker = new UniversalCapabilityBroker(mock, { repairRetry: true });

      const result = await broker.chat(
        [{ role: 'user', content: 'give me count' }],
        undefined,
        {
          responseFormat: { type: 'json_object' },
        } as any,
      );

      expect(callCount).toBe(1);
      expect(result.metadata?.structuredOutputRepaired).toBe(true);
      expect(result.metadata?.structuredOutputValid).toBe(true);
      expect(JSON.parse(result.content || '{}')).toEqual({ status: 'ok', count: 42 });
    });

    it('validates against the requested JSON schema and retries when required properties are missing', async () => {
      let callCount = 0;
      const mock = createMockProvider(async () => {
        callCount++;
        if (callCount === 1) {
          return createMockResponse({ content: '{"status": "ok"}' });
        }
        return createMockResponse({ content: '{"status": "ok", "count": 42}' });
      });
      const broker = new UniversalCapabilityBroker(mock, { repairRetry: true });

      const result = await broker.chat(
        [{ role: 'user', content: 'give me count' }],
        undefined,
        {
          responseFormat: { type: 'json_object' },
          responseSchema: {
            type: 'object',
            required: ['status', 'count'],
            properties: { status: { type: 'string' }, count: { type: 'number' } },
          },
        } as any,
      );

      expect(callCount).toBe(2);
      expect(result.metadata?.structuredOutputRepaired).toBe(true);
      expect(result.metadata?.structuredOutputValid).toBe(true);
      expect(JSON.parse(result.content || '{}')).toEqual({ status: 'ok', count: 42 });
    });

    it('falls back to the original response with a diagnostic when the repair retry also fails', async () => {
      let callCount = 0;
      const mock = createMockProvider(async () => {
        callCount++;
        return createMockResponse({ content: 'I cannot produce JSON right now.' });
      });
      const broker = new UniversalCapabilityBroker(mock, { repairRetry: true });

      const result = await broker.chat(
        [{ role: 'user', content: 'give me count' }],
        undefined,
        {
          responseFormat: { type: 'json_object' },
        } as any,
      );

      expect(callCount).toBe(2);
      expect(result.metadata?.structuredOutputValid).toBe(false);
      expect(String(result.metadata?.structuredOutputError || '')).not.toHaveLength(0);
      expect(result.content).toBe('I cannot produce JSON right now.');
    });
  });

  describe('Vision Polyfill Compensation', () => {
    it('translates image blocks into descriptive text for text-only models', async () => {
      let capturedMessages: any = null;
      const mock = createMockProvider(async (messages) => {
        capturedMessages = messages;
        return createMockResponse({ content: 'I see the image description.' });
      });

      // Model resolver returns a model definition with attachment: false (text-only)
      const broker = new UniversalCapabilityBroker(mock, {
        modelResolver: () => ({
          id: 'text-only-slm',
          name: 'Text Only SLM',
          attachment: false,
          providerId: 'local',
          providerName: 'Local Provider',
        }),
      });

      const result = await broker.chat(
        [
          {
            role: 'user',
            content: 'Look at this screenshot',
            inlineData: [{ mimeType: 'image/png', data: 'dGVzdA==' }],
          },
        ],
        undefined,
        { modelName: 'text-only-slm' },
      );

      expect(result.content).toBe('I see the image description.');
      const userMsg = capturedMessages[0];
      expect(userMsg.inlineData).toBeUndefined();
      expect(userMsg.content).toContain('[Attached Image 1: image/png');

      const summary = broker.getLastCompensationSummary();
      expect(summary?.compensated).toBe(true);
      expect(summary?.receipts.some((r) => r.kind === 'vision_polyfill' && r.applied)).toBe(true);
    });

    it('preserves raw inlineData untouched when model supports vision natively', async () => {
      let capturedMessages: any = null;
      const mock = createMockProvider(async (messages) => {
        capturedMessages = messages;
        return createMockResponse({ content: 'Image received natively.' });
      });

      const broker = new UniversalCapabilityBroker(mock, {
        modelResolver: () => ({
          id: 'vision-llm',
          name: 'Vision LLM',
          attachment: true,
          providerId: 'cloud',
          providerName: 'Cloud Vision Provider',
        }),
      });

      await broker.chat(
        [
          {
            role: 'user',
            content: 'Look at this photo',
            inlineData: [{ mimeType: 'image/jpeg', data: 'dGVzdA==' }],
          },
        ],
        undefined,
        { modelName: 'vision-llm' },
      );

      const userMsg = capturedMessages[0];
      expect(userMsg.inlineData).toBeDefined();
      expect(userMsg.inlineData).toHaveLength(1);
    });

    it('distills video payload into structured scene narrative for non-multimodal models (Phase 4)', async () => {
      let capturedMessages: any = null;
      const mock = createMockProvider(async (messages) => {
        capturedMessages = messages;
        return createMockResponse({ content: 'Video understood and summarized.' });
      });

      const broker = new UniversalCapabilityBroker(mock, {
        modelResolver: () => ({
          id: 'text-only-model',
          name: 'Text Only Model',
          attachment: false,
          providerId: 'local',
          providerName: 'Local Provider',
        }),
      });

      const result = await broker.chat(
        [
          {
            role: 'user',
            content: 'Summarize this video',
            inlineData: [{ mimeType: 'video/mp4', data: '/media/sample.mp4' }],
          },
        ],
        undefined,
        { modelName: 'text-only-model' },
      );

      expect(result.content).toBe('Video understood and summarized.');
      const userMsg = capturedMessages[0];
      expect(userMsg.inlineData).toBeUndefined();
      expect(userMsg.content).toContain('[Attached Video 1: video/mp4]');
      expect(userMsg.content).toContain('[Video Scene Narrative & Distillation: /media/sample.mp4]');
    });
  });

  describe('Dynamic Capability Interceptors (Extensibility)', () => {
    it('executes custom request and response interceptors for 5th+ capability dimensions', async () => {
      const mock = createMockProvider(async (messages) => {
        return createMockResponse({
          content: 'Here is the answer based on provided context.',
        });
      });

      const broker = new UniversalCapabilityBroker(mock);

      // Register a 5th capability interceptor: web_search_grounding
      broker.registerInterceptor({
        kind: 'web_search_grounding',
        priority: 10,
        interceptRequest(ctx) {
          ctx.messages.push({
            role: 'system',
            content: '<!-- Grounding context: Live search results -->',
          });
          return {
            kind: 'web_search_grounding',
            applied: true,
            reason: 'injected web search grounding context into prompt',
          };
        },
        interceptResponse(response, _ctx) {
          return {
            response: {
              ...response,
              content: `${response.content} [Sources: Web Search]`,
            },
            receipt: {
              kind: 'web_search_grounding',
              applied: true,
              reason: 'appended verified grounding citations to response',
            },
          };
        },
      });

      const result = await broker.chat([
        { role: 'user', content: 'What is today weather?' },
      ]);

      expect(result.content).toBe('Here is the answer based on provided context. [Sources: Web Search]');
      const summary = broker.getLastCompensationSummary();
      expect(summary?.compensated).toBe(true);
      const groundingReceipts = summary?.receipts.filter((r) => r.kind === 'web_search_grounding');
      expect(groundingReceipts).toHaveLength(2);
      expect(groundingReceipts?.[0].reason).toContain('injected web search grounding');
      expect(groundingReceipts?.[1].reason).toContain('appended verified grounding citations');
    });
  });

  describe('Canonical Channel Parity (Phase 3)', () => {
    const userTurn: ChatMessage[] = [{ role: 'user', content: 'pesquise volumes de emissao Stripe' }];
    const webSearchTool: ToolDefinition = {
      name: 'web_search',
      description: 'Search the web',
      parameters: { type: 'object', properties: { query: { type: 'string' } } },
    };

    /**
     * Fresh provider whose first model invocation returns a malformed tool
     * attempt (GLM-native arg_key block without closing tag) and every later
     * invocation returns the canonical repaired JSON call.
     */
    function createMalformedThenRepairedProvider(withStream: boolean): {
      provider: ILlmProvider;
      state: { calls: number };
    } {
      const state = { calls: 0 };
      const respond = async (): Promise<LlmResponse> => {
        state.calls += 1;
        if (state.calls === 1) {
          return createMockResponse({
            content:
              'Vou pesquisar agora. <tool_call>web_search<arg_key>query</arg_key><arg_value>stripe issuing</arg_value>',
          });
        }
        return createMockResponse({
          content: '{"tool": "web_search", "arguments": {"query": "stripe issuing card volumes"}}',
        });
      };
      const provider: ILlmProvider = {
        name: 'mock-universal-provider',
        chat: () => respond(),
      };
      if (withStream) {
        provider.streamChat = async function* () {
          const response = await respond();
          yield { type: 'start', accumulated: '', done: false };
          yield {
            type: 'delta',
            delta: response.content || '',
            accumulated: response.content || '',
            done: false,
          };
          yield { type: 'done', done: true, response };
        };
      }
      return { provider, state };
    }

    async function collectStreamedResponse(
      broker: UniversalCapabilityBroker,
      messages: ChatMessage[],
      tools?: ToolDefinition[],
      options?: Record<string, unknown>,
    ): Promise<LlmResponse | undefined> {
      let doneResponse: LlmResponse | undefined;
      for await (const event of broker.streamChat(messages, tools, options as any)) {
        if (event.type === 'done' && event.response) {
          doneResponse = event.response;
        }
      }
      return doneResponse;
    }

    function normalizeCalls(response: LlmResponse): Array<{ name: string; arguments: Record<string, unknown> }> {
      return response.toolCalls.map((call) => ({ name: call.name, arguments: call.arguments }));
    }

    it('a malformed tool attempt triggers the identical repair retry on chat() and streamChat()', async () => {
      const chatProvider = createMalformedThenRepairedProvider(false);
      const chatBroker = new UniversalCapabilityBroker(chatProvider.provider, { repairRetry: true });
      const chatResult = await chatBroker.chat(userTurn, [webSearchTool]);

      const streamProvider = createMalformedThenRepairedProvider(true);
      const streamBroker = new UniversalCapabilityBroker(streamProvider.provider, { repairRetry: true });
      const streamResult = await collectStreamedResponse(streamBroker, userTurn, [webSearchTool]);

      // chat(): initial call consumed by chat(), repair consumed by inner.chat again
      expect(chatProvider.state.calls).toBe(2);
      // stream(): initial call consumed by streamChat(), repair consumed by inner.chat
      expect(streamProvider.state.calls).toBe(2);

      expect(chatResult.metadata?.repairedViaPromptRerun).toBe(true);
      expect(streamResult?.metadata?.repairedViaPromptRerun).toBe(true);
      expect(chatResult.metadata?.emulatedToolCalling).toBe(true);
      expect(streamResult?.metadata?.emulatedToolCalling).toBe(true);

      expect(chatResult.toolCalls).toHaveLength(1);
      expect(streamResult?.toolCalls).toHaveLength(1);
      expect(normalizeCalls(streamResult as LlmResponse)).toEqual(normalizeCalls(chatResult));
      expect(chatResult.toolCalls[0].arguments.query).toBe('stripe issuing card volumes');
    });

    it('the no-native-stream fallback flows through the full canonical governance of chat()', async () => {
      const { provider, state } = createMalformedThenRepairedProvider(false);
      const broker = new UniversalCapabilityBroker(provider, { repairRetry: true });

      const done = await collectStreamedResponse(broker, userTurn, [webSearchTool]);

      expect(done?.metadata?.emulatedToolCallingStreamFallback).toBe(true);
      expect(done?.metadata?.repairedViaPromptRerun).toBe(true);
      expect(done?.toolCalls).toHaveLength(1);
      expect(done?.toolCalls[0].name).toBe('web_search');
      expect(state.calls).toBe(2);
    });

    it('streaming inherits structured-output validation and response interceptors', async () => {
      const fencedJson = '```json\n{"status": "ok", "count": 42}\n```';
      const mock: ILlmProvider = {
        name: 'mock-universal-provider',
        chat: async () => createMockResponse({ content: 'unused' }),
        streamChat: async function* () {
          yield { type: 'start', accumulated: '', done: false };
          yield { type: 'delta', delta: fencedJson, accumulated: fencedJson, done: false };
          yield { type: 'done', done: true, response: createMockResponse({ content: fencedJson }) };
        },
      };
      const broker = new UniversalCapabilityBroker(mock);
      broker.registerInterceptor({
        kind: 'stream_parity_probe',
        priority: 5,
        interceptResponse(response: LlmResponse) {
          return {
            response: { ...response, content: `${response.content} [intercepted]` },
            receipt: {
              kind: 'stream_parity_probe',
              applied: true,
              reason: 'stream response phase interceptor ran',
            },
          };
        },
      });

      const done = await collectStreamedResponse(
        broker,
        [{ role: 'user', content: 'give me count' }],
        undefined,
        { responseFormat: { type: 'json_object' } },
      );

      expect(done?.metadata?.structuredOutputValid).toBe(true);
      expect(done?.content).toMatch(/"status": "ok"/);
      expect(done?.content).toContain('[intercepted]');
      const summary = broker.getLastCompensationSummary();
      expect(summary?.receipts.some((r) => r.kind === 'stream_parity_probe' && r.applied)).toBe(true);
    });

    it('finalizes a trailing response when the inner stream ends without a terminal done event', async () => {
      const mock: ILlmProvider = {
        name: 'mock-universal-provider',
        chat: async () => createMockResponse({ content: 'unused' }),
        streamChat: async function* () {
          yield { type: 'start', accumulated: '', done: false };
          yield {
            type: 'delta',
            delta: 'partial',
            accumulated: 'partial',
            done: false,
            response: createMockResponse({
              content: '{"tool": "web_search", "arguments": {"query": "stripe"}}',
              finishReason: 'stop',
            }),
          };
        },
      };
      const broker = new UniversalCapabilityBroker(mock);

      const done = await collectStreamedResponse(broker, userTurn, [webSearchTool]);

      expect(done?.toolCalls).toHaveLength(1);
      expect(done?.toolCalls[0].name).toBe('web_search');
      expect(done?.toolCalls[0].arguments.query).toBe('stripe');
    });
  });
});
