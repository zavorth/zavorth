import fs from 'fs';
import os from 'os';
import path from 'path';
import { ProviderFactory } from '../../../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import type { ChatMessage, LlmResponse } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import { config } from '../../../../../src/shared/config/index.js';
import { LlmRuntimeService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { defaultLlmRuntimeTelemetryService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeTelemetryService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('LlmRuntimeService', () => {
  const messages: ChatMessage[] = [
    {
      role: 'user',
      content: 'hello',
    },
  ];

  const baseResponse: LlmResponse = {
    content: 'ok',
    toolCalls: [],
    finishReason: 'stop',
  };
  const originalOpenRouterModel = config.openRouterModel;
  const originalOpenAiModel = config.openaiModel;
  const originalAIGatewayBaseUrl = config.AIGatewayBaseUrl;
  const originalZavorthAIGatewayGatewayBaseUrl = config.zavorthAIGatewayGatewayBaseUrl;
  const originalAIGatewayGatewayStatusFile = config.AIGatewayGatewayStatusFile;
  let tempDir = '';

  beforeEach(() => {
    (asPartial(config)).openRouterModel = 'openrouter-default-model';
    (asPartial(config)).openaiModel = 'openai-default-model';
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-llm-runtime-'));
    (asPartial(config)).AIGatewayBaseUrl = 'http://127.0.0.1:21128/v1';
    (asPartial(config)).zavorthAIGatewayGatewayBaseUrl = 'http://127.0.0.1:21128/v1';
    (asPartial(config)).AIGatewayGatewayStatusFile = path.join(tempDir, 'ai-gateway-last.json');
    defaultLlmRuntimeTelemetryService.clear();
  });

  afterEach(() => {
    (asPartial(config)).openRouterModel = originalOpenRouterModel;
    (asPartial(config)).openaiModel = originalOpenAiModel;
    (asPartial(config)).AIGatewayBaseUrl = originalAIGatewayBaseUrl;
    (asPartial(config)).zavorthAIGatewayGatewayBaseUrl = originalZavorthAIGatewayGatewayBaseUrl;
    (asPartial(config)).AIGatewayGatewayStatusFile = originalAIGatewayGatewayStatusFile;
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    defaultLlmRuntimeTelemetryService.clear();
    jest.restoreAllMocks();
  });

  it('passes model overrides to the selected provider', async () => {
    const provider = {
      chat: jest.fn().mockResolvedValue(baseResponse),
    };
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial(provider));

    const runtime = new LlmRuntimeService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    const result = await runtime.chatDetailed(messages, undefined, {
      providerName: 'openrouter',
      modelName: 'anthropic/claude-sonnet-4',
    });

    expect(result.providerName).toBe('openrouter');
    expect(result.modelName).toBe('anthropic/claude-sonnet-4');
    expect(result.route).toEqual(expect.objectContaining({
      source: 'LlmRuntimeService',
      requestedProviderName: 'openrouter',
      primaryProviderName: 'openrouter',
      providerName: 'openrouter',
      modelName: 'anthropic/claude-sonnet-4',
      fallbackAllowed: true,
      fallbackUsed: false,
      request: expect.objectContaining({
        messageCount: 1,
        inputChars: 5,
      }),
    }));
    expect(result.route.attempts).toEqual([
      expect.objectContaining({
        providerName: 'openrouter',
        status: 'succeeded',
        fallback: false,
        durationMs: expect.any(Number),
      }),
    ]);
    expect(provider.chat).toHaveBeenCalledWith(messages, undefined, {
      modelName: 'anthropic/claude-sonnet-4',
    });
  });

  it('passes AbortSignal through to provider chat options', async () => {
    const controller = new AbortController();
    const provider = {
      chat: jest.fn().mockResolvedValue(baseResponse),
    };
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial(provider));

    const runtime = new LlmRuntimeService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    await runtime.chatDetailed(messages, undefined, {
      providerName: 'openrouter',
      modelName: 'anthropic/claude-sonnet-4',
      signal: controller.signal,
    });

    expect(provider.chat).toHaveBeenCalledWith(messages, undefined, {
      modelName: 'anthropic/claude-sonnet-4',
      signal: controller.signal,
    });
  });

  it('streams native provider deltas through chatDetailed when the selected provider supports it', async () => {
    const events: Array<Record<string, unknown>> = [];
    const streamedResponse: LlmResponse = {
      content: 'hello streaming',
      toolCalls: [],
      finishReason: 'stop',
      metadata: {
        providerNativeTokenStreaming: true,
      },
    };
    const provider = {
      chat: jest.fn().mockResolvedValue(baseResponse),
      streamChat: jest.fn(async function* () {
        yield {
          type: 'start',
          accumulated: '',
          metadata: { providerNativeTokenStreaming: true },
        };
yield {
            type: 'delta',
            delta: 'hello',
            accumulated: 'hello',
            chunkIndex: 1,
            metadata: { providerNativeTokenStreaming: true },
          };
yield {
            type: 'delta',
            delta: ' streaming',
            accumulated: 'hello streaming',
            chunkIndex: 2,
            metadata: { providerNativeTokenStreaming: true },
          };
        yield {
          type: 'done',
          accumulated: 'hello streaming',
          response: streamedResponse,
          done: true,
          metadata: { providerNativeTokenStreaming: true },
        };
      }),
    };
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial(provider));

    const runtime = new LlmRuntimeService('openai');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    const result = await runtime.chatDetailed(messages, undefined, {
      providerName: 'openai',
      modelName: 'gpt-stream',
      stream: {
        onEvent: (event) => {
          events.push(event);
        },
      },
    });

    expect(provider.chat).not.toHaveBeenCalled();
    expect(provider.streamChat).toHaveBeenCalledWith(messages, undefined, {
      modelName: 'gpt-stream',
    });
    expect(result.response.content).toBe('hello streaming');
    expect(result.metadata).toEqual(expect.objectContaining({
      providerNativeTokenStreaming: true,
      providerNativeCapabilityMatrix: expect.objectContaining({
        nativeTokenStreaming: expect.objectContaining({
          capability: 'native_token_streaming',
          status: 'native_enabled',
        }),
      }),
    }));
    expect(events).toEqual([
      expect.objectContaining({
        type: 'start',
        providerName: 'openai',
        modelName: 'gpt-stream',
        native: true,
      }),
      expect.objectContaining({
        type: 'delta',
        delta: 'hello',
        accumulated: 'hello',
        providerName: 'openai',
      }),
      expect.objectContaining({
        type: 'delta',
        delta: ' streaming',
        accumulated: 'hello streaming',
      }),
      expect.objectContaining({
        type: 'done',
        done: true,
        accumulated: 'hello streaming',
      }),
    ]);
  });

  it('does not fall back after an AbortSignal cancellation', async () => {
    const controller = new AbortController();
    const abortError = new Error('The operation was aborted.');
    abortError.name = 'AbortError';
    const primaryProvider = {
      chat: jest.fn().mockImplementation(() => {
        controller.abort();
        return Promise.reject(abortError);
      }),
    };
    const fallbackProvider = {
      chat: jest.fn().mockResolvedValue(baseResponse),
    };
    jest.spyOn(ProviderFactory, 'create').mockImplementation((name: string) => {
      if (name === 'openrouter') {
        return asPartial(primaryProvider);
      }
      if (name === 'openai') {
        return asPartial(fallbackProvider);
      }
      throw new Error(`unexpected provider ${name}`);
    });

    const runtime = new LlmRuntimeService('openrouter');
    jest
      .spyOn(runtime, 'isProviderAvailable')
      .mockImplementation((name: string) => ['openrouter', 'openai'].includes(name));

    await expect(runtime.chatDetailed(messages, undefined, {
      providerName: 'openrouter',
      modelName: 'shared-model',
      allowFallback: true,
      fallbackOrder: ['openai'],
      signal: controller.signal,
    })).rejects.toMatchObject({
      name: 'AbortError',
    });

    expect(primaryProvider.chat).toHaveBeenCalledTimes(1);
    expect(fallbackProvider.chat).not.toHaveBeenCalled();
    expect(defaultLlmRuntimeTelemetryService.buildSnapshot().recentAttempts[0]).toEqual(expect.objectContaining({
      providerName: 'openrouter',
      status: 'failed',
      error: 'llm_request_aborted',
    }));
  });

  it('redacts raw secrets before sending messages to providers', async () => {
    const provider = {
      chat: jest.fn().mockResolvedValue(baseResponse),
    };
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial(provider));

    const runtime = new LlmRuntimeService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);

    const result = await runtime.chatDetailed([
      {
        role: 'user',
        content: 'Debug this token: OPENAI_API_KEY=sk-test12345678901234567890',
      },
    ], undefined, {
      providerName: 'openrouter',
    });

    expect(provider.chat).toHaveBeenCalledWith(
      [expect.objectContaining({
        content: expect.stringContaining('[redacted-secret]'),
      })],
      undefined,
      {
        modelName: 'openrouter-default-model',
      },
    );
    expect(JSON.stringify(provider.chat.mock.calls[0][0])).not.toContain('sk-test12345678901234567890');
    expect(result.metadata).toEqual(expect.objectContaining({
      llmEgressGuard: expect.objectContaining({
        redacted: true,
        findingCount: expect.any(Number),
      }),
    }));
    expect(JSON.stringify(result.route)).not.toContain('sk-test12345678901234567890');
  });

  it('resets to the fallback provider default model when changing providers', async () => {
    const primaryProvider = {
      chat: jest.fn().mockRejectedValue(new Error('primary failed')),
    };
    const fallbackProvider = {
      chat: jest.fn().mockResolvedValue(baseResponse),
    };

    jest.spyOn(ProviderFactory, 'create').mockImplementation((name: string) => {
      if (name === 'openrouter') {
        return asPartial(primaryProvider);
      }

      if (name === 'openai') {
        return asPartial(fallbackProvider);
      }

      throw new Error(`unexpected provider ${name}`);
    });

    const runtime = new LlmRuntimeService('openrouter');
    jest
      .spyOn(runtime, 'isProviderAvailable')
      .mockImplementation((name: string) => ['openrouter', 'openai'].includes(name));

    const result = await runtime.chatDetailed(messages, undefined, {
      providerName: 'openrouter',
      modelName: 'shared-model',
      allowFallback: true,
      fallbackOrder: ['openai'],
    });

    expect(result.providerName).toBe('openai');
    expect(result.modelName).toBe('openai-default-model');
    expect(result.route.fallbackUsed).toBe(true);
    expect(result.route.providerChain).toEqual(expect.arrayContaining(['openrouter', 'openai']));
    expect(result.route.attempts).toEqual([
      expect.objectContaining({
        providerName: 'openrouter',
        modelName: 'shared-model',
        status: 'failed',
        fallback: false,
        durationMs: expect.any(Number),
        error: 'primary failed',
      }),
      expect.objectContaining({
        providerName: 'openai',
        modelName: 'openai-default-model',
        status: 'succeeded',
        fallback: true,
        durationMs: expect.any(Number),
      }),
    ]);
    expect(primaryProvider.chat).toHaveBeenCalledWith(messages, undefined, {
      modelName: 'shared-model',
    });
    expect(fallbackProvider.chat).toHaveBeenCalledWith(messages, undefined, {
      modelName: 'openai-default-model',
    });
  });

  it('records sanitized fallback latency telemetry without prompt content', async () => {
    const primaryProvider = {
      chat: jest.fn().mockRejectedValue(new Error('primary failed with token sk-test-not-a-real-secret')),
    };
    const fallbackProvider = {
      chat: jest.fn().mockResolvedValue(baseResponse),
    };

    jest.spyOn(ProviderFactory, 'create').mockImplementation((name: string) => {
      if (name === 'openrouter') {
        return asPartial(primaryProvider);
      }

      if (name === 'openai') {
        return asPartial(fallbackProvider);
      }

      throw new Error(`unexpected provider ${name}`);
    });

    const runtime = new LlmRuntimeService('openrouter');
    jest
      .spyOn(runtime, 'isProviderAvailable')
      .mockImplementation((name: string) => ['openrouter', 'openai'].includes(name));

    await runtime.chatDetailed(messages, undefined, {
      providerName: 'openrouter',
      modelName: 'shared-model',
      allowFallback: true,
      fallbackOrder: ['openai'],
      telemetry: {
        surface: 'echo',
        runId: 'run-telemetry',
        traceId: 'trace-telemetry',
        sessionId: 'session-telemetry',
      },
    });

    const snapshot = defaultLlmRuntimeTelemetryService.buildSnapshot();
    expect(snapshot.summary).toEqual(expect.objectContaining({
      totalAttempts: 2,
      failed: 1,
      succeeded: 1,
      fallbackAttempts: 1,
      providerCount: 2,
      surfaceCount: 1,
    }));
    expect(snapshot.providers).toEqual(expect.arrayContaining([
      expect.objectContaining({
        providerName: 'openrouter',
        failed: 1,
      }),
      expect.objectContaining({
        providerName: 'openai',
        succeeded: 1,
        fallbackAttempts: 1,
      }),
    ]));
    expect(snapshot.surfaces).toEqual([
      expect.objectContaining({
        surface: 'echo',
        attempts: 2,
      }),
    ]);
    expect(snapshot.recentAttempts[0]).toEqual(expect.objectContaining({
      providerName: 'openai',
      surface: 'echo',
      runId: 'run-telemetry',
      traceId: 'trace-telemetry',
      sessionId: 'session-telemetry',
      durationMs: expect.any(Number),
    }));
    expect(JSON.stringify(snapshot)).not.toContain('ola');
    expect(JSON.stringify(snapshot)).not.toContain('sk-test-not-a-real-secret');
  });

  it('records unavailable providers in route telemetry before using fallback', async () => {
    const fallbackProvider = {
      chat: jest.fn().mockResolvedValue(baseResponse),
    };
    jest.spyOn(ProviderFactory, 'create').mockImplementation((name: string) => {
      if (name === 'openai') {
        return asPartial(fallbackProvider);
      }
      throw new Error(`unexpected provider ${name}`);
    });

    const runtime = new LlmRuntimeService('openrouter');
    jest
      .spyOn(runtime, 'isProviderAvailable')
      .mockImplementation((name: string) => name === 'openai');

    const result = await runtime.chatDetailed(messages, undefined, {
      providerName: 'openrouter',
      modelName: 'shared-model',
      allowFallback: true,
      fallbackOrder: ['openai'],
    });

    expect(result.providerName).toBe('openai');
    expect(result.route).toEqual(expect.objectContaining({
      primaryProviderName: 'openrouter',
      providerName: 'openai',
      fallbackAllowed: true,
      fallbackUsed: true,
    }));
    expect(result.route.attempts).toEqual([
      expect.objectContaining({
        providerName: 'openrouter',
        modelName: 'shared-model',
        status: 'skipped_unavailable',
        fallback: false,
        durationMs: expect.any(Number),
      }),
      expect.objectContaining({
        providerName: 'openai',
        modelName: 'openai-default-model',
        status: 'succeeded',
        fallback: true,
        durationMs: expect.any(Number),
      }),
    ]);
    expect(fallbackProvider.chat).toHaveBeenCalledWith(messages, undefined, {
      modelName: 'openai-default-model',
    });
  });

  it('treats the local aigateway as unavailable when the health snapshot is missing or stale', () => {
    const runtime = new LlmRuntimeService('aigateway');

    expect(runtime.isProviderAvailable('aigateway')).toBe(false);

    fs.writeFileSync(
      config.AIGatewayGatewayStatusFile,
      JSON.stringify({
        ready: true,
        running: true,
        checkedAt: new Date(Date.now() - (11 * 60 * 1000)).toISOString(),
      }),
      'utf8',
    );

    expect(runtime.isProviderAvailable('aigateway')).toBe(false);
  });

  it('treats the local aigateway as available only with a fresh healthy snapshot', () => {
    fs.writeFileSync(
      config.AIGatewayGatewayStatusFile,
      JSON.stringify({
        ready: true,
        running: true,
        checkedAt: new Date().toISOString(),
      }),
      'utf8',
    );

    const runtime = new LlmRuntimeService('aigateway');
    expect(runtime.isProviderAvailable('aigateway')).toBe(true);
  });

  it('repairs inline tool JSON/XML into structured toolCalls only for declared tools', async () => {
    const provider = {
      chat: jest.fn().mockResolvedValue({
        content: 'Let me render that.\n<tool_call><name>zavorth_show_widget</name><parameters>{"title": "ROI"}</parameters></tool_call>',
        toolCalls: [],
        finishReason: 'stop',
      }),
    };
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial(provider));

    const runtime = new LlmRuntimeService('openrouter');
    jest.spyOn(runtime, 'isProviderAvailable').mockReturnValue(true);
    const result = await runtime.chatDetailed(
      messages,
      [
        {
          name: 'zavorth_show_widget',
          description: 'Show widget',
          parameters: { type: 'object', properties: {} },
        },
      ],
      { providerName: 'openrouter', modelName: 'minimax/minimax-m3.1-flash' },
    );

    expect(result.response.toolCalls).toHaveLength(1);
    expect(result.response.toolCalls?.[0]?.name).toBe('zavorth_show_widget');
    expect(result.response.toolCalls?.[0]?.arguments).toEqual({ title: 'ROI' });
    expect(result.response.content).toBe('Let me render that.');
  });
});
