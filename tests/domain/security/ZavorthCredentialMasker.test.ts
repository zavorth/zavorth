import { ZavorthCredentialMasker } from '../../../src/domain/security/ZavorthCredentialMasker.js';

describe('ZavorthCredentialMasker', () => {
  let masker: ZavorthCredentialMasker;

  beforeEach(() => {
    masker = new ZavorthCredentialMasker();
  });

  it('registers secrets explicitly and masks/unmasks them accurately', () => {
    const rawSecret = 'super-secret-production-password-9988';
    const placeholder = masker.registerSecret(rawSecret, 'db-password');

    expect(placeholder).toMatch(/^<zv-vault:sec_[0-9a-f]+>$/);

    const text = `Connecting with password: ${rawSecret} to remote cluster`;
    const masked = masker.mask(text);

    expect(masked.maskedText).toContain(placeholder);
    expect(masked.maskedText).not.toContain(rawSecret);

    const unmasked = masker.unmask(masked.maskedText);
    expect(unmasked).toBe(text);
  });

  it('automatically detects and masks OpenAI / Anthropic / GitHub keys', () => {
    const openAiKey = 'sk-proj-1234567890abcdef1234567890abcdef12345678';
    const githubKey = 'ghp_1234567890abcdef1234567890abcdef1234';

    const prompt = `Please use apiKey: "${openAiKey}" and github: "${githubKey}"`;
    const masked = masker.mask(prompt);

    expect(masked.tokensFound).toBeGreaterThanOrEqual(2);
    expect(masked.maskedText).not.toContain(openAiKey);
    expect(masked.maskedText).not.toContain(githubKey);
    expect(masked.maskedText).toContain('<zv-vault:sec_');

    const restored = masker.unmask(masked.maskedText);
    expect(restored).toBe(prompt);
  });

  it('masks nested objects and arrays cleanly without leaking raw secrets', () => {
    const secret = 'sk-test-super-secret-api-token-value-12345';
    const input = {
      config: {
        apiKey: secret,
        models: ['gpt-5', 'claude-4'],
      },
      headers: [`Authorization: Bearer ${secret}`],
    };

    const maskedObj = masker.maskObject(input);
    expect(JSON.stringify(maskedObj)).not.toContain(secret);
    expect(JSON.stringify(maskedObj)).toContain('<zv-vault:sec_');
  });
});
