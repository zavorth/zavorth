import { EmulatedToolCallingProviderDecorator } from '../../../../../src/domain/providers/infrastructure/adapters/EmulatedToolCallingProviderDecorator.js';
import type { ILlmProvider, LlmResponse, LlmStreamEvent } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';
import { ModelToolCallingCapabilityTracker } from '../../../../../src/domain/providers/infrastructure/llm/ModelToolCallingCapabilityTracker.js';
import { DialectLearningService } from '../../../../../src/domain/providers/infrastructure/llm/emulation/DialectLearningService.js';

function baseResponse(overrides: Partial<LlmResponse> = {}): LlmResponse {
  return {
    content: 'plain answer',
    toolCalls: [],
    finishReason: 'stop',
    ...overrides,
  };
}

function innerProvider(handler: (messages: unknown, tools?: unknown) => Promise<LlmResponse>): ILlmProvider {
  return {
    name: 'test-provider',
    chat: (messages, tools) => handler(messages, tools),
  };
}

describe('EmulatedToolCallingProviderDecorator', () => {
  beforeEach(() => {
    ModelToolCallingCapabilityTracker.resetForTests();
    DialectLearningService.resetForTests();
    delete process.env.ZAVORTH_TOOL_CALLING_MODE;
    delete process.env.ZAVORTH_CAPABILITY_STATE_FILE;
    ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    DialectLearningService.getInstance({ stateFilePath: null, learnedDir: null });
  });

  afterEach(() => {
    DialectLearningService.resetForTests();
  });

  it('passes through native tool_calls untouched (zero regression)', async () => {
    const nativeResponse = baseResponse({
      content: 'ok',
      toolCalls: [{ id: 'call-1', name: 'read_file', arguments: { path: 'a.txt' } }],
      finishReason: 'tool_calls',
    });
    const provider = innerProvider(async () => nativeResponse);
    const decorator = new EmulatedToolCallingProviderDecorator(provider);

    const result = await decorator.chat([{ role: 'user', content: 'hi' }], [{ name: 'read_file', description: 'r', parameters: { type: 'object', properties: {} } }]);

    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0].name).toBe('read_file');
    expect(result.metadata?.emulatedToolCalling).toBeUndefined();
  });

  it('extracts emulated tool calls from content when native tool_calls are empty', async () => {
    const provider = innerProvider(async () => baseResponse({
      content: 'Checking now. {"tool": "read_file", "arguments": {"path": "a.txt"}}',
    }));
    const decorator = new EmulatedToolCallingProviderDecorator(provider);

    const result = await decorator.chat([{ role: 'user', content: 'read a.txt' }]);

    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0].name).toBe('read_file');
    expect(result.toolCalls[0].arguments.path).toBe('a.txt');
    expect(result.metadata?.emulatedToolCalling).toBe(true);
    expect(result.finishReason).toBe('tool_calls');
    expect(result.content).not.toContain('"tool"');
  });

  it('does not touch responses without emulated invocations', async () => {
    const provider = innerProvider(async () => baseResponse({ content: 'Just a plain answer.' }));
    const decorator = new EmulatedToolCallingProviderDecorator(provider);

    const result = await decorator.chat([{ role: 'user', content: 'hello' }]);

    expect(result.toolCalls).toHaveLength(0);
    expect(result.content).toBe('Just a plain answer.');
    expect(result.metadata?.emulatedToolCalling).toBeUndefined();
  });

  it('injects the emulation prompt into the system message when enabled', async () => {
    let capturedMessages: unknown = null;
    const provider = innerProvider(async (messages) => {
      capturedMessages = messages;
      return baseResponse({ content: 'ok' });
    });
    const decorator = new EmulatedToolCallingProviderDecorator(provider, { injectEmulationPrompt: true });

    await decorator.chat(
      [{ role: 'system', content: 'You are Zavorth.' }, { role: 'user', content: 'read a' }],
      [{ name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: {} } }],
    );

    const system = (capturedMessages as Array<{ role: string; content: string }>)[0];
    expect(system.content).toContain('<tool_call>');
    expect(system.content).toContain('read_file');
  });

  it('does not inject any hint when the model is classified as native', async () => {
    const tracker = ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    for (let i = 0; i < 3; i += 1) {
      tracker.record({ providerName: 'test-provider', modelName: null, hadNativeToolCalls: true, hadEmulatedToolCalls: false });
    }

    let capturedMessages: unknown = null;
    const provider = innerProvider(async (messages) => {
      capturedMessages = messages;
      return baseResponse({ content: 'ok' });
    });
    const decorator = new EmulatedToolCallingProviderDecorator(provider);

    await decorator.chat(
      [{ role: 'system', content: 'You are Zavorth.' }, { role: 'user', content: 'read a' }],
      [{ name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: {} } }],
    );

    const system = (capturedMessages as Array<{ role: string; content: string }>)[0];
    expect(system.content).toBe('You are Zavorth.');
  });

  it('injects a minimal hint on cold start (unknown track) so the model learns the format', async () => {
    let capturedMessages: unknown = null;
    const provider = innerProvider(async (messages) => {
      capturedMessages = messages;
      return baseResponse({ content: 'ok' });
    });
    const decorator = new EmulatedToolCallingProviderDecorator(provider);

    await decorator.chat(
      [{ role: 'system', content: 'You are Zavorth.' }, { role: 'user', content: 'read a' }],
      [{ name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: {} } }],
    );

    const system = (capturedMessages as Array<{ role: string; content: string }>)[0];
    expect(system.content).toContain('__zavorth_emulated_tools__');
    expect(system.content).toContain('{"tool": "tool_name", "arguments": {...}}');
    expect(system.content).toContain('read_file');
  });

  it('emits exactly one done event when recovering emulated tool calls from a stream', async () => {
    const invokedContent = 'Checking now. {"tool": "read_file", "arguments": {"path": "a.txt"}}';
    async function* fakeStream(): AsyncIterable<LlmStreamEvent> {
      yield { type: 'start' };
      yield { type: 'delta', delta: invokedContent };
      yield { type: 'done', done: true, response: baseResponse({ content: invokedContent }) };
    }
    const provider: ILlmProvider = {
      name: 'test-provider',
      chat: async () => baseResponse(),
      streamChat: () => fakeStream(),
    };
    const decorator = new EmulatedToolCallingProviderDecorator(provider);

    const events: LlmStreamEvent[] = [];
    for await (const event of decorator.streamChat(
      [{ role: 'user', content: 'read a.txt' }],
      [{ name: 'read_file', description: 'r', parameters: { type: 'object', properties: {} } }],
    )) {
      events.push(event);
    }

    const doneEvents = events.filter((event) => event.type === 'done');
    expect(doneEvents).toHaveLength(1);
    expect(doneEvents[0].response?.toolCalls).toHaveLength(1);
    expect(doneEvents[0].response?.toolCalls[0].name).toBe('read_file');
    expect(doneEvents[0].response?.metadata?.emulatedToolCalling).toBe(true);
  });

  it('synthesizes a single terminal done when the backend stream carries the response without a done event', async () => {
    const invokedContent = 'Plain. {"tool": "read_file", "arguments": {"path": "a.txt"}}';
    async function* fakeStream(): AsyncIterable<LlmStreamEvent> {
      yield { type: 'start' };
      yield { type: 'delta', response: baseResponse({ content: invokedContent }) };
    }
    const provider: ILlmProvider = {
      name: 'test-provider',
      chat: async () => baseResponse(),
      streamChat: () => fakeStream(),
    };
    const decorator = new EmulatedToolCallingProviderDecorator(provider);

    const events: LlmStreamEvent[] = [];
    for await (const event of decorator.streamChat(
      [{ role: 'user', content: 'read a.txt' }],
      [{ name: 'read_file', description: 'r', parameters: { type: 'object', properties: {} } }],
    )) {
      events.push(event);
    }

    const doneEvents = events.filter((event) => event.type === 'done');
    expect(doneEvents).toHaveLength(1);
    expect(doneEvents[0].response?.toolCalls).toHaveLength(1);
    expect(doneEvents[0].response?.metadata?.emulatedToolCalling).toBe(true);
  });

  it('prepends a synthetic system message when the conversation has none', async () => {
    let capturedMessages: unknown = null;
    const provider = innerProvider(async (messages) => {
      capturedMessages = messages;
      return baseResponse({ content: 'ok' });
    });
    const decorator = new EmulatedToolCallingProviderDecorator(provider, { injectEmulationPrompt: true });

    await decorator.chat(
      [{ role: 'user', content: 'read a' }],
      [{ name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: {} } }],
    );

    const messages = capturedMessages as Array<{ role: string; content: string }>;
    expect(messages[0].role).toBe('system');
    expect(messages[0].content).toContain('<tool_call>');
    expect(messages[0].content).toContain('read_file');
    expect(messages[1].role).toBe('user');
  });

  it('bypasses context compression in 0ms when model does not support image compression (fail-closed)', async () => {
    let capturedMessages: unknown = null;
    const provider = innerProvider(async (messages) => {
      capturedMessages = messages;
      return baseResponse({ content: 'ok' });
    });
    const decorator = new EmulatedToolCallingProviderDecorator(provider, {
      compressContext: true,
      modelResolver: () => ({ id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', providerId: 'google', providerName: 'Google', supportsImageCompression: false }),
    });

    const largeSystem = 'word '.repeat(500);
    await decorator.chat(
      [
        { role: 'system', content: largeSystem },
        { role: 'user', content: 'hello' },
      ],
      undefined,
      { modelName: 'gemini-2.5-flash' },
    );

    const messages = capturedMessages as Array<{ role: string; content: string; inlineData?: unknown }>;
    expect(messages[0].content).toBe(largeSystem);
    expect(messages[0].inlineData).toBeUndefined();
  });

  it('preserves emulation prompt in pure text without converting it to image when compression is enabled', async () => {
    let capturedMessages: unknown = null;
    const provider = innerProvider(async (messages) => {
      capturedMessages = messages;
      return baseResponse({ content: 'ok' });
    });
    const decorator = new EmulatedToolCallingProviderDecorator(provider, {
      injectEmulationPrompt: true,
      compressContext: true,
      modelResolver: () => ({ id: 'claude-3-7-sonnet-20250219', name: 'Claude 3.7 Sonnet', providerId: 'anthropic', providerName: 'Anthropic', supportsImageCompression: true }),
    });

    await decorator.chat(
      [{ role: 'user', content: 'read a' }],
      [{ name: 'read_file', description: 'Read a file '.repeat(30), parameters: { type: 'object', properties: {} } }],
      { modelName: 'claude-3-7-sonnet-20250219' },
    );

    const messages = capturedMessages as Array<{ role: string; content: string; inlineData?: unknown }>;
    expect(messages[0].role).toBe('system');
    expect(messages[0].content).toContain('# TOOLS SYSTEM');
    expect(messages[0].content).toContain('<tool_call>');
    expect(messages[0].inlineData).toBeUndefined();
  });

  it('projects a non-streaming inner provider through streamChat instead of yielding an empty stream', async () => {
    const provider = innerProvider(async () => baseResponse({ content: 'real answer text' }));
    const decorator = new EmulatedToolCallingProviderDecorator(provider);

    const events: LlmStreamEvent[] = [];
    for await (const event of decorator.streamChat([{ role: 'user', content: 'hi' }])) {
      events.push(event);
    }

    const doneEvent = events.find((event) => event.type === 'done' && event.response);
    expect(doneEvent).toBeDefined();
    expect(doneEvent?.response?.content).toBe('real answer text');
    expect(doneEvent?.response?.metadata?.emulatedToolCallingStreamFallback).toBe(true);
  });

  it('recognizes the tool_name alias in inline JSON (Nemotron dialect)', async () => {
    const provider = innerProvider(async () => baseResponse({
      content: 'Ok. {"tool_name": "get_time", "parameters": {}}',
    }));
    const decorator = new EmulatedToolCallingProviderDecorator(provider);

    const result = await decorator.chat(
      [{ role: 'user', content: 'time?' }],
      [{ name: 'get_time', description: 'Time', parameters: { type: 'object', properties: {} } }],
    );

    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0].name).toBe('get_time');
    expect(result.metadata?.emulatedDialect).toBe('inline-json');
  });

  it('coerces extracted arguments against the tool schema and reports a provenance receipt', async () => {
    const provider = innerProvider(async () => baseResponse({
      content: 'Lendo. {"tool_name": "read_file", "parameters": {"path": "a.txt", "limit": "30"}}',
    }));
    const decorator = new EmulatedToolCallingProviderDecorator(provider);

    const result = await decorator.chat(
      [{ role: 'user', content: 'read a.txt' }],
      [{
        name: 'read_file',
        description: 'r',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'p' },
            limit: { type: 'number', description: 'n' },
          },
          required: ['path'],
        },
      }],
    );

    expect(result.toolCalls[0].arguments.limit).toBe(30);
    const receipts = result.metadata?.emulatedCallReceipts as Array<{ name: string; coercedFields: string[]; schemaViolations: string[] }> | undefined;
    expect(receipts).toHaveLength(1);
    expect(receipts?.[0].name).toBe('read_file');
    expect(receipts?.[0].coercedFields).toContain('limit');
    expect(receipts?.[0].schemaViolations).toEqual([]);
  });

  it('drops emulated candidates whose name was not offered as a tool (grounding)', async () => {
    const provider = innerProvider(async () => baseResponse({
      content: 'Sure. {"tool": "not_offered", "arguments": {}}',
    }));
    const decorator = new EmulatedToolCallingProviderDecorator(provider);

    const result = await decorator.chat(
      [{ role: 'user', content: 'do it' }],
      [{ name: 'read_file', description: 'r', parameters: { type: 'object', properties: {} } }],
    );

    expect(result.toolCalls).toHaveLength(0);
    expect(result.metadata?.emulatedToolCalling).toBeUndefined();
  });

  it('runs one repair retry when intent is detected but the dialect is unrecognized', async () => {
    let callCount = 0;
    let sawRepairInstruction = false;
    const provider = innerProvider(async (messages) => {
      callCount += 1;
      const last = (messages as Array<{ role: string; content: string | null }>)[
        (messages as unknown[]).length - 1
      ];
      if (callCount === 2 && last.role === 'user' && (last.content || '').includes('format was not recognized')) {
        sawRepairInstruction = true;
        return baseResponse({ content: '{"tool": "read_file", "arguments": {"path": "b.txt"}}' });
      }
      return baseResponse({ content: 'Vou chamar a ferramenta agora: {"ferramenta": "read_file", "parametros": {}}' });
    });
    const decorator = new EmulatedToolCallingProviderDecorator(provider);

    const result = await decorator.chat(
      [{ role: 'user', content: 'read b.txt' }],
      [{ name: 'read_file', description: 'r', parameters: { type: 'object', properties: {} } }],
    );

    expect(callCount).toBe(2);
    expect(sawRepairInstruction).toBe(true);
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0].name).toBe('read_file');
    expect(result.metadata?.repairedViaPromptRerun).toBe(true);
  });

  it('marks a repair attempt without forcing a phantom call when the retry still fails', async () => {
    const provider = innerProvider(async () => baseResponse({
      content: 'tento read_file com formato inventado',
    }));
    const decorator = new EmulatedToolCallingProviderDecorator(provider);

    const result = await decorator.chat(
      [{ role: 'user', content: 'read' }],
      [{ name: 'read_file', description: 'r', parameters: { type: 'object', properties: {} } }],
    );

    expect(result.toolCalls).toHaveLength(0);
    expect(result.metadata?.repairRetryAttempted).toBe(true);
    expect(result.content).toContain('read_file');
  });
});
