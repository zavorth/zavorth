import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { UniversalCapabilityBroker } from '../../../../../src/domain/providers/application/services/UniversalCapabilityBroker.js';
import type {
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
} from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import type { ModelDefinition } from '../../../../../src/domain/providers/catalog/DynamicModelCatalogService.js';
import { ModelToolCallingCapabilityTracker } from '../../../../../src/domain/providers/infrastructure/llm/ModelToolCallingCapabilityTracker.js';
import { DialectLearningService } from '../../../../../src/domain/providers/infrastructure/llm/emulation/DialectLearningService.js';

const tools: ToolDefinition[] = [
  { name: 'read_file', description: 'Read', parameters: { type: 'object', properties: {} } },
];

function createMockResponse(overrides: Partial<LlmResponse> = {}): LlmResponse {
  return { content: 'ok', toolCalls: [], finishReason: 'stop', ...overrides };
}

function createChatOnlyProvider(): ILlmProvider {
  return {
    name: 'mock-constrained-provider',
    chat: async () => createMockResponse(),
  };
}

function createStreamingProvider(): ILlmProvider {
  return {
    name: 'mock-constrained-stream-provider',
    chat: async () => createMockResponse(),
    streamChat: async function* () {
      yield { type: 'done' as const, done: true, response: createMockResponse() };
    },
  };
}

function createCapturingProvider(): {
  provider: ILlmProvider;
  calls: Array<ProviderChatOptions | undefined>;
} {
  const calls: Array<ProviderChatOptions | undefined> = [];
  const provider: ILlmProvider = {
    name: 'mock-capturing-provider',
    chat: async (_messages, _tools, options) => {
      calls.push(options);
      return createMockResponse();
    },
  };
  return { provider, calls };
}

function createCapturingStreamingProvider(): {
  provider: ILlmProvider;
  calls: Array<ProviderChatOptions | undefined>;
} {
  const calls: Array<ProviderChatOptions | undefined> = [];
  const provider: ILlmProvider = {
    name: 'mock-capturing-stream-provider',
    chat: async () => createMockResponse(),
    streamChat: async function* (_messages, _tools, options) {
      calls.push(options);
      yield { type: 'done' as const, done: true, response: createMockResponse() };
    },
  };
  return { provider, calls };
}

function modelDef(overrides: Partial<ModelDefinition>): ModelDefinition {
  return {
    id: 'mock-model',
    name: 'Mock Model',
    providerId: 'mock-provider',
    providerName: 'Mock Provider',
    ...overrides,
  };
}

describe('ConstrainedDecoding broker wiring (F9)', () => {
  beforeEach(() => {
    ModelToolCallingCapabilityTracker.resetForTests();
    DialectLearningService.resetForTests();
    ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    DialectLearningService.getInstance({ stateFilePath: null, learnedDir: null });
  });

  afterEach(() => {
    DialectLearningService.resetForTests();
  });

  it('records native_constrained when the route supports the requested constraint', async () => {
    const broker = new UniversalCapabilityBroker(createChatOnlyProvider(), {
      protocolFamily: 'openai_compatible',
      structuredOutput: true,
    });

    const result = await broker.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true },
    });

    expect(result.metadata?.constrainedDecoding).toBe('native_constrained');
  });

  it('records dsl_fallback when the route is unsupported', async () => {
    const broker = new UniversalCapabilityBroker(createChatOnlyProvider(), {
      protocolFamily: 'bespoke',
    });

    const result = await broker.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true },
    });

    expect(result.metadata?.constrainedDecoding).toBe('dsl_fallback');
  });

  it('records no receipt when constrained decoding was not requested', async () => {
    const broker = new UniversalCapabilityBroker(createChatOnlyProvider(), {
      protocolFamily: 'openai_compatible',
      structuredOutput: true,
    });

    const result = await broker.chat([{ role: 'user', content: 'hi' }], tools);

    expect(result.metadata?.constrainedDecoding).toBeUndefined();
  });

  it('degrades to dsl_fallback when the catalog model lacks native tool support for claude', async () => {
    const broker = new UniversalCapabilityBroker(createChatOnlyProvider(), {
      protocolFamily: 'claude_native',
      modelResolver: () => modelDef({ tool_call: false }),
    });

    const result = await broker.chat([{ role: 'user', content: 'hi' }], tools, {
      modelName: 'mock-model',
      constrainedDecoding: { enabled: true },
    });

    expect(result.metadata?.constrainedDecoding).toBe('dsl_fallback');
  });

  it('records native_constrained when the catalog model carries tool support evidence', async () => {
    const broker = new UniversalCapabilityBroker(createChatOnlyProvider(), {
      protocolFamily: 'claude_native',
      modelResolver: () => modelDef({ tool_call: true }),
    });

    const result = await broker.chat([{ role: 'user', content: 'hi' }], tools, {
      modelName: 'mock-model',
      constrainedDecoding: { enabled: true },
    });

    expect(result.metadata?.constrainedDecoding).toBe('native_constrained');
  });

  it('carries the receipt on the terminal stream response', async () => {
    const broker = new UniversalCapabilityBroker(createStreamingProvider(), {
      protocolFamily: 'ollama_native',
    });

    const events: LlmStreamEvent[] = [];
    for await (const event of broker.streamChat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true },
    })) {
      events.push(event);
    }

    const terminal = events.find((event) => event.type === 'done' && event.response);
    expect(terminal?.response?.metadata?.constrainedDecoding).toBe('native_constrained');
  });

  it('carries the receipt when streamChat falls back to the chat path', async () => {
    const broker = new UniversalCapabilityBroker(createChatOnlyProvider(), {
      protocolFamily: 'ollama_native',
    });

    const events: LlmStreamEvent[] = [];
    for await (const event of broker.streamChat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true },
    })) {
      events.push(event);
    }

    const terminal = events.find((event) => event.type === 'done' && event.response);
    expect(terminal?.response?.metadata?.constrainedDecoding).toBe('native_constrained');
  });

  it('forwards the native request on native routes and strips it on dsl_fallback routes', async () => {
    const native = createCapturingProvider();
    const nativeBroker = new UniversalCapabilityBroker(native.provider, {
      protocolFamily: 'openai_compatible',
      structuredOutput: true,
    });
    await nativeBroker.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true, forcedToolName: 'read_file' },
    });
    expect(native.calls[0]?.constrainedDecoding?.enabled).toBe(true);

    const fallback = createCapturingProvider();
    const fallbackBroker = new UniversalCapabilityBroker(fallback.provider, {
      protocolFamily: 'bespoke',
    });
    const result = await fallbackBroker.chat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true },
    });
    expect(fallback.calls[0]?.constrainedDecoding).toBeUndefined();
    expect(result.metadata?.constrainedDecoding).toBe('dsl_fallback');
  });

  it('strips the native request during streaming when the plan is dsl_fallback', async () => {
    const fallback = createCapturingStreamingProvider();
    const broker = new UniversalCapabilityBroker(fallback.provider, {
      protocolFamily: 'bespoke',
    });

    const events: LlmStreamEvent[] = [];
    for await (const event of broker.streamChat([{ role: 'user', content: 'hi' }], tools, {
      constrainedDecoding: { enabled: true },
    })) {
      events.push(event);
    }

    expect(fallback.calls[0]?.constrainedDecoding).toBeUndefined();
    const terminal = events.find((event) => event.type === 'done' && event.response);
    expect(terminal?.response?.metadata?.constrainedDecoding).toBe('dsl_fallback');
  });

  it('synthesizes the native request for tool-capable routes when the caller omitted it (ADR-058)', async () => {
    const seen: { messages?: unknown; options?: ProviderChatOptions } = {};
    const inner: ILlmProvider = {
      name: 'mock-synth-provider',
      chat: async (messages, _tools, options) => {
        seen.messages = messages;
        seen.options = options;
        return createMockResponse();
      },
    };
    const broker = new UniversalCapabilityBroker(inner, {
      protocolFamily: 'openai_compatible',
      structuredOutput: false,
      modelResolver: () => modelDef({ tool_call: true }),
    });

    const result = await broker.chat([{ role: 'user', content: 'hi' }], tools, {
      modelName: 'mock-model',
    });

    expect(seen.options?.constrainedDecoding?.enabled).toBe(true);
    expect(result.metadata?.constrainedDecoding).toBe('native_constrained');
    // Native delivery replaces textual emulation: no emulated-tool spec in prompt.
    expect(JSON.stringify(seen.messages)).not.toContain('__zavorth_emulated_tools__');
  });
});
