import type {
  CapabilityLane,
  ZavorthCatalogEntry,
} from '../../catalog/ZavorthCatalogManifestContract.js';
import {
  computeContentHash,
  normalizeCatalogEntry,
} from '../../catalog/ZavorthCatalogManifestContract.js';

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
  readonly defaultPolicy?: EnterpriseTrustPolicy;
  readonly sources?: readonly FederationSource[];
  readonly remoteFetcher?: (source: FederationSource) => Promise<readonly ZavorthCatalogEntry[]>;
}

export class PantheonFederationService {
  private readonly sources: Map<string, FederationSource> = new Map();
  private readonly localGraph: Map<string, ZavorthCatalogEntry> = new Map();
  private readonly attestations: Map<string, CatalogAttestation[]> = new Map();
  private readonly trustedSigners: Map<string, number> = new Map();
  private readonly defaultPolicy: EnterpriseTrustPolicy;
  private readonly remoteFetcher?: (source: FederationSource) => Promise<readonly ZavorthCatalogEntry[]>;

  constructor(options: PantheonFederationOptions = {}) {
    this.defaultPolicy = options.defaultPolicy ?? { minTrustScore: 0.6 };
    this.remoteFetcher = options.remoteFetcher;

    if (options.trustedSigners) {
      for (const [signer, score] of Object.entries(options.trustedSigners)) {
        this.trustedSigners.set(signer, Math.max(0, Math.min(1, score)));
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

    for (const att of attestations) {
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

      const directScore = this.trustedSigners.get(att.signerId);
      if (directScore !== undefined) {
        if (directScore > maxScore) {
          maxScore = directScore;
          strongestSigner = att.signerId;
        }
      } else {
        const peerScore = 0.4;
        if (peerScore > maxScore) {
          maxScore = peerScore;
          strongestSigner = att.signerId;
        }
      }
    }

    if (strongestSigner) {
      chain.push(strongestSigner);
    }

    const trusted = maxScore >= policy.minTrustScore;
    return {
      trusted,
      score: maxScore,
      chain,
      reason: trusted
        ? `Trust score ${maxScore.toFixed(2)} meets threshold ${policy.minTrustScore.toFixed(2)} via [${chain.join(' -> ')}].`
        : `Trust score ${maxScore.toFixed(2)} is below minimum threshold ${policy.minTrustScore.toFixed(2)}.`,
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
    readonly totalEntriesLoaded: number;
  }> {
    const successful: string[] = [];
    const failed: string[] = [];
    let loadedCount = 0;

    for (const source of this.sources.values()) {
      if (source.isLocal) {
        successful.push(source.id);
        continue;
      }

      if (!this.remoteFetcher) {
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

    return {
      successfulSources: successful,
      failedSources: failed,
      totalEntriesLoaded: loadedCount,
    };
  }
}
