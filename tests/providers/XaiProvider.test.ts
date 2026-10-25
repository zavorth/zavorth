import { sanitizedProviderFetch } from '../../src/domain/security/SanitizedProviderFetch.js';
import { ZavorthUniversalAdapter } from '../../src/domain/providers/infrastructure/adapters/ZavorthUniversalAdapter.js';
import xaiPlugin from '../../src/domain/providers/infrastructure/plugins/xai.plugin.js';

jest.mock('../../src/domain/security/SanitizedProviderFetch.js', () => ({
  sanitizedProviderFetch: jest.fn(),
}));

const fetchMock = sanitizedProviderFetch as jest.MockedFunction<typeof sanitizedProviderFetch>;

const ENV_KEY = 'XAI_API_KEY';
const BASE_URL = 'https://api.x.ai/v1';
const MODEL = 'grok-4';

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function buildProvider(): ZavorthUniversalAdapter {
  return xaiPlugin.createProvider({
    credentialEnv: ENV_KEY,
    baseUrl: null,
    modelName: MODEL,
  }) as ZavorthUniversalAdapter;
}

describe('XaiProvider canonical plugin wiring', () => {
  const originalApiKey = process.env[ENV_KEY];

  beforeEach(() => {
    process.env[ENV_KEY] = 'xai-key';
    fetchMock.mockReset();
  });

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env[ENV_KEY];
    } else {
      process.env[ENV_KEY] = originalApiKey;
    }
  });

  it('declares the shipped provider metadata', () => {
    expect(xaiPlugin.metadata).toEqual(expect.objectContaining({
      id: 'xai',
      protocol: 'openai_compatible',
      baseUrl: BASE_URL,
      credentialEnv: ENV_KEY,
    }));
  });

  it('creates a universal provider wired to the vendor endpoint', () => {
    const provider = buildProvider();
    expect(provider).toBeInstanceOf(ZavorthUniversalAdapter);
    expect(provider.name).toBe('xai');
    expect(provider.getProtocol()).toBe('openai_compatible');
  });

  it('routes chat completions to the vendor endpoint with the requested model', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      choices: [{ message: { content: 'Hello!' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1, completion_tokens: 2 },
    }));

    const response = await buildProvider().chat([{ role: 'user', content: 'Hi' }]);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe(`${BASE_URL}/chat/completions`);
    expect(JSON.parse(String(init.body))).toEqual(expect.objectContaining({ model: MODEL }));
    expect(response.content).toBe('Hello!');
    expect(response.finishReason).toBe('stop');
  });

  it('extracts native tool calls from the response', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      choices: [{
        message: {
          content: null,
          tool_calls: [{
            id: 'call-1',
            type: 'function',
            function: { name: 'read_file', arguments: '{"path":"test.ts"}' },
          }],
        },
        finish_reason: 'tool_calls',
      }],
    }));

    const response = await buildProvider().chat([{ role: 'user', content: 'Read file' }]);

    expect(response.toolCalls).toEqual([{ id: 'call-1', name: 'read_file', arguments: { path: 'test.ts' } }]);
    expect(response.finishReason).toBe('tool_calls');
  });

  it('surfaces provider HTTP failures with the upstream status', async () => {
    fetchMock.mockResolvedValue(new Response('boom', { status: 500 }));

    await expect(buildProvider().chat([{ role: 'user', content: 'Hi' }])).rejects.toThrow(
      /OpenAI-compatible API Error: 500/,
    );
  });

  it('sends the vendor API key as a bearer authorization header', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
    }));

    await buildProvider().chat([{ role: 'user', content: 'Hi' }]);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers as HeadersInit).get('authorization')).toBe('Bearer xai-key');
  });

  it('maps provider usage into token accounting', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 11, completion_tokens: 22 },
    }));

    const response = await buildProvider().chat([{ role: 'user', content: 'Hi' }]);

    expect(response.tokens).toEqual({ input: 11, output: 22 });
  });

  it('overrides the configured model for a single request', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
    }));

    await buildProvider().chat([{ role: 'user', content: 'Hi' }], undefined, { modelName: 'grok-4-fast' });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual(expect.objectContaining({ model: 'grok-4-fast' }));
  });
});
