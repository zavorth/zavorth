import { describe, it, expect, jest, afterEach } from '@jest/globals';

jest.mock('../../../src/domain/security/SafeFetchService.js');
import { safeFetch } from '../../../src/domain/security/SafeFetchService.js';
import { GoogleGenAiAdapter } from '../../../src/domain/providers/infrastructure/adapters/GoogleGenAiAdapter.js';

const mockedSafeFetch = safeFetch as jest.MockedFunction<typeof safeFetch>;

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 });
}

describe('GoogleGenAiAdapter', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should instantiate with Gemini defaults', () => {
    const adapter = new GoogleGenAiAdapter({ apiKey: 'test-gemini-key' });
    expect(adapter.id).toBe('google');
    expect(adapter.name).toContain('Google Gemini');
  });

  it('should list models dynamically from the provider endpoint', async () => {
    const adapter = new GoogleGenAiAdapter({ apiKey: 'test-gemini-key' });
    mockedSafeFetch.mockResolvedValue(jsonResponse({
      models: [
        { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' },
        { name: 'models/gemini-2.5-pro' },
      ],
    }));
    const models = await adapter.listModels();
    expect(models.map((m) => m.id)).toEqual(['gemini-2.5-flash', 'gemini-2.5-pro']);
    expect(models[0].displayName).toBe('Gemini 2.5 Flash');
    expect(models[1].displayName).toBe('gemini-2.5-pro');
  });

  it('should return no models when the endpoint is unavailable', async () => {
    const adapter = new GoogleGenAiAdapter();
    mockedSafeFetch.mockResolvedValue(new Response('quota', { status: 403 }));
    expect(await adapter.listModels()).toEqual([]);
  });
});
