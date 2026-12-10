import '../../src/domain/providers/infrastructure/protocols/index.js'; // side-effect: registers built-in protocols
import { sanitizedProviderFetch } from '../../src/domain/security/SanitizedProviderFetch.js';
import { ZavorthUniversalAdapter } from '../../src/domain/providers/infrastructure/adapters/ZavorthUniversalAdapter.js';

jest.mock('../../src/domain/security/SanitizedProviderFetch.js', () => ({
  sanitizedProviderFetch: jest.fn(),
}));

const fetchMock = sanitizedProviderFetch as jest.MockedFunction<typeof sanitizedProviderFetch>;

type FetchCall = { url: string; body: Record<string, unknown> };

type Harness = {
  adapter: ZavorthUniversalAdapter;
  calls: FetchCall[];
};

function makeAdapterWithFakeFetch(responses: Array<Partial<{
  content: string;
  reasoning: string;
  finishReason: string;
}>>): Harness {
  const calls: FetchCall[] = [];
  fetchMock.mockImplementation(async (_url, init) => {
    calls.push({ url: String(_url), body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    const scripted = responses[Math.min(calls.length - 1, responses.length - 1)];
    return new Response(JSON.stringify({
      choices: [{
        message: {
          content: scripted?.content ?? '',
          ...(scripted?.reasoning ? { reasoning_content: scripted.reasoning } : {}),
        },
        finish_reason: scripted?.finishReason ?? 'stop',
      }],
      usage: { prompt_tokens: 10, completion_tokens: 20 },
    }), { status: 200 });
  });
  const adapter = new ZavorthUniversalAdapter({
    providerId: 'test-compatible',
    baseUrl: 'https://provider.example/v1',
    apiKey: 'test-key',
    defaultModel: 'test-model',
    protocol: 'openai_compatible',
  });
  return { adapter, calls };
}

describe('ZavorthUniversalAdapter openai-compatible completion budget', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it('sends an explicit maxTokens override as max_tokens', async () => {
    const { adapter, calls } = makeAdapterWithFakeFetch([{ content: 'ok' }]);
    const response = await adapter.chat(
      [{ role: 'user', content: 'hi' }],
      undefined,
      { modelName: 'test-model', maxTokens: 321 },
    );
    expect(response.content).toBe('ok');
    expect(calls[0].body.max_tokens).toBe(321);
  });

  it('does not derive a completion budget when none is requested', async () => {
    const { adapter, calls } = makeAdapterWithFakeFetch([{ content: 'ok' }]);
    await adapter.chat(
      [{ role: 'user', content: 'hi' }],
      undefined,
      { modelName: 'test-model' },
    );
    expect(calls[0].body).not.toHaveProperty('max_tokens');
  });

  it('keeps hidden reasoning as metadata, never surfacing reasoning as the answer', async () => {
    const { adapter, calls } = makeAdapterWithFakeFetch([
      { content: '', reasoning: 'hidden chain of thought', finishReason: 'length' },
    ]);
    const response = await adapter.chat(
      [{ role: 'user', content: 'hi' }],
      undefined,
      { modelName: 'test-model' },
    );
    expect(calls).toHaveLength(1);
    expect(response.content).toBe('');
    expect(response.metadata?.reasoningContent).toBe('hidden chain of thought');
    expect(response.finishReason).toBe('length');
  });
});

describe('ZavorthUniversalAdapter temperature propagation', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it('forwards temperature to the openai-compatible payload when requested', async () => {
    const { adapter, calls } = makeAdapterWithFakeFetch([{ content: 'ok' }]);
    await adapter.chat(
      [{ role: 'user', content: 'hi' }],
      undefined,
      { modelName: 'test-model', temperature: 0.25 },
    );
    expect(calls[0]!.body.temperature).toBe(0.25);
  });

  it('omits temperature from the payload when not requested', async () => {
    const { adapter, calls } = makeAdapterWithFakeFetch([{ content: 'ok' }]);
    await adapter.chat(
      [{ role: 'user', content: 'hi' }],
      undefined,
      { modelName: 'test-model' },
    );
    expect(calls[0]!.body).not.toHaveProperty('temperature');
  });
});

describe('ZavorthUniversalAdapter usage accounting and overrides', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it('carries max_tokens and temperature together in a single payload', async () => {
    const { adapter, calls } = makeAdapterWithFakeFetch([{ content: 'ok' }]);
    await adapter.chat(
      [{ role: 'user', content: 'hi' }],
      undefined,
      { modelName: 'test-model', maxTokens: 128, temperature: 0.5 },
    );
    expect(calls[0]!.body.max_tokens).toBe(128);
    expect(calls[0]!.body.temperature).toBe(0.5);
  });

  it('overrides the configured default model per request', async () => {
    const { adapter, calls } = makeAdapterWithFakeFetch([{ content: 'ok' }]);
    await adapter.chat(
      [{ role: 'user', content: 'hi' }],
      undefined,
      { modelName: 'override-model' },
    );
    expect(calls[0]!.body.model).toBe('override-model');
  });

  it('records provider-reported reasoning tokens as metadata', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
      usage: {
        prompt_tokens: 5,
        completion_tokens: 6,
        completion_tokens_details: { reasoning_tokens: 4 },
      },
    }), { status: 200 }));
    const adapter = new ZavorthUniversalAdapter({
      providerId: 'test-compatible',
      baseUrl: 'https://provider.example/v1',
      apiKey: 'test-key',
      defaultModel: 'test-model',
      protocol: 'openai_compatible',
    });
    const response = await adapter.chat([{ role: 'user', content: 'hi' }]);
    expect(response.metadata?.reasoningTokens).toBe(4);
  });

  it('exposes cached prompt tokens as cacheRead', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
      usage: {
        prompt_tokens: 5,
        completion_tokens: 6,
        prompt_tokens_details: { cached_tokens: 3 },
      },
    }), { status: 200 }));
    const adapter = new ZavorthUniversalAdapter({
      providerId: 'test-compatible',
      baseUrl: 'https://provider.example/v1',
      apiKey: 'test-key',
      defaultModel: 'test-model',
      protocol: 'openai_compatible',
    });
    const response = await adapter.chat([{ role: 'user', content: 'hi' }]);
    expect(response.tokens).toEqual({ input: 5, output: 6, cacheRead: 3, cacheWrite: 3 });
  });
});
