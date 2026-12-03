import { ZavorthContextMeterTool } from '../../../../src/domain/ecosystem/tools/ZavorthContextMeterTool.js';
import {
  DynamicModelCatalogService,
  type ModelDefinition,
} from '../../../../src/domain/providers/catalog/DynamicModelCatalogService.js';

describe('ZavorthContextMeterTool', () => {
  it('should return context utilization and estimated costs', async () => {
    // Pricing is catalog evidence: keep the meter assertion hermetic instead
    // of depending on a warm dynamic model cache in the test environment.
    const pricing = jest.spyOn(DynamicModelCatalogService, 'getModel').mockReturnValue({
      id: 'gpt-4o',
      name: 'GPT-4o',
      providerId: 'openai',
      providerName: 'OpenAI',
      open_weights: false,
      cost: { input: 2.5, output: 10, cache_read: 1.25, cache_write: 2.5 },
      limit: { context: 128_000, output: 16_384 },
    } satisfies ModelDefinition);

    try {
      const rawResult = await ZavorthContextMeterTool.execute({
        model: 'gpt-4o',
        promptTokens: 30_000,
        completionTokens: 2_000,
        cacheReadTokens: 10_000,
      });

      const result = JSON.parse(rawResult);
      expect(result.status).toBe('success');
      expect(result.snapshot.model).toBe('gpt-4o');
      expect(result.snapshot.utilizationPercent).toBeGreaterThan(0);
      expect(result.snapshot.estimatedCostUsd).toBeGreaterThan(0);
      expect(result.summaryBar).toContain('[Context:');
    } finally {
      pricing.mockRestore();
    }
  });
});
