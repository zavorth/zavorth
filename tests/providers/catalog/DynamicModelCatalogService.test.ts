import { describe, it, expect } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { DynamicModelCatalogService } from '../../../src/domain/providers/catalog/DynamicModelCatalogService.js';
import { DynamicCostEstimator } from '../../../src/domain/governance/pricing/DynamicCostEstimator.js';

describe('DynamicModelCatalogService', () => {
  it('should load catalog and return providers', () => {
    const providers = DynamicModelCatalogService.getAllProviders();
    expect(providers.length).toBeGreaterThan(0);
    const providerIds = providers.map((p) => p.id.toLowerCase());
    expect(providerIds).toContain('anthropic');
    expect(providerIds).toContain('openai');
  });

  it('should retrieve a specific provider and its models', () => {
    const provider = DynamicModelCatalogService.getProvider('anthropic');
    expect(provider).not.toBeNull();
    expect(provider?.name).toBe('Anthropic');
    expect(Object.keys(provider?.models || {}).length).toBeGreaterThan(0);
  });

  it('should retrieve a model definition with limits and pricing schema', () => {
    const model = DynamicModelCatalogService.getModel('claude-3-7-sonnet-20250219') ||
                  DynamicModelCatalogService.getModel('claude-3-5-sonnet-20241022') ||
                  DynamicModelCatalogService.getModel('gpt-4o');

    expect(model).not.toBeNull();
    expect(model?.cost).toBeDefined();
    expect(model?.cost?.input).toBeGreaterThan(0);
    expect(model?.cost?.output).toBeGreaterThan(0);
  });

  it('should dynamically register a new 187th custom provider at runtime', () => {
    DynamicModelCatalogService.registerProvider({
      id: 'my-custom-corp-ai',
      name: 'Custom Corporate AI',
      api: 'https://ai.internal.corp/v1',
      models: {
        'corp-reasoning-v1': {
          id: 'corp-reasoning-v1',
          name: 'Corporate Reasoning V1',
          reasoning: true,
          limit: { context: 128000, output: 8192 },
          cost: { input: 1.0, output: 4.0, cache_read: 0.1 },
        },
      },
    });

    const retrieved = DynamicModelCatalogService.getProvider('my-custom-corp-ai');
    expect(retrieved).not.toBeNull();
    expect(retrieved?.name).toBe('Custom Corporate AI');

    const model = DynamicModelCatalogService.getModel('corp-reasoning-v1');
    expect(model).not.toBeNull();
    expect(model?.providerName).toBe('Custom Corporate AI');
    expect(model?.reasoning).toBe(true);

    const costResult = DynamicCostEstimator.calculate({
      modelId: 'corp-reasoning-v1',
      inputTokens: 100_000,
      outputTokens: 50_000,
      cacheReadTokens: 40_000,
    });

    expect(costResult.providerName).toBe('Custom Corporate AI');
    expect(costResult.totalCostUsd).toBeGreaterThan(0);
  });

  it('merges a pricing override without replacing model metadata', () => {
    DynamicModelCatalogService.registerProvider({
      id: 'pricing-merge-test',
      name: 'Pricing Merge Test',
      models: {
        'merge-model': {
          id: 'merge-model',
          name: 'Merge Model',
          description: 'Metadata that must survive a price update',
          reasoning: true,
          tool_call: true,
          limit: { context: 128000, output: 8192 },
          cost: { input: 1, output: 4 },
        },
      },
    });

    DynamicModelCatalogService.setModelCost('pricing-merge-test', 'merge-model', {
      input: 2,
      output: 8,
      cache_read: 0.5,
    });

    const model = DynamicModelCatalogService.getModel('merge-model', 'pricing-merge-test');
    expect(model).toMatchObject({
      id: 'merge-model',
      name: 'Merge Model',
      description: 'Metadata that must survive a price update',
      reasoning: true,
      tool_call: true,
      limit: { context: 128000, output: 8192 },
      cost: { input: 2, output: 8, cache_read: 0.5 },
    });
  });

  it('should search models across providers', () => {
    const results = DynamicModelCatalogService.searchModels('claude');
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].name.toLowerCase()).toContain('claude');
  });

  it('should share one in-flight ensureFreshCatalog across concurrent callers', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-catalog-'));
    const cachePath = path.join(dir, 'models.json');
    const source: ModelCatalogSource = {
      id: 'test-source',
      fetchCatalog: async () => ({ providers: new Map(), modelCount: 0 }),
    };
    try {
      const a = DynamicModelCatalogService.ensureFreshCatalog({ source, cachePath });
      const b = DynamicModelCatalogService.ensureFreshCatalog({ source, cachePath });
      expect(a).toBe(b);
      const [ra, rb] = await Promise.all([a, b]);
      expect(ra).toEqual(rb);
      expect(['fresh', 'synced', 'failed']).toContain(ra.status);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
