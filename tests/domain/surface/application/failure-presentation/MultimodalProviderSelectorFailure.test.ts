import { describe, it, expect } from '@jest/globals';

import { FailurePresentationError } from '../../../../../src/domain/surface/application/failure-presentation/FailurePresentationError.js';
import { classifyFailurePresentation } from '../../../../../src/domain/surface/application/failure-presentation/classifyFailurePresentation.js';
import {
  resolveConfiguredVisionProvider,
  resolveConfiguredVisionTarget,
} from '../../../../../src/domain/providers/infrastructure/vision/VisionProviderResolution.js';

// The image operation has no configured selection in this hermetic scenario,
// so the seam must fail closed instead of surfacing a raw selection error.
jest.mock('../../../../../src/domain/providers/application/services/ProviderOperationSelection.js', () => {
  const actual = jest.requireActual(
    '../../../../../src/domain/providers/application/services/ProviderOperationSelection.js',
  );
  return {
    ...actual,
    resolveOperationSelection: jest.fn(() => {
      throw new Error('Provider selection is required for operation "image".');
    }),
  };
});

/**
 * Phase U5: the vision resolution seam fails closed (returns null instead of
 * a raw error), and the unified failure presentation carries the descriptor
 * so the situation is never re-derived from the message text downstream.
 */
describe('MultimodalProviderSelector — unified failure (phase U5)', () => {
  it('fails closed when no image operation is configured, never throwing raw', async () => {
    expect(resolveConfiguredVisionTarget()).toBeNull();
    await expect(resolveConfiguredVisionProvider()).resolves.toBeNull();
  });

  it('explains the failure in the operator language', () => {
    const presentation = classifyFailurePresentation({
      operationalCode: 'provider_not_configured',
      providerLabel: 'openai',
      message: 'No vision model available for provider "openai".',
    });
    const lines = new FailurePresentationError(presentation).toUserFacingLines();

    expect(presentation.taxon).toEqual({
      class: 'operational',
      code: 'provider_not_configured',
    });
    expect(lines.join('\n')).toContain('Next step:');
    expect(lines.join('\n')).toContain('zavorth setup');
    expect(presentation.rawCapped).toContain('openai');
  });
});
