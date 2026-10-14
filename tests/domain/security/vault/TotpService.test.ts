import { describe, it, expect } from '@jest/globals';
import { TotpService, decodeBase32 } from '../../../../src/domain/security/vault/TotpService.js';

describe('TotpService', () => {
  const testSecretBase32 = 'JBSWY3DPEHPK3PXP'; // "Hello!\xde\xad\xbe\xef"

  it('decodes base32 strings correctly', () => {
    const decoded = decodeBase32('JBSWY3DPEHPK3PXP');
    expect(decoded.length).toBe(10);
    expect(decoded.toString('utf8').startsWith('Hello!')).toBe(true);

    // Empty or padding handling
    expect(decodeBase32('').length).toBe(0);
    expect(decodeBase32('====').length).toBe(0);
  });

  it('generates a 6-digit token with valid expiration window', () => {
    const service = new TotpService();
    const result = service.generate(testSecretBase32, 1000000000);

    expect(result.token).toMatch(/^\d{6}$/);
    expect(result.period).toBe(30);
    expect(result.expiresInSeconds).toBeGreaterThan(0);
    expect(result.expiresInSeconds).toBeLessThanOrEqual(30);
  });

  it('generates consistent tokens for timestamps within the same period', () => {
    const service = new TotpService();
    const res1 = service.generate(testSecretBase32, 1600000000000);
    const res2 = service.generate(testSecretBase32, 1600000010000); // 10s later in 30s window

    expect(res1.token).toBe(res2.token);
  });

  it('verifies valid token within current window', () => {
    const service = new TotpService();
    const timestamp = 1672531199000;
    const { token } = service.generate(testSecretBase32, timestamp);

    expect(service.verify(testSecretBase32, token, timestamp)).toBe(true);
    expect(service.verify(testSecretBase32, '000000', timestamp)).toBe(false);
  });

  it('tolerates small clock drift within configured window', () => {
    const service = new TotpService();
    const t0 = 1600000000000;
    const { token } = service.generate(testSecretBase32, t0);

    // 25s later, next period
    const tNext = t0 + 35000;
    // With window: 1, should still verify
    expect(service.verify(testSecretBase32, token, tNext, { window: 1 })).toBe(true);
    // With window: 0, out-of-period token must fail
    expect(service.verify(testSecretBase32, token, tNext, { window: 0 })).toBe(false);
  });

  it('supports custom digits and algorithms (sha256, sha512)', () => {
    const sha256Service = new TotpService({ algorithm: 'sha256', digits: 8 });
    const result = sha256Service.generate(testSecretBase32, 1600000000000);

    expect(result.token).toMatch(/^\d{8}$/);
    expect(sha256Service.verify(testSecretBase32, result.token, 1600000000000)).toBe(true);
  });
});
