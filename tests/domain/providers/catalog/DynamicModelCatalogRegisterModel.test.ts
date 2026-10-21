import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { DynamicModelCatalogService } from '../../../../src/domain/providers/catalog/DynamicModelCatalogService.js';
import type { ModelDefinition, ProviderDefinition } from '../../../../src/domain/providers/catalog/DynamicModelCatalogService.js';

/**
 * Phase E, batch E1: registering a model at runtime must mirror every
 * declared capability. The curated modality rules read these fields, so a
 * dropped field silently removes a model from its modality.
 */
describe('DynamicModelCatalogService.registerModel — phase E batch E1', () => {
  const catalog = new Map<string, ProviderDefinition>();

  afterEach(() => {
    jest.restoreAllMocks();
    catalog.clear();
  });

  function installCatalog(): void {
    jest
      .spyOn(DynamicModelCatalogService, 'loadCatalog')
      .mockReturnValue(catalog);
  }

  it('mirrors the declared capabilities of a registered model', () => {
    installCatalog();
    const model: ModelDefinition = {
      id: 'acme-stt-1',
      name: 'ACME STT',
      providerId: 'acme',
      providerName: 'ACME',
      attachment: true,
      temperature: true,
      open_weights: true,
      structured_output: true,
      tool_call: true,
      reasoning: true,
      modalities: { input: ['audio'], output: ['text'] },
    };

    DynamicModelCatalogService.registerModel('acme', model);

    const registered = catalog.get('acme')?.models['acme-stt-1'];
    expect(registered).toBeDefined();
    expect(registered?.attachment).toBe(true);
    expect(registered?.temperature).toBe(true);
    expect(registered?.open_weights).toBe(true);
    expect(registered?.structured_output).toBe(true);
    expect(registered?.tool_call).toBe(true);
    expect(registered?.reasoning).toBe(true);
    expect(registered?.modalities).toEqual({ input: ['audio'], output: ['text'] });
  });

  it('keeps the modalities of a model registered without an output declaration', () => {
    installCatalog();
    const model: ModelDefinition = {
      id: 'acme-stt-partial',
      name: 'ACME STT Partial',
      providerId: 'acme',
      providerName: 'ACME',
      modalities: { input: ['audio'] },
    };

    DynamicModelCatalogService.registerModel('acme', model);

    expect(catalog.get('acme')?.models['acme-stt-partial'].modalities).toEqual({ input: ['audio'] });
  });
});
