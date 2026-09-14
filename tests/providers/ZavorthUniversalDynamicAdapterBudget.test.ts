import { ZavorthUniversalDynamicAdapter, resolveCompletionBudgetTokens } from '../../src/providers/ZavorthUniversalDynamicAdapter.js';

type FetchCall = { url: string; body: Record<string, unknown> };

type Harness = {
  adapter: ZavorthUniversalDynamicAdapter;
  calls: FetchCall[];
};

function makeAdapterWithFakeFetch(responses: Array<Partial<{
  content: string;
  reasoning: string;
  finishReason: string;
}>>): Harness {
  const calls: FetchCall[] = [];
  const adapter = new ZavorthUniversalDynamicAdapter({
    providerId: 'test-compatible',
    baseUrl: 'https://provider.example/v1',
    apiKey: 'test-key',
    defaultModel: 'test-model',
    protocol: 'openai_compatible',
    fetchImpl: async (_url, init) => {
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
    },
  });
  return { adapter, calls };
}

describe('resolveCompletionBudgetTokens', () => {
  it('honors an explicit maxTokens budget', () => {
    expect(resolveCompletionBudgetTokens({ maxTokens: 128 })).toBe(128);
  });

  it('scales the base budget with the reasoning effort', () => {
    expect(resolveCompletionBudgetTokens({ reasoningEffort: 'none' })).toBe(4096);
    expect(resolveCompletionBudgetTokens({ reasoningEffort: 'xhigh' })).toBe(16384);
    expect(resolveCompletionBudgetTokens({ reasoningEffort: 'xhigh' })).toBeGreaterThan(
      resolveCompletionBudgetTokens({ reasoningEffort: 'low' }),
    );
  });
});

describe('ZavorthUniversalDynamicAdapter openai-compatible completion budget', () => {
  it('sends an explicit max_tokens derived from the reasoning effort', async () => {
    const { adapter, calls } = makeAdapterWithFakeFetch([{ content: 'ok' }]);
    const response = await adapter.chat(
      [{ role: 'user', content: 'hi' }],
      undefined,
      { modelName: 'test-model', reasoningEffort: 'medium' },
    );
    expect(response.content).toBe('ok');
    expect(calls[0].body.max_tokens).toBe(8192);
  });

  it('honors an explicit maxTokens override over the effort scaling', async () => {
    const { adapter, calls } = makeAdapterWithFakeFetch([{ content: 'ok' }]);
    await adapter.chat(
      [{ role: 'user', content: 'hi' }],
      undefined,
      { modelName: 'test-model', maxTokens: 321 },
    );
    expect(calls[0].body.max_tokens).toBe(321);
  });

  it('retries once with a scaled budget when hidden reasoning exhausts the completion budget', async () => {
    const { adapter, calls } = makeAdapterWithFakeFetch([
      { content: '', reasoning: 'thinking...', finishReason: 'length' },
      { content: 'visible answer', reasoning: 'thinking...', finishReason: 'stop' },
    ]);
    const response = await adapter.chat(
      [{ role: 'user', content: 'hi' }],
      undefined,
      { modelName: 'test-model' },
    );
    expect(calls).toHaveLength(2);
    expect(calls[1].body.max_tokens).toBeGreaterThan(calls[0].body.max_tokens as number);
    expect(response.content).toBe('visible answer');
  });

  it('keeps hidden reasoning as metadata and flags truncation, never surfacing reasoning as the answer', async () => {
    const { adapter, calls } = makeAdapterWithFakeFetch([
      { content: '', reasoning: 'hidden chain of thought', finishReason: 'length' },
      { content: '', reasoning: 'still hidden', finishReason: 'length' },
    ]);
    const response = await adapter.chat(
      [{ role: 'user', content: 'hi' }],
      undefined,
      { modelName: 'test-model' },
    );
    expect(calls).toHaveLength(2);
    expect(response.content).toBe('');
    expect(response.metadata?.reasoningContent).toBe('hidden chain of thought');
    expect(response.metadata?.truncated).toBe(true);
    expect(response.finishReason).toBe('length');
  });

  it('does not retry when the answer text arrives even with finish_reason=length', async () => {
    const { adapter, calls } = makeAdapterWithFakeFetch([
      { content: 'partial answer', finishReason: 'length' },
    ]);
    const response = await adapter.chat(
      [{ role: 'user', content: 'hi' }],
      undefined,
      { modelName: 'test-model' },
    );
    expect(calls).toHaveLength(1);
    expect(response.content).toBe('partial answer');
    expect(response.finishReason).toBe('length');
  });
});

describe('ZavorthUniversalDynamicAdapter temperature propagation', () => {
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
