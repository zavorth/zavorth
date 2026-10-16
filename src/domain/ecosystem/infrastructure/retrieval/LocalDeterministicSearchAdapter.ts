import { createHash } from 'node:crypto';
import {
  computeManifestHash,
  type CapabilitySearchOptions,
  type DeclarativeCapabilityManifest,
  type ICapabilitySearchPort,
  type ScoredCapabilityMatch,
} from '../../domain/contracts/ICapabilitySearchPort.js';
import { applyRelativeCutoff, fuseRankingsWithRrf } from './rrf.js';

/**
 * LocalDeterministicSearchAdapter — the offline-first default retrieval
 * engine (air-gapped / CI): BM25-lite lexical ranking over token + trigram
 * corpora fused with a deterministic SHA-256-bucketed dense leg via
 * Reciprocal Rank Fusion, with a relative statistical cutoff (no arbitrary
 * similarity thresholds) and an incremental SHA-256 manifest cache (only
 * changed manifests are re-indexed). Zero network, zero nondeterminism.
 */

const DENSE_DIMENSIONS = 256;
const DENSE_BUCKET_SHIFT = 8; // log2(DENSE_DIMENSIONS)
const LEXICAL_IDF_FLOOR = 0.1;
const TF_SATURATION = 1.2;

type IndexedManifest = {
  capabilityId: string;
  hash: string;
  tokens: string[];
  tokenCounts: Map<string, number>;
  documentLength: number;
  denseVector: number[];
};

export class LocalDeterministicSearchAdapter implements ICapabilitySearchPort {
  public static readonly provenance = 'local-deterministic';

  private readonly index = new Map<string, IndexedManifest>();
  private readonly hashes = new Map<string, string>();
  private documentFrequencies = new Map<string, number>();
  private totalDocuments = 0;
  private totalDocumentLength = 0;
  private vectorsDirty = false;

  /**
   * Incremental indexing: only manifests whose SHA-256 declarative hash
   * changed are re-tokenized / re-vectorized. Removing a capabilityId that
   * vanished from the batch is also handled.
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
      const denseVector = deterministicDenseVector(tokens);
      this.index.set(manifest.capabilityId, {
        capabilityId: manifest.capabilityId,
        hash,
        tokens,
        tokenCounts: countTokens(tokens),
        documentLength: tokens.length,
        denseVector,
      });
      this.hashes.set(manifest.capabilityId, hash);
      this.addToStats(this.index.get(manifest.capabilityId));
      this.vectorsDirty = true;
    }

    for (const existingId of Array.from(this.index.keys())) {
      if (!nextIds.has(existingId)) {
        this.removeFromStats(this.index.get(existingId));
        this.index.delete(existingId);
        this.hashes.delete(existingId);
        this.vectorsDirty = true;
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

    const lexicalRanking = this.lexicalRankInternal(queryTokens, corpus);
    const queryVector = deterministicDenseVector(queryTokens);
    const semanticRanking = corpus
      .map((entry) => ({
        capabilityId: entry.capabilityId,
        similarity: cosineSimilarity(queryVector, entry.denseVector),
      }))
      .filter((entry) => entry.similarity > 0)
      .sort((left, right) => right.similarity - left.similarity)
      .map((entry) => entry.capabilityId);

    const fused = fuseRankingsWithRrf([lexicalRanking, semanticRanking]);
    const cutoff = applyRelativeCutoff(fused);

    const minConfidence = options.minConfidence ?? 0;
    return cutoff
      .slice(0, limit)
      .map((entry): ScoredCapabilityMatch => ({
        capabilityId: entry.capabilityId,
        score: roundScore(entry.fusedScore),
        matchKind: entry.legsContributed >= 2 ? 'hybrid' : 'lexical',
        provenance: LocalDeterministicSearchAdapter.provenance,
      }))
      .filter((match) => match.score >= minConfidence);
  }

  /**
   * Public lexical leg (best-first ids) for composition by the remote adapter
   * when it substitutes its own dense leg for the deterministic one.
   */
  public lexicalRank(query: string, limit = 32): string[] {
    const corpus = Array.from(this.index.values());
    const queryTokens = tokenize(query);
    if (corpus.length === 0 || queryTokens.length === 0) {
      return [];
    }
    return this.lexicalRankInternal(queryTokens, corpus).slice(0, limit);
  }

  /** Public dense leg over deterministic vectors (best-first ids). */
  public semanticRank(query: string, limit = 32): string[] {
    const corpus = Array.from(this.index.values());
    const queryVector = deterministicDenseVector(tokenize(query));
    return corpus
      .map((entry) => ({ capabilityId: entry.capabilityId, similarity: cosineSimilarity(queryVector, entry.denseVector) }))
      .filter((entry) => entry.similarity > 0)
      .sort((left, right) => right.similarity - left.similarity)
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

  private lexicalRankInternal(queryTokens: string[], corpus: IndexedManifest[]): string[] {
    const averageLength = this.totalDocuments > 0 ? this.totalDocumentLength / this.totalDocuments : 1;
    const scored = corpus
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
    return scored.map((entry) => entry.capabilityId);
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

/** Deterministic dense vector: SHA-256 bucket hashing over tokens + trigrams. */
function deterministicDenseVector(tokens: readonly string[]): number[] {
  const vector = new Array<number>(DENSE_DIMENSIONS).fill(0);
  const features = [...tokens, ...charTrigrams(tokens.join(' '))];
  for (const feature of features) {
    const digest = createHash('sha256').update(feature).digest();
    const bucket = ((digest[0] << DENSE_BUCKET_SHIFT) | (digest[1] & 0xff)) % DENSE_DIMENSIONS;
    const sign = (digest[2] & 0x01) === 0 ? 1 : -1;
    vector[bucket] += sign;
  }
  return normalize(vector);
}

function charTrigrams(text: string): string[] {
  const trigrams: string[] = [];
  for (let index = 0; index + 3 <= text.length; index += 1) {
    trigrams.push(`#${text.slice(index, index + 3)}`);
  }
  return trigrams;
}

function normalize(vector: number[]): number[] {
  let norm = 0;
  for (const value of vector) norm += value * value;
  norm = Math.sqrt(norm);
  if (norm === 0) return vector;
  return vector.map((value) => value / norm);
}

function cosineSimilarity(left: readonly number[], right: readonly number[]): number {
  let dot = 0;
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    dot += left[index] * right[index];
  }
  return Math.max(0, Math.min(1, dot));
}

function roundScore(score: number): number {
  return Math.round(score * 1_000_000) / 1_000_000;
}
