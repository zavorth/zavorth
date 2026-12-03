import { containsOnboardingCredentialMaterial } from '../../../src/domain/onboarding/contracts/OnboardingCredentialPolicy.js';

describe('OnboardingCredentialPolicy', () => {
  it.each([
    'sk-proj-abcdefghijklmnopqrstuvwxyz123456',
    'github_pat_abcdefghijklmnopqrstuvwxyz123456',
    'AIzaSyabcdefghijklmnopqrstuvwxyz123456',
    'AKIAABCDEFGHIJKLMNOP',
    'api_key=confidential-value',
    'Bearer abcdefghijklmnopqrs',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJVadQssw5c',
    '-----BEGIN PRIVATE KEY-----',
    '123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  ])('rejects credential-shaped material', (value) => {
    expect(containsOnboardingCredentialMaterial(value)).toBe(true);
  });

  it.each([
    'Aegis',
    'direct',
    'receipt:mission:1',
    'dev-repo-review',
    'pt-BR',
    'accounts/fireworks/models/deepseek-r1',
  ])('allows ordinary onboarding identifiers and answers', (value) => {
    expect(containsOnboardingCredentialMaterial(value)).toBe(false);
  });
});
