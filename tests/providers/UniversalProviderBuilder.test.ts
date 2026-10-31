import { resolveUniversalDefaultModel } from '../../src/domain/providers/infrastructure/adapters/UniversalProviderBuilder.js';

describe('resolveUniversalDefaultModel', () => {
  it('returns the provider manifest default when the provider declares one', () => {
    expect(resolveUniversalDefaultModel('qwen')).toBe('qwen-2.5-72b-instruct');
  });

  it('treats a provider without any configured conversational model as having no default', () => {
    expect(resolveUniversalDefaultModel('definitely-not-a-provider')).toBe('');
  });
});
