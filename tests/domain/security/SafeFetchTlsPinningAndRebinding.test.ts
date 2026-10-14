import {
  ProviderCertificatePinRegistry,
  type PeerCertificateLike,
} from '../../../src/domain/security/ProviderCertificatePinRegistry.js';
import { safeFetch } from '../../../src/domain/security/SafeFetchService.js';
import { sanitizedProviderFetch } from '../../../src/domain/security/SanitizedProviderFetch.js';

describe('Marco 0 — Frente 2: Network Security, TLS Pinning & SafeFetch Hardening', () => {
  describe('ProviderCertificatePinRegistry: SPKI Pinning & TOFU Window', () => {
    let registry: ProviderCertificatePinRegistry;

    beforeEach(() => {
      registry = new ProviderCertificatePinRegistry({
        'api.openai.com': ['WoiWRyIOVNa9ihaBciRSC7XHjliYS9VwUGOIud4PB18='],
        'api.anthropic.com': ['x4QzPSC810K5/cMjb05qm4k3B95L+Le7ivY59F52wdc='],
      });
    });

    it('passes when peer certificate matches registered SPKI pin', () => {
      const mockCert: PeerCertificateLike = {
        fingerprint256: '5a88914b220e556f35b3e264732452ecb7261b8f',
        raw: Buffer.from('mock-valid-cert-der-data'),
      };

      // Register the expected pin matching mockCert's raw hash
      const computed = registry.computeSpkiFingerprint(mockCert);
      expect(computed).not.toBeNull();
      registry.registerPin('custom.provider.ai', computed!.base64);

      const error = registry.verifyServerIdentity('custom.provider.ai', mockCert);
      expect(error).toBeUndefined();
    });

    it('fails closed when peer certificate does not match registered SPKI pin', () => {
      const mockCert: PeerCertificateLike = {
        raw: Buffer.from('rogue-or-compromised-certificate'),
      };

      const error = registry.verifyServerIdentity('api.openai.com', mockCert);
      expect(error).toBeDefined();
      expect(error!.message).toContain('[TLS Pinning Violation]');
      expect(error!.message).toContain('does not match any registered SPKI pin');
    });

    it('explicitly exempts local MITM environment proxy (daily-cloudcode-pa.googleapis.com)', () => {
      const untrustedSelfSignedCert: PeerCertificateLike = {
        raw: Buffer.from('self-signed-local-proxy-mitm-cert'),
      };

      expect(registry.isExempt('daily-cloudcode-pa.googleapis.com')).toBe(true);
      const error = registry.verifyServerIdentity(
        'daily-cloudcode-pa.googleapis.com',
        untrustedSelfSignedCert,
      );
      // Must pass without throwing or returning an error
      expect(error).toBeUndefined();
    });

    it('records and verifies Trust-On-First-Use (TOFU) for unpinned hosts, blocking mid-window changes', () => {
      const initialCert: PeerCertificateLike = {
        raw: Buffer.from('tofu-initial-peer-cert'),
      };

      // First connection registers TOFU pin
      const firstError = registry.verifyServerIdentity('api.together.xyz', initialCert);
      expect(firstError).toBeUndefined();

      // Subsequent connection with same cert passes
      const secondError = registry.verifyServerIdentity('api.together.xyz', initialCert);
      expect(secondError).toBeUndefined();

      // Unexpected certificate replacement within 90-day window fails
      const changedCert: PeerCertificateLike = {
        raw: Buffer.from('tofu-unexpectedly-changed-cert'),
      };
      const mismatchError = registry.verifyServerIdentity('api.together.xyz', changedCert);
      expect(mismatchError).toBeDefined();
      expect(mismatchError!.message).toContain('[TLS Pinning TOFU Mismatch]');
    });
  });

  describe('SafeFetchService: HTTPS Enforcement & Secure Egress', () => {
    it('rejects plain HTTP public targets by default when forceHttps is active', async () => {
      await expect(
        safeFetch('http://api.openai.com/v1/models', {}, {
          fetchImpl: jest.fn(),
        }),
      ).rejects.toThrow(/must use HTTPS/);
    });

    it('permits HTTP when allowLoopback is explicitly configured for local services', async () => {
      const mockFetch = jest.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      const response = await safeFetch('http://127.0.0.1:8080/health', {}, {
        allowLoopback: true,
        fetchImpl: mockFetch,
      });

      expect(response.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('detects and blocks redirect loops cleanly', async () => {
      const redirectResponse = new Response(null, {
        status: 302,
        headers: { location: 'https://api.openai.com/v1/loop' },
      });

      const mockFetch = jest.fn().mockResolvedValue(redirectResponse);

      await expect(
        safeFetch('https://api.openai.com/v1/loop', {}, {
          fetchImpl: mockFetch,
        }),
      ).rejects.toThrow(/redirect loop blocked/);
    });
  });

  describe('SanitizedProviderFetch: SafeFetch Delegation', () => {
    it('delegates provider calls through safeFetch with provider service context', async () => {
      const mockResponse = new Response(JSON.stringify({ model: 'gpt-4o' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
      const mockFetch = jest.fn().mockResolvedValue(mockResponse);

      const result = await sanitizedProviderFetch(
        'https://api.openai.com/v1/chat/completions',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: 'hello' }),
        },
        {
          fetchImpl: mockFetch,
        },
      );

      expect(result).toBeDefined();
      expect(result.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('blocks private or loopback provider egress targets by default', async () => {
      await expect(
        sanitizedProviderFetch('http://169.254.169.254/latest/meta-data/'),
      ).rejects.toThrow();
    });
  });
});
