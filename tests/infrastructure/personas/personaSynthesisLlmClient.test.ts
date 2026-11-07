import { RealPersonaSynthesisLlmClient } from '../../../src/infrastructure/personas/PersonaSynthesisLlmClient.js';

describe('RealPersonaSynthesisLlmClient', () => {
  it('routes prompts through the governed runtime and returns content', async () => {
    const calls: { system: string; prompt: string }[] = [];
    const runtime = {
      async synthesize(system: string, prompt: string, _opts?: unknown) {
        calls.push({ system, prompt });
        return { content: '{"id":"x"}', providerName: 'p', modelName: 'm' };
      },
    };
    const client = new RealPersonaSynthesisLlmClient({ runtime: runtime as never });
    await expect(client.completePrompt('make a database bot')).resolves.toBe('{"id":"x"}');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.prompt).toBe('make a database bot');
  });
});
