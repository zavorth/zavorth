import { describe, it, expect } from '@jest/globals';

import { FailurePresentationError } from '../../../../../src/domain/surface/application/failure-presentation/FailurePresentationError.js';
import { classifyFailurePresentation } from '../../../../../src/domain/surface/application/failure-presentation/classifyFailurePresentation.js';

/**
 * An unconfigured media analysis provider surfaces as a typed failure
 * carrying the unified descriptor, never as a raw error string.
 */
describe('Media provider unavailability — unified failure presentation', () => {
  it('classifies a missing multimodal provider configuration as operational', () => {
    const presentation = classifyFailurePresentation({
      operationalCode: 'provider_not_configured',
      providerLabel: 'openai',
      message: 'No vision model available for provider "openai".',
    });

    expect(presentation.taxon).toEqual({
      class: 'operational',
      code: 'provider_not_configured',
    });
    expect(presentation.providerLabel).toBe('openai');
  });

  it('explains the failure in the operator language', () => {
    const presentation = classifyFailurePresentation({
      operationalCode: 'provider_not_configured',
      providerLabel: 'openai',
      message: 'No vision model available for provider "openai".',
    });
    const lines = new FailurePresentationError(presentation).toUserFacingLines();

    expect(lines.join('\n')).toContain('Next step:');
    expect(lines.join('\n')).toContain('zavorth setup');
    expect(presentation.rawCapped).toContain('openai');
  });
});
