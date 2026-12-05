import { OnboardingPersonalizationAnswersSchema } from '../../../src/domain/onboarding/contracts/OnboardingJourneyContracts.js';

describe('onboarding avatar contract', () => {
  it.each(['emoji:🦊', 'preset:aurora', 'image:avatar-01HXYZ', 'image:web.extract.image.abc.png'])(
    'accepts the avatar value %s',
    (avatar) => {
      expect(OnboardingPersonalizationAnswersSchema.parse({ avatar })).toEqual({ avatar });
    },
  );

  it('accepts a missing or explicitly empty avatar for backward compatibility', () => {
    expect(OnboardingPersonalizationAnswersSchema.parse({})).toEqual({});
    expect(OnboardingPersonalizationAnswersSchema.parse({ avatar: null })).toEqual({
      avatar: null,
    });
  });

  it.each([
    'https://example.com/avatar.png',
    'emoji:',
    'preset:',
    'preset:Aurora',
    'preset:../escape',
    'image:../../etc/passwd',
    'image:avatar 01',
    'data:image/png;base64,AAAA',
  ])('rejects the unsupported avatar value %s', (avatar) => {
    expect(() => OnboardingPersonalizationAnswersSchema.parse({ avatar })).toThrow();
  });
});
