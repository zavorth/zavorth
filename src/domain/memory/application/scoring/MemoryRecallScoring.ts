import type { MemoryOriginClass } from '../../../../contracts/memory/ZavorthMemoryLearningLoopContract.js';
import { LocalEmbeddingService } from '../../infrastructure/embeddings/LocalEmbeddingService.js';
import { MEMORY_RECALL_POLICY, type MemoryRecallPolicy } from './memoryRecallPolicy.js';
export { MEMORY_RECALL_POLICY, type MemoryRecallPolicy };

/** Neutral seam the loop uses to embed text; null embeds mean "no vector". */
export type VectorSearchSeam = {
  embedText(text: string): Promise<readonly number[] | null>;
};

/** Minimal shape rankRows needs from the storage row. */
export type RankableMemoryRow = {
  id: string;
  updatedAt: string;
  recallCount: number;
  embeddingJson: string | null;
  originClass: MemoryOriginClass | undefined;
  dreamPromoted: boolean;
  score: number;
};

export type RankedMemoryRow = RankableMemoryRow & { rankScore: number };

/** Cosine similarity; vectors from the seam are L2-normalized, so dot suffices. */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const length = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (!Number.isFinite(denominator) || denominator === 0) return 0;
  return dot / denominator;
}

export function decayFactor(updatedAtIso: string, now: Date, policy: MemoryRecallPolicy): number {
  const updated = new Date(updatedAtIso).getTime();
  if (!Number.isFinite(updated)) return policy.decay.minimumFactor;
  const ageDays = Math.max(0, (now.getTime() - updated) / (24 * 60 * 60 * 1000));
  const factor = Math.pow(0.5, ageDays / policy.decay.halfLifeDays);
  return Math.max(policy.decay.minimumFactor, Math.min(1, factor));
}

export function importanceMultiplier(
  input: {
    recallCount: number;
    dreamPromoted: boolean;
    originClass: MemoryOriginClass | undefined;
  },
  policy: MemoryRecallPolicy,
): number {
  const { importance } = policy;
  const originMultiplier = input.originClass
    ? importance.originMultipliers[input.originClass] ?? 1
    : 1;
  const earned = importance.recallBonusPerHit * Math.max(0, input.recallCount)
    + (input.dreamPromoted ? importance.dreamPromotionBonus : 0);
  return Math.min(importance.maxMultiplier, importance.base * originMultiplier + earned);
}

/**
 * Re-ranks storage rows by blended relevance: text match (FTS) plus the
 * optional semantic vector, then freshness decay and earned importance.
 * Pure function — no IO, fully deterministic for tests.
 */
export function rankMemoryRows<T extends RankableMemoryRow>(
  rows: readonly T[],
  options: {
    queryVector: readonly number[] | null;
    now: Date;
    policy?: MemoryRecallPolicy;
  },
): Array<T & { rankScore: number }> {
  const policy = options.policy ?? MEMORY_RECALL_POLICY;
  const useVector = options.queryVector !== null && options.queryVector !== undefined;

  return rows
    .map((row) => {
      const ftsScore = Math.max(policy.hybrid.zeroScoreFloor, Number(row.score) || 0);
      let blended: number;
      if (useVector) {
        let vectorScore = 0;
        if (row.embeddingJson) {
          try {
            const vector = JSON.parse(row.embeddingJson) as number[];
            vectorScore = cosineSimilarity(options.queryVector ?? [], vector);
          } catch {
            vectorScore = 0;
          }
        }
        blended = policy.hybrid.ftsWeight * ftsScore + policy.hybrid.vectorWeight * vectorScore;
      } else {
        blended = ftsScore;
      }
      const decay = decayFactor(row.updatedAt, options.now, policy);
      const importance = importanceMultiplier(row, policy);
      return { ...row, rankScore: blended * decay * importance };
    })
    .sort((a, b) => b.rankScore - a.rankScore);
}

/**
 * Default production seam: active only when the configured embedding service
 * is available — never synthesizes vectors when the capability is off.
 */
export function createConfiguredVectorSearch(): VectorSearchSeam {
  let service: LocalEmbeddingService | null | undefined;
  return {
    async embedText(text: string): Promise<readonly number[] | null> {
      if (service === undefined) {
        service = LocalEmbeddingService.isConfigured() ? new LocalEmbeddingService() : null;
      }
      if (service === null) return null;
      try {
        return await service.generate(text);
      } catch {
        return null;
      }
    },
  };
}
