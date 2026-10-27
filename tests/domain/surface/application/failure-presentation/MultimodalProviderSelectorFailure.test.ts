import { describe, it, expect } from '@jest/globals';

import { FailurePresentationError } from '../../../../../src/domain/surface/application/failure-presentation/FailurePresentationError.js';
import { classifyFailurePresentation } from '../../../../../src/domain/surface/application/failure-presentation/classifyFailurePresentation.js';
import { callVisionProvider } from '../../../../../src/domain/providers/infrastructure/adapters/MultimodalProviderSelector.js';

/**
 * Phase U5: the multimodal selector raises a typed failure carrying the
 * unified descriptor instead of a raw English error, so the situation is
 * never re-derived from the message text downstream.
 */
describe('MultimodalProviderSelector — unified failure (phase U5)', () => {
  it('raises a failure carrying the descriptor when no model is available', async () => {
    let raised: unknown = null;
    try {
      // Resolves the model before any transport work, so this fails fast.
      await callVisionProvider(
        { id: 'openai', name: 'OpenAI', capabilities: ['vision'], apiKeyEnv: 'OPENAI_API_KEY', baseUrl: 'https://api.openai.com/v1', maxFileSizeMB: 25 },
        'AAAA',
        'image/png',
        'describe',
        'test-key',
      );
    } catch (error: unknown) {
      raised = error;
    }

    expect(raised).toBeInstanceOf(FailurePresentationError);
    const failure = raised as FailurePresentationError;
    expect(failure.presentation.taxon).toEqual({
      class: 'operational',
      code: 'provider_not_configured',
    });
    expect(failure.presentation.providerLabel).toBe('openai');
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
