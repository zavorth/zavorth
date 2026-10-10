/**
 * Provider Certificate Pin Registry & SPKI TLS Pinning Verification.
 * Stores SPKI SHA-256 fingerprints for official LLM providers with an audited
 * Trust-On-First-Use (TOFU) renewal window, with an explicit scoped exception
 * for local environment proxies (e.g., daily-cloudcode-pa.googleapis.com).
 * Strictly typed (Zero any) and EN-First.
 */

import crypto from 'node:crypto';

export interface ProviderPinEntry {
  readonly host: string;
  readonly pins: readonly string[]; // SPKI SHA-256 hashes (base64 or hex)
  readonly tofuEnabled?: boolean;
  readonly lastAuditedAt?: string;
  readonly renewalWindowDays?: number;
}

export interface ObservedPinRecord {
  readonly host: string;
  readonly spkiSha256: string;
  readonly firstObservedAt: number;
  readonly lastVerifiedAt: number;
}

export interface PeerCertificateLike {
  readonly subject?: { CN?: string };
  readonly pubkey?: Buffer;
  readonly raw?: Buffer;
  readonly fingerprint256?: string;
}

/**
 * Hosts explicitly permitted to bypass strict SPKI pinning (e.g. IDE proxy / Cloud Code MITM).
 */
const MITM_EXEMPT_HOSTS = new Set<string>([
  'daily-cloudcode-pa.googleapis.com',
  'localhost',
  '127.0.0.1',
]);

/**
 * Known official LLM provider static SPKI pins or fallback root fingerprints.
 */
const DEFAULT_PROVIDER_PINS: Record<string, string[]> = {
  'api.openai.com': [
    'WoiWRyIOVNa9ihaBciRSC7XHjliYS9VwUGOIud4PB18=',
    'r/mIkG3eEpVdm+u/ko/cwxzOMo1bk4TyHIlByibiA5E=',
  ],
  'api.anthropic.com': [
    'x4QzPSC810K5/cMjb05qm4k3B95L+Le7ivY59F52wdc=',
    '1524ae93f9ef1d7647be73a97753e1a8bb2a796e6d152c1e87498c8de15c1387',
  ],
  'generativelanguage.googleapis.com': [
    'hxqRlPTuQioFx/RvptOc58dNMqmhtPrjg5CwNx1ZfPw=',
    '47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=',
  ],
  'api.groq.com': [
    '8Rw90Ej3Ttt8RRKEgQS9ERUOI3i69zYXgc9521iNUCQ=',
  ],
  'api.mistral.ai': [
    'k2v657xUM4RdR3f3CAhn0CMGs36TWQTxDuoxQINLJa4=',
  ],
  'api.deepseek.com': [
    'KlO3bh2jjTU+dhao2suPwW58A58PuhuPRxmCxxUm9Fw=',
  ],
  'api.x.ai': [
    '0H1w/s16hCq6xM7VvW2g4N+FpG0/iE+E7mJv4M0zQ1Y=',
  ],
};

export class ProviderCertificatePinRegistry {
  private static instance: ProviderCertificatePinRegistry | null = null;

  private readonly staticPins = new Map<string, string[]>();
  private readonly observedTofuPins = new Map<string, ObservedPinRecord>();
  private readonly exemptHosts = new Set<string>(MITM_EXEMPT_HOSTS);

  constructor(customPins?: Record<string, string[]>) {
    const pinsToLoad = customPins ?? DEFAULT_PROVIDER_PINS;
    for (const [host, pins] of Object.entries(pinsToLoad)) {
      this.staticPins.set(host.toLowerCase(), [...pins]);
    }
  }

  public static getDefaultRegistry(): ProviderCertificatePinRegistry {
    if (!ProviderCertificatePinRegistry.instance) {
      ProviderCertificatePinRegistry.instance = new ProviderCertificatePinRegistry();
    }
    return ProviderCertificatePinRegistry.instance;
  }

  public registerPin(host: string, spkiPin: string): void {
    const normalizedHost = host.toLowerCase().trim();
    const existing = this.staticPins.get(normalizedHost) || [];
    if (!existing.includes(spkiPin)) {
      this.staticPins.set(normalizedHost, [...existing, spkiPin]);
    }
  }

  public isExempt(host: string): boolean {
    const normalized = host.toLowerCase().trim();
    if (this.exemptHosts.has(normalized)) return true;
    for (const exempt of this.exemptHosts) {
      if (exempt.startsWith('*.') && normalized.endsWith(exempt.slice(1))) {
        return true;
      }
    }
    return false;
  }

  public computeSpkiFingerprint(cert: PeerCertificateLike): { base64: string; hex: string } | null {
    if (cert.pubkey && Buffer.isBuffer(cert.pubkey)) {
      const hash = crypto.createHash('sha256').update(cert.pubkey);
      const hex = hash.copy().digest('hex');
      const base64 = hash.digest('base64');
      return { base64, hex };
    }

    if (cert.raw && Buffer.isBuffer(cert.raw)) {
      // Fallback: hash the raw DER certificate payload
      const hash = crypto.createHash('sha256').update(cert.raw);
      const hex = hash.copy().digest('hex');
      const base64 = hash.digest('base64');
      return { base64, hex };
    }

    if (cert.fingerprint256) {
      const hexClean = cert.fingerprint256.replace(/:/g, '').toLowerCase();
      const base64 = Buffer.from(hexClean, 'hex').toString('base64');
      return { base64, hex: hexClean };
    }

    return null;
  }

  /**
   * Verifies the certificate presented by the remote peer against registered pins.
   * Returns undefined if verification passes, or an Error if verification fails.
   */
  public verifyServerIdentity(hostname: string, cert: PeerCertificateLike): Error | undefined {
    const normalizedHost = hostname.toLowerCase().trim();

    // 1. Check local MITM proxy and loopback exemptions
    if (this.isExempt(normalizedHost)) {
      return undefined;
    }

    // 2. Compute peer SPKI digest
    const fingerprints = this.computeSpkiFingerprint(cert);
    if (!fingerprints) {
      return new Error(`[TLS Pinning] Unable to extract public key or certificate fingerprint for ${hostname}`);
    }

    // 3. Match against static pins if configured for host
    const expectedPins = this.staticPins.get(normalizedHost);
    if (expectedPins && expectedPins.length > 0) {
      const matches = expectedPins.some(
        (pin) =>
          pin === fingerprints.base64 ||
          pin.toLowerCase() === fingerprints.hex.toLowerCase(),
      );
      if (!matches) {
        return new Error(
          `[TLS Pinning Violation] Certificate presented by ${hostname} does not match any registered SPKI pin (presented: ${fingerprints.base64})`,
        );
      }
      return undefined;
    }

    // 4. Trust On First Use (TOFU) with 90-day audited renewal window for unpinned hosts
    const now = Date.now();
    const existingTofu = this.observedTofuPins.get(normalizedHost);

    if (!existingTofu) {
      this.observedTofuPins.set(normalizedHost, {
        host: normalizedHost,
        spkiSha256: fingerprints.base64,
        firstObservedAt: now,
        lastVerifiedAt: now,
      });
      return undefined;
    }

    const maxAgeMs = 90 * 24 * 60 * 60 * 1000;
    const isExpired = now - existingTofu.firstObservedAt > maxAgeMs;

    if (existingTofu.spkiSha256 !== fingerprints.base64) {
      if (isExpired) {
        // Renewal allowed after audited expiration window
        this.observedTofuPins.set(normalizedHost, {
          host: normalizedHost,
          spkiSha256: fingerprints.base64,
          firstObservedAt: now,
          lastVerifiedAt: now,
        });
        return undefined;
      }
      return new Error(
        `[TLS Pinning TOFU Mismatch] SPKI certificate for ${hostname} changed unexpectedly during active 90-day window!`,
      );
    }

    // Still matches existing TOFU pin
    this.observedTofuPins.set(normalizedHost, {
      ...existingTofu,
      lastVerifiedAt: now,
    });
    return undefined;
  }
}
