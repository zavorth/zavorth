import fs from 'node:fs';
import path from 'node:path';
import { createHmac, createPublicKey, timingSafeEqual, verify as cryptoVerify } from 'node:crypto';
import type {
  CapabilityLane,
  ZavorthCatalogEntry,
} from '../../../contracts/catalog/ZavorthCatalogManifestContract.js';
import {
  computeContentHash,
  normalizeCatalogEntry,
} from '../../../contracts/catalog/ZavorthCatalogManifestContract.js';

export type FederationSourceType = 'bundled' | 'local' | 'lan_peer' | 'org' | 'public_federated';

export interface FederationSource {
  readonly id: string;
  readonly type: FederationSourceType;
  readonly location: string;
  readonly defaultTrust: number;
  readonly isLocal: boolean;
}

export interface CatalogAttestation {
  readonly signerId: string;
  readonly signature: string;
  readonly timestamp: string;
  readonly note?: string;
}

export interface TransitiveTrustEvaluation {
  readonly trusted: boolean;
  readonly score: number;
  readonly chain: readonly string[];
  readonly reason: string;
}

export interface LanePromotionEvidence {
  readonly invocations: number;
  readonly errorRate: number;
  readonly avgLatencyMs: number;
}

export interface LanePromotionResult {
  readonly eligible: boolean;
  readonly targetLane: CapabilityLane;
  readonly reason: string;
}

export interface EnterpriseTrustPolicy {
  readonly minTrustScore: number;
  readonly allowedSigners?: readonly string[];
  readonly deniedSigners?: readonly string[];
}

export interface PantheonFederationOptions {
  readonly trustedSigners?: Readonly<Record<string, number>>;
  readonly trustedPublicKeys?: Readonly<Record<string, string>>;
  readonly defaultPolicy?: EnterpriseTrustPolicy;
  readonly sources?: readonly FederationSource[];
  readonly remoteFetcher?: (source: FederationSource) => Promise<readonly ZavorthCatalogEntry[]>;
}

export function verifyCryptographicSignature(
  contentHash: string,
  signature: string,
  publicKeyOrSecret: string,
): boolean {
  if (!signature || !publicKeyOrSecret) return false;
  try {
    if (publicKeyOrSecret.includes('BEGIN PUBLIC KEY') || publicKeyOrSecret.includes('BEGIN CERTIFICATE')) {
      const pubKey = createPublicKey(publicKeyOrSecret);
      return cryptoVerify(null, Buffer.from(contentHash, 'utf8'), pubKey, Buffer.from(signature, 'hex'));
    }
    const expected = createHmac('sha256', publicKeyOrSecret).update(contentHash).digest('hex');
    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(signature.toLowerCase(), 'utf8');
    return expectedBuf.length === actualBuf.length && timingSafeEqual(expectedBuf, actualBuf);
  } catch {
    return false;
  }
}

export class PantheonFederationService {
  private readonly sources: Map<string, FederationSource> = new Map();
  private readonly localGraph: Map<string, ZavorthCatalogEntry> = new Map();
  private readonly attestations: Map<string, CatalogAttestation[]> = new Map();
  private readonly trustedSigners: Map<string, number> = new Map();
  private readonly trustedPublicKeys: Map<string, string> = new Map();
  private readonly defaultPolicy: EnterpriseTrustPolicy;
  private readonly remoteFetcher?: (source: FederationSource) => Promise<readonly ZavorthCatalogEntry[]>;
  private lastSyncWarnings: readonly string[] = [];

  constructor(options: PantheonFederationOptions = {}) {
    this.defaultPolicy = options.defaultPolicy ?? { minTrustScore: 0.6 };
    this.remoteFetcher = options.remoteFetcher;

    if (options.trustedSigners) {
      for (const [signer, score] of Object.entries(options.trustedSigners)) {
        this.trustedSigners.set(signer, Math.max(0, Math.min(1, score)));
      }
    }

    if (options.trustedPublicKeys) {
      for (const [signer, key] of Object.entries(options.trustedPublicKeys)) {
        this.trustedPublicKeys.set(signer, key);
      }
    }

    if (options.sources && options.sources.length > 0) {
      for (const src of options.sources) {
        this.sources.set(src.id, src);
      }
    } else {
      this.initDefaultDiscoverySources();
    }
  }

  private initDefaultDiscoverySources(): void {
    this.sources.set('bundled', {
      id: 'bundled',
      type: 'bundled',
      location: 'plugins/catalog/zavorth-curated.json',
      defaultTrust: 1.0,
      isLocal: true,
    });
    this.sources.set('local_store', {
      id: 'local_store',
      type: 'local',
      location: '.zavorth/capabilities',
      defaultTrust: 1.0,
      isLocal: true,
    });
    const orgEnv = process.env.ZAVORTH_ORG_CATALOG_URL;
    if (orgEnv && orgEnv.trim()) {
      this.sources.set('org', {
        id: 'org',
        type: 'org',
        location: orgEnv.trim(),
        defaultTrust: 0.9,
        isLocal: false,
      });
    }
    this.sources.set('public_federated', {
      id: 'public_federated',
      type: 'public_federated',
      location: 'https://federation.zavorth.org/catalog.json',
      defaultTrust: 0.5,
      isLocal: false,
    });
  }

  public registerSource(source: FederationSource): void {
    this.sources.set(source.id, source);
  }

  public listSources(): readonly FederationSource[] {
    return Array.from(this.sources.values());
  }

  public listCapabilities(): readonly ZavorthCatalogEntry[] {
    const unique = new Map<string, ZavorthCatalogEntry>();
    for (const entry of this.localGraph.values()) {
      unique.set(entry.contentHash, entry);
    }
    return Array.from(unique.values());
  }

  public registerLocalCapability(entry: ZavorthCatalogEntry, contentBuffer?: Buffer | string): string {
    const normalized = normalizeCatalogEntry(entry);
    if (contentBuffer) {
      const calculatedHash = computeContentHash(contentBuffer);
      if (calculatedHash.toLowerCase() !== normalized.contentHash.toLowerCase()) {
        throw new Error(
          `Content hash mismatch for entry "${normalized.id}": declared ${normalized.contentHash} vs actual ${calculatedHash}`,
        );
      }
    }
    this.localGraph.set(normalized.contentHash, normalized);
    this.localGraph.set(normalized.id, normalized);
    return normalized.contentHash;
  }

  public getCapabilityByHashOrId(identifier: string): ZavorthCatalogEntry | null {
    return this.localGraph.get(identifier) ?? null;
  }

  public addAttestation(contentHash: string, attestation: CatalogAttestation): void {
    const list = this.attestations.get(contentHash) ?? [];
    list.push(attestation);
    this.attestations.set(contentHash, list);
  }

  public evaluateTransitiveTrust(
    contentHash: string,
    policy: EnterpriseTrustPolicy = this.defaultPolicy,
  ): TransitiveTrustEvaluation {
    const entry = this.localGraph.get(contentHash);
    const attestations = this.attestations.get(contentHash) ?? [];

    if (entry?.source === 'bundled' || entry?.publisher === 'zavorth:official') {
      return {
        trusted: true,
        score: 1.0,
        chain: ['root:bundled'],
        reason: 'First-party bundled capability has root trust.',
      };
    }

    if (attestations.length === 0) {
      const isTrusted = 0 >= policy.minTrustScore;
      return {
        trusted: isTrusted,
        score: 0.0,
        chain: [],
        reason: 'Unsigned and un-attested capability; zero trust score.',
      };
    }

    let maxScore = 0;
    let strongestSigner = '';
    const chain: string[] = [];
    const bases = new Set<'cryptographic' | 'trust-registration'>();
    let ignoredAttestations = 0;

    for (const att of this.attestations.get(contentHash) ?? []) {
      if (policy.deniedSigners?.includes(att.signerId)) {
        return {
          trusted: false,
          score: 0.0,
          chain: [att.signerId],
          reason: `Signer "${att.signerId}" is explicitly denied by enterprise policy.`,
        };
      }

      if (policy.allowedSigners && !policy.allowedSigners.includes(att.signerId)) {
        continue;
      }

      const registeredKey = this.trustedPublicKeys.get(att.signerId);
      let cryptographicallyVerified = false;
      if (registeredKey) {
        const signatureValid = verifyCryptographicSignature(contentHash, att.signature, registeredKey);
        if (!signatureValid) {
          continue;
        }
        cryptographicallyVerified = true;
      } else if (!this.trustedSigners.has(att.signerId)) {
        ignoredAttestations += 1;
        continue;
      }

      const registeredScore = this.trustedSigners.get(att.signerId);
      const contribution = registeredScore !== undefined ? registeredScore : cryptographicallyVerified ? 0.5 : 0;
      if (registeredScore !== undefined) {
        bases.add('trust-registration');
      }
      if (cryptographicallyVerified) {
        bases.add('cryptographic');
      }
      if (contribution > maxScore) {
        maxScore = contribution;
        strongestSigner = att.signerId;
      }
    }

    if (strongestSigner) {
      chain.push(strongestSigner);
    }

    const trusted = maxScore >= policy.minTrustScore;
    const basisNote = bases.size > 0 ? ` Basis: ${Array.from(bases).join(' + ')}.` : '';
    const ignoredNote =
      ignoredAttestations > 0
        ? ` ${ignoredAttestations} attestation(s) ignored: no registered key and no trust registration.`
        : '';
    return {
      trusted,
      score: maxScore,
      chain,
      reason: trusted
        ? `Trust score ${maxScore.toFixed(2)} meets threshold ${policy.minTrustScore.toFixed(2)} via [${chain.join(' -> ')}].${basisNote}${ignoredNote}`
        : `Trust score ${maxScore.toFixed(2)} is below minimum threshold ${policy.minTrustScore.toFixed(2)}.${ignoredNote}`,
    };
  }

  public evaluateLanePromotion(
    currentLane: CapabilityLane,
    evidence: LanePromotionEvidence,
  ): LanePromotionResult {
    if (currentLane === 'experimental') {
      if (evidence.invocations >= 10 && evidence.errorRate <= 0.1) {
        return {
          eligible: true,
          targetLane: 'canary',
          reason: `Passed experimental trial (${evidence.invocations} runs with ${(evidence.errorRate * 100).toFixed(1)}% error rate).`,
        };
      }
      return {
        eligible: false,
        targetLane: 'experimental',
        reason: `Insufficient trial evidence: requires >= 10 runs and <= 10% errors (observed ${evidence.invocations} runs, ${(evidence.errorRate * 100).toFixed(1)}% errors).`,
      };
    }

    if (currentLane === 'canary') {
      if (evidence.invocations >= 50 && evidence.errorRate <= 0.02 && evidence.avgLatencyMs < 2000) {
        return {
          eligible: true,
          targetLane: 'stable',
          reason: `Qualified for stable lane (${evidence.invocations} invocations, ${(evidence.errorRate * 100).toFixed(1)}% error rate, ${evidence.avgLatencyMs}ms latency).`,
        };
      }
      return {
        eligible: false,
        targetLane: 'canary',
        reason: `Canary requirements not met: requires >= 50 invocations, <= 2% error rate, and < 2000ms latency.`,
      };
    }

    return {
      eligible: false,
      targetLane: 'stable',
      reason: 'Capability is already in the stable lane.',
    };
  }

  public async syncFederatedSources(): Promise<{
    readonly successfulSources: readonly string[];
    readonly failedSources: readonly string[];
    readonly warnings: readonly string[];
    readonly totalEntriesLoaded: number;
  }> {
    const successful: string[] = [];
    const failed: string[] = [];
    const warnings: string[] = [];
    let loadedCount = 0;

    for (const source of this.sources.values()) {
      if (source.isLocal) {
        if (!fs.existsSync(source.location)) {
          warnings.push(`${source.id}: location not found at "${source.location}" (skipped, not counted as synced).`);
          continue;
        }
        try {
          const stat = fs.statSync(source.location);
          if (stat.isFile()) {
            const raw = fs.readFileSync(source.location, 'utf8');
            const parsed = JSON.parse(raw);
            const list = Array.isArray(parsed) ? parsed : (parsed.entries ?? []);
            for (const item of list) {
              const normalized = normalizeCatalogEntry(item);
              this.registerLocalCapability(normalized);
              loadedCount += 1;
            }
          } else if (stat.isDirectory()) {
            const files = this.collectJsonFiles(source.location, 3);
            for (const file of files) {
              try {
                const raw = fs.readFileSync(file, 'utf8');
                const parsed = JSON.parse(raw);
                const normalized = normalizeCatalogEntry(parsed);
                this.registerLocalCapability(normalized);
                loadedCount += 1;
              } catch {
                warnings.push(`${source.id}: skipped invalid entry file "${file}".`);
              }
            }
          }
          successful.push(source.id);
        } catch {
          failed.push(source.id);
        }
        continue;
      }

      if (!this.remoteFetcher) {
        warnings.push(`${source.id}: skipped (no remote fetcher configured for non-local source).`);
        continue;
      }

      try {
        const entries = await this.remoteFetcher(source);
        for (const entry of entries) {
          this.registerLocalCapability(entry);
          loadedCount += 1;
        }
        successful.push(source.id);
      } catch {
        failed.push(source.id);
      }
    }

    this.lastSyncWarnings = warnings;

    return {
      successfulSources: successful,
      failedSources: failed,
      warnings,
      totalEntriesLoaded: loadedCount,
    };
  }

  public getLastSyncWarnings(): readonly string[] {
    return this.lastSyncWarnings;
  }

  private collectJsonFiles(root: string, maxDepth: number, depth = 0): string[] {
    if (depth > maxDepth) return [];
    const results: string[] = [];
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      return [];
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const fullPath = path.join(root, entry.name);
      if (entry.isDirectory()) {
        results.push(...this.collectJsonFiles(fullPath, maxDepth, depth + 1));
      } else if (entry.isFile() && entry.name.endsWith('.json')) {
        results.push(fullPath);
      }
    }
    return results;
  }
}
