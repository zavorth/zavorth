import {
  assertNoOnboardingCredentialMaterial as assertWebCredentialBoundary,
  sanitizeOnboardingActionForRetry as sanitizeWebRetry,
} from '../../../src/ai-gateway/app/(zavorthControl)/control/onboarding/onboardingClient';
import {
  assertNoOnboardingCredentialMaterial as assertDesktopCredentialBoundary,
  sanitizeOnboardingActionForRetry as sanitizeDesktopRetry,
} from '../../../apps/zavorth-desktop/src/core/onboarding/onboardingClient';

const PROVIDER_SECRET = 'sk-proj-retry-secret-must-not-be-retained';
const CHANNEL_SECRET = '123456789:abcdefghijklmnopqrstuvwxyzABCDEFGHI';

const clients = [
  ['web', sanitizeWebRetry, assertWebCredentialBoundary],
  ['desktop', sanitizeDesktopRetry, assertDesktopCredentialBoundary],
] as const;

describe.each(clients)('%s onboarding operational client', (_name, sanitizeRetry, assertBoundary) => {
  it('retains only non-secret provider intent for a retry', () => {
    const sanitized = sanitizeRetry({
      action: 'apply_step',
      actionId: 'provider-operation',
      expectedRevision: 3,
      operation: {
        step: 'provider',
        providerId: 'openai',
        modelId: 'gpt-5',
        credential: PROVIDER_SECRET,
      },
    });

    expect(sanitized).toEqual({
      action: 'apply_step',
      actionId: 'provider-operation',
      expectedRevision: 3,
      operation: {
        step: 'provider',
        providerId: 'openai',
        modelId: 'gpt-5',
      },
    });
    expect(JSON.stringify(sanitized)).not.toContain(PROVIDER_SECRET);
  });

  it('retains public channel answers but no credentials for a retry', () => {
    const sanitized = sanitizeRetry({
      action: 'apply_step',
      actionId: 'channel-operation',
      expectedRevision: 4,
      operation: {
        step: 'channels',
        channelId: 'telegram',
        mode: 'api',
        answers: { telegram_allowed_user_ids: '123456789' },
        credentials: { telegram_bot_token: CHANNEL_SECRET },
      },
    });

    expect(sanitized).toEqual({
      action: 'apply_step',
      actionId: 'channel-operation',
      expectedRevision: 4,
      operation: {
        step: 'channels',
        channelId: 'telegram',
        mode: 'api',
        answers: { telegram_allowed_user_ids: '123456789' },
        credentials: {},
      },
    });
    expect(JSON.stringify(sanitized)).not.toContain(CHANNEL_SECRET);
  });

  it('allows secrets only in their designated transient operation fields', () => {
    expect(() => assertBoundary({
      action: 'apply_step',
      operation: {
        step: 'provider',
        providerId: 'openai',
        credential: PROVIDER_SECRET,
      },
    })).not.toThrow();
    expect(() => assertBoundary({
      action: 'apply_step',
      operation: {
        step: 'channels',
        channelId: 'telegram',
        answers: {},
        credentials: { telegram_bot_token: CHANNEL_SECRET },
      },
    })).not.toThrow();

    for (const payload of [
      {
        action: 'save_draft',
        draft: { step: 'provider', providerId: 'openai', modelId: PROVIDER_SECRET },
      },
      {
        action: 'apply_step',
        operation: {
          step: 'channels',
          channelId: 'telegram',
          answers: { telegram_allowed_user_ids: CHANNEL_SECRET },
          credentials: {},
        },
      },
    ]) {
      let error: unknown;
      try {
        assertBoundary(payload);
      } catch (caught: unknown) {
        error = caught;
      }
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).not.toContain(PROVIDER_SECRET);
      expect((error as Error).message).not.toContain(CHANNEL_SECRET);
    }
  });
});
