
import { jest } from '@jest/globals';
import { ProviderFactory } from '../../src/domain/providers/infrastructure/adapters/ProviderFactory';
import {
  resolveProviderCapabilities,
  resolveProviderUnitPrices,
} from '../../src/domain/providers/infrastructure/adapters/UniversalProviderBuilder';
import { DynamicModelCatalogService } from '../../src/domain/providers/catalog/DynamicModelCatalogService';

describe('ProviderFactory dedicated provider routing', () => {
  afterEach(() => {
    ProviderFactory.clearCache();
    jest.restoreAllMocks();
  });

  it.each(['groq', 'xai', 'mistral', 'cerebras', 'together'])(
    'routes %s through its dedicated provider class instead of the generic OpenAI-compatible adapter',
    (providerName) => {
      const target = ProviderFactory.resolveRuntimeTarget(providerName);

      expect(target.providerName).toBe(providerName);
      expect(target.adapterKind).toBe('openai_compatible');
      expect(target.firstClassProvider).toBe(true);
    },
  );

  it('keeps a statically registered provider supported when the catalog cache is missing', () => {
    jest
      .spyOn(DynamicModelCatalogService, 'getProvider')
      .mockImplementation(() => {
        throw new Error('Model catalog is empty: no models.json cache found.');
      });

    const target = ProviderFactory.resolveRuntimeTarget('gemini');

    expect(target.providerName).toBe('gemini');
    expect(target.runtimeSupported).toBe(true);
    expect(target.firstClassProvider).toBe(true);
  });

  it('resolves provider capabilities without the catalog cache', () => {
    jest
      .spyOn(DynamicModelCatalogService, 'getModel')
      .mockImplementation(() => {
        throw new Error('Model catalog is empty: no models.json cache found.');
      });
    jest
      .spyOn(DynamicModelCatalogService, 'getModelVariants')
      .mockImplementation(() => {
        throw new Error('Model catalog is empty: no models.json cache found.');
      });

    const resolved = resolveProviderCapabilities(
      'gemini',
      'gemini_native',
      'gemini-2.5-pro',
      { vision: true },
    );

    expect(resolved.capabilities).toBeDefined();
    expect(resolved.capabilities.vision).toBe(true);
    expect(resolved.pluginVision).toBe(true);
  });

  it('omits unit prices when the catalog cache is missing', () => {
    jest
      .spyOn(DynamicModelCatalogService, 'getModel')
      .mockImplementation(() => {
        throw new Error('Model catalog is empty: no models.json cache found.');
      });

    expect(resolveProviderUnitPrices('gemini', 'gemini-2.5-pro')).toBeUndefined();
  });
});
