import {
  computeManifestHash,
  type CapabilitySearchOptions,
  type DeclarativeCapabilityManifest,
  type ICapabilitySearchPort,
  type ScoredCapabilityMatch,
} from '../../domain/contracts/ICapabilitySearchPort.js';
import { applyRelativeCutoff, fuseRankingsWithRrf } from './rrf.js';
import type { LocalDeterministicSearchAdapter } from './LocalDeterministicSearchAdapter.js';

/**
 * RemoteProviderSearchAdapter — the online/enterprise retrieval decorator:
 * substitutes the deterministic dense leg with a configurable remote embedding
 * provider (injected — ILlmProvider-backed function or HTTP embedding client)
 * and fuses it with the local lexical leg via RRF. A consecutive-failure
 * circuit breaker trips to local-only for a cooldown window, and ANY remote
 * failure/timeout degrades silently to the local adapter — the agent never
 * sees an exception from the network.
 *
 * rm -rf note: this is the ONLY file that references the remote embedding
 * seam. Deleting this file (and its composition-root wiring) leaves the
 * canonical contract and the local adapter compiling untouched.
 */

export type RemoteEmbeddingFn = (texts: readonly string[]) => Promise<readonly number[][]>;

export type RemoteProviderSearchAdapterOptions = {
  /** Offline-first engine providing the lexical leg and the fallback surface. */
  inner: LocalDeterministicSearchAdapter;
  /** Configurable remote embedding seam (DI — never a concrete client here). */
  remoteEmbed: RemoteEmbeddingFn;
  /** Per-call remote budget in ms (default 2000). */
  timeoutMs?: number;
  /** Consecutive failures before the breaker trips local-only (default 3). */
  failureThreshold?: number;
  /** Cooldown window after tripping (default 30000 ms), then half-open retry. */
  cooldownMs?: number;
};

type RemoteVectorEntry = { hash: string; vector: number[] };

export class RemoteProviderSearchAdapter implements ICapabilitySearchPort {
  public static readonly provenanceHealthy = 'remote-embedding';
  public static readonly provenanceFallback = 'local-deterministic';

  private readonly inner: LocalDeterministicSearchAdapter;
  private readonly remoteEmbed: RemoteEmbeddingFn;
  private readonly timeoutMs: number;
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly remoteVectors = new Map<string, RemoteVectorEntry>();
  private readonly corpusTexts = new Map<string, string>();

  private consecutiveFailures = 0;
  private breakerOpenUntil = 0;

  constructor(options: RemoteProviderSearchAdapterOptions) {
    this.inner = options.inner;
    this.remoteEmbed = options.remoteEmbed;
    this.timeoutMs = options.timeoutMs ?? 2_000;
    this.failureThreshold = options.failureThreshold ?? 3;
    this.cooldownMs = options.cooldownMs ?? 30_000;
  }

  public async indexCapabilities(manifests: readonly DeclarativeCapabilityManifest[]): Promise<void> {
    await this.inner.indexCapabilities(manifests);
    for (const manifest of manifests) {
      this.corpusTexts.set(
        manifest.capabilityId,
        `${manifest.capabilityId} ${manifest.name ?? manifest.capabilityId} ${manifest.description} ${(manifest.tags ?? []).join(' ')}`,
      );
    }
    const nextIds = new Set(manifests.map((manifest) => manifest.capabilityId));
    for (const existingId of Array.from(this.remoteVectors.keys())) {
      if (!nextIds.has(existingId)) {
        this.remoteVectors.delete(existingId);
        this.corpusTexts.delete(existingId);
      }
    }
  }

  public async search(
    query: string,
    options: CapabilitySearchOptions = {},
  ): Promise<readonly ScoredCapabilityMatch[]> {
    if (this.breakerOpen()) {
      return this.inner.search(query, options);
    }

    let remoteRanking: string[] | null = null;
    try {
      remoteRanking = await this.remoteDenseRank(query);
      this.consecutiveFailures = 0;
    } catch {
      this.consecutiveFailures += 1;
      if (this.consecutiveFailures >= this.failureThreshold) {
        this.breakerOpenUntil = Date.now() + this.cooldownMs;
      }
      // Silent degradation: the full local hybrid (lexical + deterministic
      // dense + RRF cutoff) answers the query — no exception escapes.
      return this.inner.search(query, options);
    }

    const limit = Math.max(1, options.limit ?? 8);
    const lexicalRanking = this.inner.lexicalRank(query);
    const fused = fuseRankingsWithRrf([lexicalRanking, remoteRanking]);
    const cutoff = applyRelativeCutoff(fused);

    const minConfidence = options.minConfidence ?? 0;
    return cutoff
      .slice(0, limit)
      .map((entry): ScoredCapabilityMatch => ({
        capabilityId: entry.capabilityId,
        score: Math.round(entry.fusedScore * 1_000_000) / 1_000_000,
        matchKind: entry.legsContributed >= 2 ? 'hybrid' : 'lexical',
        provenance: RemoteProviderSearchAdapter.provenanceHealthy,
      }))
      .filter((match) => match.score >= minConfidence);
  }

  /** Test seams. */
  public isBreakerOpen(): boolean {
    return this.breakerOpen();
  }

  public consecutiveFailureCount(): number {
    return this.consecutiveFailures;
  }

  public tripBreakerForTests(cooldownMs: number): void {
    this.consecutiveFailures = this.failureThreshold;
    this.breakerOpenUntil = Date.now() + cooldownMs;
  }

  private breakerOpen(): boolean {
    return Date.now() < this.breakerOpenUntil;
  }

  private async remoteDenseRank(query: string): Promise<string[]> {
    const corpusIds = Array.from(this.corpusTexts.keys());
    if (corpusIds.length === 0) {
      return [];
    }
    const pending: Array<{ capabilityId: string; text: string; hash: string }> = [];
    for (const capabilityId of corpusIds) {
      const text = this.corpusTexts.get(capabilityId) ?? '';
      const hash = computeManifestHash({ capabilityId, description: text });
      if (this.remoteVectors.get(capabilityId)?.hash !== hash) {
        pending.push({ capabilityId, text, hash });
      }
    }
    if (pending.length > 0) {
      const vectors = await this.withTimeout(this.remoteEmbed(pending.map((entry) => entry.text)));
      if (vectors.length !== pending.length) {
        throw new Error('Remote embedding provider returned a mismatched vector batch.');
      }
      pending.forEach((entry, index) => {
        this.remoteVectors.set(entry.capabilityId, { hash: entry.hash, vector: [...vectors[index]] });
      });
    }

    const queryVectors = await this.withTimeout(this.remoteEmbed([query]));
    const queryVector = [...queryVectors[0]];
    return corpusIds
      .map((capabilityId) => ({
        capabilityId,
        similarity: remoteCosine(queryVector, this.remoteVectors.get(capabilityId)?.vector),
      }))
      .filter((entry) => entry.similarity > 0)
      .sort((left, right) => right.similarity - left.similarity || left.capabilityId.localeCompare(right.capabilityId))
      .map((entry) => entry.capabilityId);
  }

  private async withTimeout(vectors: Promise<readonly number[][]>): Promise<readonly number[][]> {
    return Promise.race([
      vectors,
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Remote embedding timeout.')), this.timeoutMs).unref?.();
      }),
    ]);
  }
}

function remoteCosine(left: readonly number[], right: readonly number[] | undefined): number {
  if (!right || left.length === 0) return 0;
  let dot = 0;
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    dot += left[index] * right[index];
  }
  return Math.max(0, Math.min(1, dot));
}
