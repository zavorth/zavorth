import {
  computeManifestHash,
  type CapabilitySearchOptions,
  type DeclarativeCapabilityManifest,
  type ICapabilitySearchPort,
  type ScoredCapabilityMatch,
} from '../../domain/contracts/ICapabilitySearchPort.js';

/**
 * LocalDeterministicSearchAdapter — the offline-first recall engine
 * (air-gapped / CI): a pure TEXT/TOKEN index over the declarative capability
 * manifests (capabilityId, name, description, tags). BM25-lite lexical
 * ranking with a relative statistical keep-ratio (no arbitrary similarity
 * thresholds) and an incremental SHA-256 manifest cache (only changed
 * manifests are re-indexed). Zero network, zero vectors, zero
 * nondeterminism.
 *
 * LLM = pilot, harness = armor: this index is RECALL SUPPORT for the
 * mid-turn capability search — it returns plausible candidates as a list;
 * the model inspects the list and decides which tool to actually call. It
 * never gates exposure by itself, and it contains no dense-vector leg: the
 * cosine/embedding interception of free-text intent was extirpated.
 */

const LEXICAL_IDF_FLOOR = 0.1;
const TF_SATURATION = 1.2;
/** Relative keep-ratio: matches within this fraction of the leader are kept. */
const RELATIVE_KEEP_RATIO = 0.5;

type IndexedManifest = {
  capabilityId: string;
  hash: string;
  tokens: string[];
  tokenCounts: Map<string, number>;
  documentLength: number;
};

export class LocalDeterministicSearchAdapter implements ICapabilitySearchPort {
  public static readonly provenance = 'local-deterministic';

  private readonly index = new Map<string, IndexedManifest>();
  private readonly hashes = new Map<string, string>();
  private documentFrequencies = new Map<string, number>();
  private totalDocuments = 0;
  private totalDocumentLength = 0;

  /**
   * Incremental indexing: only manifests whose SHA-256 declarative hash
   * changed are re-tokenized. Removing a capabilityId that vanished from the
   * batch is also handled.
   */
  public async indexCapabilities(manifests: readonly DeclarativeCapabilityManifest[]): Promise<void> {
    const nextIds = new Set(manifests.map((manifest) => manifest.capabilityId));

    for (const manifest of manifests) {
      const hash = computeManifestHash(manifest);
      if (this.hashes.get(manifest.capabilityId) === hash) {
        continue;
      }
      this.removeFromStats(this.index.get(manifest.capabilityId));
      const tokens = tokenize(`${manifest.capabilityId} ${manifest.name ?? manifest.capabilityId} ${manifest.description} ${(manifest.tags ?? []).join(' ')}`);
      this.index.set(manifest.capabilityId, {
        capabilityId: manifest.capabilityId,
        hash,
        tokens,
        tokenCounts: countTokens(tokens),
        documentLength: tokens.length,
      });
      this.hashes.set(manifest.capabilityId, hash);
      this.addToStats(this.index.get(manifest.capabilityId));
    }

    for (const existingId of Array.from(this.index.keys())) {
      if (!nextIds.has(existingId)) {
        this.removeFromStats(this.index.get(existingId));
        this.index.delete(existingId);
        this.hashes.delete(existingId);
      }
    }
  }

  public async search(
    query: string,
    options: CapabilitySearchOptions = {},
  ): Promise<readonly ScoredCapabilityMatch[]> {
    const limit = Math.max(1, options.limit ?? 8);
    const corpus = Array.from(this.index.values());
    if (corpus.length === 0) {
      return [];
    }

    const queryTokens = tokenize(`${query} ${options.taskKind ?? ''}`);
    if (queryTokens.length === 0) {
      return [];
    }

    const scored = this.lexicalScoredEntries(queryTokens, corpus);
    if (scored.length === 0) {
      return [];
    }

    // Relative statistical keep (recall support, never a gatekeeper): keep
    // every match whose lexical score stays within the keep-ratio of the
    // leader. Ties are plausible candidates — the LLM inspects and decides,
    // so ambiguity is surfaced instead of suppressed. Normalized scores are
    // reported in [0, 1] (leader = 1).
    const leaderScore = scored[0]!.score;
    const minConfidence = options.minConfidence ?? 0;
    return scored
      .filter((entry) => entry.score >= leaderScore * RELATIVE_KEEP_RATIO)
      .slice(0, limit)
      .map((entry): ScoredCapabilityMatch => ({
        capabilityId: entry.capabilityId,
        score: roundScore(leaderScore > 0 ? entry.score / leaderScore : 0),
        matchKind: 'lexical',
        provenance: LocalDeterministicSearchAdapter.provenance,
      }))
      .filter((match) => match.score >= minConfidence);
  }

  /**
   * Public lexical ranking (best-first ids) over the token index. The ONLY
   * ranking leg: textual recall over name/description/tags corpora.
   */
  public lexicalRank(query: string, limit = 32): string[] {
    const corpus = Array.from(this.index.values());
    const queryTokens = tokenize(query);
    if (corpus.length === 0 || queryTokens.length === 0) {
      return [];
    }
    return this.lexicalScoredEntries(queryTokens, corpus)
      .slice(0, limit)
      .map((entry) => entry.capabilityId);
  }

  public indexSize(): number {
    return this.index.size;
  }

  /** Test seam: proves granular invalidation (only changed hashes re-index). */
  public manifestHashOf(capabilityId: string): string | undefined {
    return this.hashes.get(capabilityId);
  }

  private lexicalScoredEntries(
    queryTokens: string[],
    corpus: IndexedManifest[],
  ): Array<{ capabilityId: string; score: number }> {
    const averageLength = this.totalDocuments > 0 ? this.totalDocumentLength / this.totalDocuments : 1;
    return corpus
      .map((entry) => {
        let score = 0;
        for (const token of new Set(queryTokens)) {
          const documentFrequency = this.documentFrequencies.get(token) ?? 0;
          const idf = Math.log(1 + (this.totalDocuments - documentFrequency + 0.5) / (documentFrequency + 0.5));
          const termCount = entry.tokenCounts.get(token) ?? 0;
          if (termCount === 0) continue;
          const tf = (termCount * (TF_SATURATION + 1)) / (termCount + TF_SATURATION * (1 + (entry.documentLength / averageLength) - 1));
          score += Math.max(idf, LEXICAL_IDF_FLOOR) * tf;
        }
        return { capabilityId: entry.capabilityId, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((left, right) => right.score - left.score || left.capabilityId.localeCompare(right.capabilityId));
  }

  private addToStats(entry: IndexedManifest | undefined): void {
    if (!entry) return;
    this.totalDocuments += 1;
    this.totalDocumentLength += entry.documentLength;
    for (const token of new Set(entry.tokens)) {
      this.documentFrequencies.set(token, (this.documentFrequencies.get(token) ?? 0) + 1);
    }
  }

  private removeFromStats(entry: IndexedManifest | undefined): void {
    if (!entry) return;
    this.totalDocuments = Math.max(0, this.totalDocuments - 1);
    this.totalDocumentLength = Math.max(0, this.totalDocumentLength - entry.documentLength);
    for (const token of new Set(entry.tokens)) {
      const current = this.documentFrequencies.get(token) ?? 0;
      if (current <= 1) {
        this.documentFrequencies.delete(token);
      } else {
        this.documentFrequencies.set(token, current - 1);
      }
    }
  }
}

function tokenize(text: string): string[] {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function countTokens(tokens: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return counts;
}

function roundScore(score: number): number {
  return Math.round(score * 1_000_000) / 1_000_000;
}
