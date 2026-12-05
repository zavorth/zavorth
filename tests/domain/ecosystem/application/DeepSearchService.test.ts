import { search } from 'duck-duck-scrape';
jest.mock('duck-duck-scrape', () => ({
  search: jest.fn(),
  SafeSearchType: { OFF: 'off' },
}));


import { DeepSearchService } from '../../../../src/domain/ecosystem/application/DeepSearchService.js';
import { config } from '../../../../src/shared/config/index';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('DeepSearchService', () => {
  const originalGeminiProviderSettings = config.providers.gemini;
  const hadGeminiProviderSettings = Object.prototype.hasOwnProperty.call(config.providers, 'gemini');
  const originalDeepseek = config.deepseekApiKey;
  const originalOpenAI = config.openaiApiKey;
  const originalOpenRouter = config.openRouterApiKey;
  const originalPuter = config.puterAuthToken;
  const originalAIGatewayBaseUrl = config.AIGatewayBaseUrl;

  beforeEach(() => {
    config.providers.gemini = { apiKey: '', keyPool: [], baseUrl: '', extra: {} };
    (asPartial(config)).deepseekApiKey = '';
    (asPartial(config)).openaiApiKey = '';
    (asPartial(config)).openRouterApiKey = '';
    (asPartial(config)).puterAuthToken = '';
    (asPartial(config)).AIGatewayBaseUrl = '';
  });

  afterEach(() => {
    if (hadGeminiProviderSettings) {
      config.providers.gemini = originalGeminiProviderSettings;
    } else {
      delete config.providers.gemini;
    }
    (asPartial(config)).deepseekApiKey = originalDeepseek;
    (asPartial(config)).openaiApiKey = originalOpenAI;
    (asPartial(config)).openRouterApiKey = originalOpenRouter;
    (asPartial(config)).puterAuthToken = originalPuter;
    (asPartial(config)).AIGatewayBaseUrl = originalAIGatewayBaseUrl;
    jest.clearAllMocks();
  });

  it('falls back to formatted raw DuckDuckGo results when no summarizer is available', async () => {
    (search as jest.Mock).mockResolvedValue({
      results: [
        {
          title: 'ExternalExecutor',
          url: 'https://example.com/external_executor',
          description: 'Search summary.',
        },
      ],
    });

    const service = new DeepSearchService(asPartial({ log: jest.fn() }));
    const result = await service.research('external_executor');

    expect(result).toContain('QUALITY_GATE: evidence_sources_ranked');
    expect(result).toContain('1. ExternalExecutor');
    expect(result).toContain('https://example.com/external_executor');
  });
});
