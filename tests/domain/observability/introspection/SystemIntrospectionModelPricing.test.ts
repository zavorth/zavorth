import { describe, it, expect, beforeEach } from '@jest/globals';
import { SystemIntrospectionService } from '../../../../src/domain/observability/introspection/SystemIntrospectionService.js';
import { SystemIntrospectTool } from '../../../../src/domain/ecosystem/tools/SystemIntrospectTool.js';
import { DynamicModelCatalogService } from '../../../../src/domain/providers/catalog/DynamicModelCatalogService.js';
import { SubsystemRegistry } from '../../../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import { ModelPricingSubsystem } from '../../../../src/domain/governance/infrastructure/self-modification/subsystems/ModelPricingSubsystem.js';
import type { SystemIntrospectionView } from '../../../../src/contracts/introspection/SystemIntrospectionContract.js';

describe('SystemIntrospectionModelPricing (Marco 3)', () => {
  beforeEach(() => {
    DynamicModelCatalogService.invalidateCache();
  });

  it('collects models as first-class introspectable resources with rates and limits', async () => {
    // The catalog has no built-in model list by design; seed the fixture so
    // the suite is hermetic on a fresh install/CI (no models.json cache).
    DynamicModelCatalogService.registerModel('openai', {
      id: 'gpt-4o-test',
      name: 'GPT-4o Test',
      open_weights: false,
      cost: { input: 2.5, output: 10 },
      limit: { context: 128000, output: 16384 },
      providerId: 'openai',
      providerName: 'OpenAI',
    });

    const service = new SystemIntrospectionService({ projectRoot: process.cwd() });
    const resources = await service.collectAllResources();

    const modelResources = resources.filter((r) => r.category === 'model');
    expect(modelResources.length).toBeGreaterThan(0);

    const sample = modelResources[0];
    expect(sample.category).toBe('model');
    expect(sample.id).toMatch(/^model:/);
    expect(sample.summary).toContain('LLM Model:');
    expect(sample.metadata).toBeDefined();
    expect(sample.metadata?.cost).toBeDefined();
    expect(typeof (sample.metadata?.cost as { input: number }).input).toBe('number');
  });

  it('introspects specific model by targetId across surfaces and channels', async () => {
    // Hermetic fixture: the catalog cache is optional enrichment and absent in
    // CI, so the queried model is registered instead of borrowed from a host.
    DynamicModelCatalogService.registerModel('anthropic', {
      id: 'claude-3-7-sonnet-20250219',
      name: 'Claude 3.7 Sonnet',
      open_weights: false,
      cost: { input: 3, output: 15 },
      limit: { context: 200000, output: 64000 },
      providerId: 'anthropic',
      providerName: 'Anthropic',
    });

    const service = new SystemIntrospectionService({ projectRoot: process.cwd() });
    const tool = new SystemIntrospectTool(service);

    // 1. Query by exact modelId
    const rawResult = await tool.execute({
      category: 'model',
      targetId: 'claude-3-7-sonnet-20250219',
    });

    const view = JSON.parse(rawResult) as SystemIntrospectionView;
    expect(view.digest).toBeDefined();
    expect(view.resources.length).toBeGreaterThanOrEqual(1);

    const modelResource = view.resources.find(
      (r) =>
        r.category === 'model' &&
        (r.metadata?.modelId?.includes('claude-3-7-sonnet') || r.id.includes('claude-3-7-sonnet')),
    );
    expect(modelResource).toBeDefined();
    expect(modelResource?.metadata?.providerId).toBeDefined();
    expect(modelResource?.metadata?.cost).toBeDefined();

    const cost = modelResource?.metadata?.cost as { input: number; output: number };
    expect(cost.input).toBeGreaterThan(0);
    expect(cost.output).toBeGreaterThan(0);
    expect(modelResource?.summary).toContain(`In: $${cost.input}/1M`);
  });

  it('reflects custom pricing overrides live in introspection', async () => {
    DynamicModelCatalogService.registerModel('google', {
      id: 'gemini-4-argon',
      name: 'Gemini 4 Argon',
      open_weights: false,
      cost: { input: 0, output: 0 },
      limit: { context: 1048576, output: 65536 },
      providerId: 'google',
      providerName: 'Google',
    });
    const registry = new SubsystemRegistry();
    const pricingSubsystem = new ModelPricingSubsystem({
      initialRecords: [
        {
          providerId: 'google',
          modelId: 'gemini-4-argon',
          rates: {
            inputPerMillionUsd: 1.25,
            outputPerMillionUsd: 5.0,
            cacheReadPerMillionUsd: 0.3125,
          },
          contextWindowTokens: 1048576,
          notes: 'Official Google 2026',
          source: 'user_override',
          updatedAt: new Date().toISOString(),
        },
      ],
    });
    registry.register(pricingSubsystem);

    const service = new SystemIntrospectionService({
      subsystemRegistry: registry,
      projectRoot: process.cwd(),
    });
    const tool = new SystemIntrospectTool(service);

    const rawResult = await tool.execute({
      category: 'model',
      targetId: 'gemini-4-argon',
    });

    const view = JSON.parse(rawResult) as SystemIntrospectionView;
    expect(view.resources.length).toBeGreaterThanOrEqual(1);

    const overriddenResource = view.resources.find((r) => r.metadata?.hasOverride === true);
    expect(overriddenResource).toBeDefined();
    expect(overriddenResource?.metadata?.modelId).toBe('gemini-4-argon');
    expect(overriddenResource?.metadata?.providerId).toBe('google');
    expect(overriddenResource?.metadata?.hasOverride).toBe(true);

    const cost = overriddenResource?.metadata?.cost as { input: number; output: number; cache_read?: number };
    expect(cost.input).toBe(1.25);
    expect(cost.output).toBe(5.0);
    expect(cost.cache_read).toBe(0.3125);
    expect(overriddenResource?.summary).toContain('[User Override]');
  });

  it('marks unmetered models as unconfigured with actionable missingRequirements', async () => {
    // Register a model with 0 rates that is not open_weights
    DynamicModelCatalogService.registerModel('test-prov', {
      id: 'unmetered-special-model',
      name: 'Unmetered Special Model',
      open_weights: false,
      cost: { input: 0, output: 0 },
      providerId: 'test-prov',
      providerName: 'Test Provider',
    });

    const service = new SystemIntrospectionService({ projectRoot: process.cwd() });
    const resources = await service.collectAllResources();

    const unmetered = resources.find((r) => r.metadata?.modelId === 'unmetered-special-model');
    expect(unmetered).toBeDefined();
    expect(unmetered?.readiness).toBe('unconfigured');
    expect(unmetered?.metadata?.isUnmetered).toBe(true);
    expect(unmetered?.missingRequirements?.[0]).toContain('Pricing rates unmetered');
  });
});
