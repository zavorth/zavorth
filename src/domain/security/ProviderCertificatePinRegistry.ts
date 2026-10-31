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
  readonly issuerCertificate?: PeerCertificateLike;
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
    'bdouggzEk3O21WBi61OTd1tj2wtxNIm60rW1CoqTGUA=',
    'YSoUL4CBzo5aJ/ES9gSZTsavsgtHsiLLnTG+BKUdork=',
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

/**
 * Maximum peer certificates inspected when a pinned host presents a chain.
 * Protects the registry from cyclic or unexpectedly deep issuer links.
 */
const MAX_PINNED_CERTIFICATE_CHAIN_DEPTH = 5;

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
   * Computes the SPKI fingerprints of the peer certificate and its issuer
   * chain. Leaf certificates rotate more often than the issuing intermediates,
   * so a pinned issuer is valid evidence for the presented leaf.
   */
  private collectPresentedFingerprints(cert: PeerCertificateLike): Array<{ base64: string; hex: string }> {
    const fingerprints: Array<{ base64: string; hex: string }> = [];
    const visited = new Set<PeerCertificateLike>();

    let current: PeerCertificateLike | undefined = cert;
    while (current && !visited.has(current) && fingerprints.length < MAX_PINNED_CERTIFICATE_CHAIN_DEPTH) {
      visited.add(current);
      const fingerprint = this.computeSpkiFingerprint(current);
      if (fingerprint) {
        fingerprints.push(fingerprint);
      }
      current = current.issuerCertificate;
    }

    return fingerprints;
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

    // 2. Compute peer SPKI digests for the presented certificate chain
    const fingerprints = this.collectPresentedFingerprints(cert);
    const leafFingerprint = fingerprints[0];
    if (!leafFingerprint) {
      return new Error(`[TLS Pinning] Unable to extract public key or certificate fingerprint for ${hostname}`);
    }

    // 3. Match against static pins if configured for host
    const expectedPins = this.staticPins.get(normalizedHost);
    if (expectedPins && expectedPins.length > 0) {
      const matches = expectedPins.some((pin) =>
        fingerprints.some(
          (fingerprint) =>
            pin === fingerprint.base64 ||
            pin.toLowerCase() === fingerprint.hex.toLowerCase(),
        ),
      );
      if (!matches) {
        return new Error(
          `[TLS Pinning Violation] Certificate presented by ${hostname} does not match any registered SPKI pin (presented: ${leafFingerprint.base64})`,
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
        spkiSha256: leafFingerprint.base64,
        firstObservedAt: now,
        lastVerifiedAt: now,
      });
      return undefined;
    }

    const maxAgeMs = 90 * 24 * 60 * 60 * 1000;
    const isExpired = now - existingTofu.firstObservedAt > maxAgeMs;

    if (existingTofu.spkiSha256 !== leafFingerprint.base64) {
      if (isExpired) {
        // Renewal allowed after audited expiration window
        this.observedTofuPins.set(normalizedHost, {
          host: normalizedHost,
          spkiSha256: leafFingerprint.base64,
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
