import {
  GeminiModelDiscoveryAdapter,
  OpenAiModelDiscoveryAdapter,
  AnthropicModelDiscoveryAdapter,
  XAiModelDiscoveryAdapter,
  DeepSeekModelDiscoveryAdapter,
  ProviderModelDiscoveryRegistry,
  modelHasAnyToken,
} from '../../../src/domain/providers/infrastructure/adapters/ProviderModelDiscoveryAdapters.js';
// Import the defining domain module, not the src/security re-export shim: the shim's
// `export *` getters are non-configurable, so jest.spyOn can only patch the original binding.
import * as safeFetchModule from '../../../src/domain/security/SafeFetchService.js';

describe('ProviderModelDiscoveryAdapters', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.XAI_API_KEY;
    delete process.env.GROK_API_KEY;
    delete process.env.DEEPSEEK_API_KEY;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('modelHasAnyToken', () => {
    it('matches candidate tokens within normalized text', () => {
      expect(modelHasAnyToken('gemini-2.5-pro', ['pro', 'flash'])).toBe(true);
      expect(modelHasAnyToken('gpt-4o-mini', ['mini'])).toBe(true);
      expect(modelHasAnyToken('unknown-model', ['pro', 'mini'])).toBe(false);
    });
  });

  describe('GeminiModelDiscoveryAdapter', () => {
    const adapter = new GeminiModelDiscoveryAdapter();

    it('reports credentials correctly', () => {
      expect(adapter.hasCredentials()).toBe(false);
      process.env.GEMINI_API_KEY = 'test-gemini';
      expect(adapter.hasCredentials()).toBe(true);
    });

    it('parses and tiers discovered gemini models', async () => {
      process.env.GEMINI_API_KEY = 'test-gemini';
      const mockSafeFetch = jest.spyOn(safeFetchModule, 'safeFetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          models: [
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] },
          ],
        }),
      } as unknown as Response);

      const models = await adapter.discoverModels();
      expect(models).toHaveLength(2);
      expect(models[0]).toEqual({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        family: 'gemini',
        tier: 'fast',
        aliases: ['gemini-2.5-flash'],
      });
      expect(models[1]).toEqual({
        provider: 'gemini',
        model: 'gemini-2.5-pro',
        family: 'gemini',
        tier: 'strong',
        aliases: ['gemini-2.5-pro'],
      });
      mockSafeFetch.mockRestore();
    });

    it('returns empty array when api call fails', async () => {
      process.env.GEMINI_API_KEY = 'test-gemini';
      const mockSafeFetch = jest.spyOn(safeFetchModule, 'safeFetch').mockRejectedValueOnce(new Error('Network error'));
      const models = await adapter.discoverModels();
      expect(models).toEqual([]);
      mockSafeFetch.mockRestore();
    });
  });

  describe('OpenAiModelDiscoveryAdapter', () => {
    const adapter = new OpenAiModelDiscoveryAdapter();

    it('reports credentials and parses models', async () => {
      expect(adapter.hasCredentials()).toBe(false);
      process.env.OPENAI_API_KEY = 'test-openai';
      expect(adapter.hasCredentials()).toBe(true);

      const mockSafeFetch = jest.spyOn(safeFetchModule, 'safeFetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [
            { id: 'gpt-4o' },
            { id: 'gpt-4o-mini' },
            { id: 'whisper-1' },
          ],
        }),
      } as unknown as Response);

      const models = await adapter.discoverModels();
      expect(models).toHaveLength(2);
      expect(models[0].tier).toBe('strong');
      expect(models[1].tier).toBe('fast');
      mockSafeFetch.mockRestore();
    });
  });

  describe('AnthropicModelDiscoveryAdapter', () => {
    const adapter = new AnthropicModelDiscoveryAdapter();

    it('reports credentials and parses models', async () => {
      expect(adapter.hasCredentials()).toBe(false);
      process.env.ANTHROPIC_API_KEY = 'test-anthropic';
      expect(adapter.hasCredentials()).toBe(true);

      const mockSafeFetch = jest.spyOn(safeFetchModule, 'safeFetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [
            { id: 'claude-3-5-sonnet-20241022' },
            { id: 'claude-3-5-haiku-20241022' },
          ],
        }),
      } as unknown as Response);

      const models = await adapter.discoverModels();
      expect(models).toHaveLength(2);
      expect(models[0].tier).toBe('strong');
      expect(models[1].tier).toBe('fast');
      mockSafeFetch.mockRestore();
    });
  });

  describe('ProviderModelDiscoveryRegistry', () => {
    it('resolves adapters by ID and aliases', () => {
      const registry = new ProviderModelDiscoveryRegistry();
      expect(registry.getAdapter('gemini')).toBeDefined();
      expect(registry.getAdapter('google')).toBeDefined();
      expect(registry.getAdapter('openai')).toBeDefined();
      expect(registry.getAdapter('anthropic')).toBeDefined();
      expect(registry.getAdapter('xai')).toBeDefined();
      expect(registry.getAdapter('deepseek')).toBeDefined();
    });

    it('discovers only for usable providers with credentials', async () => {
      process.env.OPENAI_API_KEY = 'test-openai';
      const mockSafeFetch = jest.spyOn(safeFetchModule, 'safeFetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          data: [{ id: 'gpt-4o' }],
        }),
      } as unknown as Response);

      const registry = new ProviderModelDiscoveryRegistry();
      const discovered = await registry.discoverAll((name) => name === 'openai');
      expect(discovered).toHaveLength(1);
      expect(discovered[0].provider).toBe('openai');
      mockSafeFetch.mockRestore();
    });
  });
});
