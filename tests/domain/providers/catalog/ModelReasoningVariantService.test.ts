import { describe, expect, it } from 'vitest';
import { ModelReasoningVariantService } from '../../../../src/domain/providers/catalog/ModelReasoningVariantService.js';

describe('ModelReasoningVariantService', () => {
  const service = new ModelReasoningVariantService();

  it('returns empty effort levels when reasoning is absent or false without hardcoding model IDs', () => {
    expect(service.resolveEffortLevels({ modelId: 'any-model-id' })).toEqual([]);
    expect(service.resolveEffortLevels({ modelId: 'any-model-id', reasoning: false })).toEqual([]);
  });

  it('prefers catalog-declared reasoningOptions values', () => {
    expect(
      service.resolveEffortLevels({
        modelId: 'custom-thinking-model',
        reasoning: true,
        reasoningOptions: [{ type: 'effort', values: ['none', 'low', 'max'] }],
      }),
    ).toEqual(['none', 'low', 'max']);
  });

  it('falls back to generic low/medium/high only when reasoning: true declares effort without values', () => {
    expect(
      service.resolveEffortLevels({
        modelId: 'custom-effort-model',
        reasoning: true,
        reasoningOptions: [{ type: 'effort' }],
      }),
    ).toEqual(['low', 'medium', 'high']);
  });
});
