import { describe, it, expect } from '@jest/globals';
import { redactSecretText, redactSecretValue, REDACTED_SECRET, isRedactedText } from '../../../src/domain/security/SecretRedactionService.js';

describe('SecretRedactionService', () => {
  describe('token format prefixes', () => {
    it('redacts Slack tokens (xoxb-, xoxp-, xoxe-, xapp-)', () => {
      expect(redactSecretText('use token xoxb-12345678901234567890')).toContain(REDACTED_SECRET);
      expect(redactSecretText('xoxp-abcdefghijklmnopqrst')).toContain(REDACTED_SECRET);
      expect(redactSecretText('xoxe-newrefresh20chars1234')).toContain(REDACTED_SECRET);
      expect(redactSecretText('xapp-newapptoken20chars12')).toContain(REDACTED_SECRET);
    });

    it('redacts short tokens when length meets minimum', () => {
      expect(redactSecretText('sk-12345678901234567890')).toContain(REDACTED_SECRET);
    });

    it('ignores short sk- sequences that are below minimum length', () => {
      expect(redactSecretText('sk-short')).toBe('sk-short');
    });

    it('redacts GitHub tokens (ghp_, gho_, github_pat_)', () => {
      expect(redactSecretText('ghp_xxxxxxxxxxxxxx20chars')).toContain(REDACTED_SECRET);
      expect(redactSecretText('github_pat_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx')).toContain(REDACTED_SECRET);
    });

    it('redacts GitLab tokens', () => {
      expect(redactSecretText('glpat-xxxxxxxxxxxx20chars')).toContain(REDACTED_SECRET);
    });

    it('redacts Google API keys', () => {
      expect(redactSecretText('AIzaSyDxxxxxxxxxxxxxxxxxxxxxxxxxxxxx30')).toContain(REDACTED_SECRET);
    });

    it('redacts AWS access keys', () => {
      expect(redactSecretText('AKIA1234567890123456')).toContain(REDACTED_SECRET);
      expect(redactSecretText('ASIA9876543210ABCDEF')).toContain(REDACTED_SECRET);
    });
  });

  describe('Discord bot tokens', () => {
    it('redacts Discord bot tokens (24.6.27 segment shape)', () => {
      const discordToken = '123456789012345678901234.MzY4Njk.abcdefghijklmnopqrstuvwxyz12';
      const result = redactSecretText(discordToken);
      expect(result).toContain(REDACTED_SECRET);
      expect(result).not.toContain('MzY4Njk');
    });

    it('ignores short dotted sequences', () => {
      expect(redactSecretText('v1.2.3')).toBe('v1.2.3');
    });
  });

  describe('JWT tokens', () => {
    it('redacts JWT tokens starting with eyJ', () => {
      const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
      const result = redactSecretText(`Bearer ${jwt}`);
      expect(result).toContain(REDACTED_SECRET);
      expect(result).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    });
  });

  describe('Bearer tokens', () => {
    it('redacts Bearer tokens longer than 20 chars', () => {
      expect(redactSecretText('Authorization: Bearer abcdefghijklmnopqrstuvwxyz')).toContain(REDACTED_SECRET);
    });

    it('preserves Bearer prefix', () => {
      const result = redactSecretText('Bearer abcdefghijklmnopqrstuvwxyz');
      expect(result).toContain('Bearer ');
      expect(result).toContain(REDACTED_SECRET);
    });
  });

  describe('hex secrets', () => {
    it('redacts 32+ consecutive hex characters', () => {
      const hex = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6';
      expect(hex.length).toBeGreaterThanOrEqual(32);
      expect(redactSecretText(hex)).toContain(REDACTED_SECRET);
    });

    it('does not redact short hex runs', () => {
      const shortHex = 'a1b2c3d4e5f6a1b2';
      expect(shortHex.length).toBeLessThan(32);
      expect(redactSecretText(shortHex)).toBe(shortHex);
    });
  });

  describe('key=value assignments', () => {
    it('redacts token= assignments', () => {
      const result = redactSecretText('token=sk-testredactiontoken000000000000');
      expect(result).not.toContain('sk-testredactiontoken000000000000');
      expect(result).toContain('token=');
      expect(result).toContain(REDACTED_SECRET);
    });

    it('redacts password: assignments', () => {
      const result = redactSecretText('password: correct-horse-battery-staple');
      expect(result).not.toContain('correct-horse-battery-staple');
      expect(result).toContain(REDACTED_SECRET);
    });

    it('redacts cookie assignments', () => {
      const result = redactSecretText('cookie:session-secret-value-12345678');
      expect(result).toContain(REDACTED_SECRET);
    });

    it('redacts quoted values', () => {
      const result = redactSecretText('secret="my-very-long-and-secret-value-12345678"');
      expect(result).not.toContain('my-very-long-and-secret-value-12345678');
      expect(result).toContain(REDACTED_SECRET);
    });

    it('keeps short values unchanged', () => {
      expect(redactSecretText('token=short')).toBe('token=short');
    });
  });

  describe('private key blocks', () => {
    it('redacts RSA private key blocks', () => {
      const key = '-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA...\n-----END RSA PRIVATE KEY-----';
      const result = redactSecretText(key);
      expect(result).toContain(REDACTED_SECRET);
      expect(result).not.toContain('MIIEpAIBAAKCAQEA');
    });

    it('redacts OPENSSH private key blocks', () => {
      const key = '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAA...\n-----END OPENSSH PRIVATE KEY-----';
      const result = redactSecretText(key);
      expect(result).toContain(REDACTED_SECRET);
    });
  });

  describe('credential URLs', () => {
    it('redacts user:pass in URLs', () => {
      const url = 'postgres://user:secret123456789@localhost:5432/db';
      const result = redactSecretText(url);
      expect(result).not.toContain('secret123456789');
      expect(result).toContain(REDACTED_SECRET);
    });
  });

  describe('redactSecretValue', () => {
    it('handles null and undefined', () => {
      expect(redactSecretValue(null)).toBe('');
      expect(redactSecretValue(undefined)).toBe('');
    });

    it('handles objects via toString', () => {
      expect(redactSecretValue({})).toBe('[object Object]');
    });
  });

  describe('isRedactedText', () => {
    it('recognizes exact redacted marker', () => {
      expect(isRedactedText(REDACTED_SECRET)).toBe(true);
    });

    it('recognizes assignment-style redacted value', () => {
      expect(isRedactedText(`token=${REDACTED_SECRET}`)).toBe(true);
    });

    it('recognizes the upper-case secret marker persisted before the unification', () => {
      expect(isRedactedText('[REDACTED_SECRET]')).toBe(true);
      expect(isRedactedText('promptHash=[REDACTED_SECRET]')).toBe(true);
    });

    it('recognizes the per-surface kind markers', () => {
      expect(isRedactedText('[redacted]')).toBe(true);
      expect(isRedactedText('[redacted token]')).toBe(true);
      expect(isRedactedText('[redacted api key]')).toBe(true);
      expect(isRedactedText('api_key = [redacted github token]')).toBe(true);
    });

    it('recognizes the upper-case kind markers of the PII family', () => {
      expect(isRedactedText('[REDACTED_EMAIL]')).toBe(true);
      expect(isRedactedText('[REDACTED_PATH]')).toBe(true);
    });

    it('rejects plain text', () => {
      expect(isRedactedText('hello')).toBe(false);
      expect(isRedactedText('')).toBe(false);
    });

    it('rejects prose that only mentions a marker', () => {
      expect(isRedactedText('the [redacted] marker hides the value')).toBe(false);
    });
  });
});