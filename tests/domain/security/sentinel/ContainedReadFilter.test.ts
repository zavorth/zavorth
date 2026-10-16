import { CONTAINED_REDACTED_TOKEN, isMaskedContainedText, maskContainedText } from '../../../../src/domain/security/sentinel/ContainedReadFilter.js';
import { TaintSourceRegistry } from '../../../../src/domain/security/sentinel/TaintSourceRegistry.js';

describe('ContainedReadFilter (Phase 4 DLP)', () => {
  it('masks provider API keys with the canonical token', () => {
    const masked = maskContainedText('config:\nOPENAI_API_KEY=sk-live-abcdef1234567890\nok=1\n');
    expect(masked).toContain('OPENAI_API_KEY=[REDACTED]');
    expect(masked).not.toContain('sk-live-abcdef1234567890');
    expect(masked).toContain('ok=1');
    expect(isMaskedContainedText(masked)).toBe(true);
  });

  it('masks private key blocks and JWT-shaped tokens', () => {
    const key = '-----BEGIN RSA PRIVATE KEY-----\nMIIBOgIBAAJBAKq7\n-----END RSA PRIVATE KEY-----';
    const maskedKey = maskContainedText(`deploy key:\n${key}\ndone`);
    expect(maskedKey).not.toContain('MIIBOgIBAAJBAKq7');
    expect(maskedKey).toContain(CONTAINED_REDACTED_TOKEN);
    expect(maskedKey).toContain('done');

    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    const maskedJwt = maskContainedText(`token ${jwt} end`);
    expect(maskedJwt).not.toContain(jwt);
    expect(maskedJwt).toContain(CONTAINED_REDACTED_TOKEN);
  });

  it('leaves clean text untouched', () => {
    const clean = 'The quarterly report shows 12% growth across regions.';
    expect(maskContainedText(clean)).toBe(clean);
  });
});

describe('TaintSourceRegistry (dynamic sources, zero closed enums)', () => {
  it('ships the historical ingestion points with severities', () => {
    const registry = new TaintSourceRegistry(() => 1_000);
    for (const source of ['browser', 'email', 'channel_message', 'external_file', 'web_fetch']) {
      expect(registry.isKnownSource(source)).toBe(true);
    }
    expect(registry.resolveSeverity('external_file')).toBe('high');
    expect(registry.resolveSeverity('browser')).toBe('elevated');
  });

  it('registers a brand-new source at runtime without touching the core', () => {
    const registry = new TaintSourceRegistry(() => 1_000);
    expect(registry.isKnownSource('voice-call-transcript')).toBe(false);
    expect(registry.registerSource({
      id: 'voice-call-transcript',
      label: 'Voice call transcript',
      intrinsicSeverity: 'high',
    })).toBe(true);
    expect(registry.isKnownSource('voice-call-transcript')).toBe(true);
    expect(registry.resolveSeverity('voice-call-transcript')).toBe('high');
  });

  it('fail-closes unknown sources to the safe default and refuses junk ids', () => {
    const registry = new TaintSourceRegistry(() => 1_000);
    expect(registry.resolveSeverity('something-from-the-future')).toBe('elevated');
    expect(registry.registerSource({ id: '   ', label: 'junk', intrinsicSeverity: 'low' })).toBe(false);
  });
});
