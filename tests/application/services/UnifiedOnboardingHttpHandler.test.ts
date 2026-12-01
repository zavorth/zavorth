import { handleUnifiedOnboardingHttpRequest } from '../../../src/application/services/UnifiedOnboardingHttpHandler.js';

describe('UnifiedOnboardingHttpHandler credential boundaries', () => {
  it('returns a sanitized validation error without received credential material', async () => {
    const secret = 'sk-proj-http-validation-secret-123456';
    const result = await handleUnifiedOnboardingHttpRequest({
      method: 'POST',
      pathname: '/api/onboarding/unified',
      searchParams: new URLSearchParams(),
      readBody: async () => ({
        action: 'save_draft',
        actionId: 'invalid-secret-draft',
        expectedRevision: 0,
        draft: {
          step: 'provider',
          providerId: 'openai',
          modelId: secret,
        },
      }),
    });

    expect(result?.status).toBe(400);
    expect(result?.body).toEqual({
      success: false,
      error: {
        code: 'INVALID_ONBOARDING_ACTION',
        message: 'Invalid onboarding action payload.',
      },
    });
    expect(JSON.stringify(result)).not.toContain(secret);
  });
});
