import type { MemoryOriginClass } from '../../../../contracts/memory/ZavorthMemoryLearningLoopContract.js';
import type { ZavorthLearningMemoryEntry } from '../../../../contracts/memory/ZavorthMemoryLearningLoopContract.js';
import type { ZavorthMemoryLearningLoopService } from '../ZavorthMemoryLearningLoopService.js';
import { isPromotableMemoryOrigin } from '../origin/MemoryOrigin.js';
import { cosineSimilarity } from '../scoring/MemoryRecallScoring.js';
import { MEMORY_DREAM_POLICY, type MemoryDreamPolicy } from './dreamPolicy.js';

/** Minimal loop surface the dream sweep depends on. */
export type DreamMemoryLoopPort = Pick<
  ZavorthMemoryLearningLoopService,
  'listEntries' | 'remember'
>;

/** Optional text-merge port; the mechanical fallback picks the freshest phrasing. */
export type DreamConsolidator = (variants: readonly string[]) => string | Promise<string>;

export type MemoryDreamCandidate = {
  key: string;
  userId: string | null;
  originClass: MemoryOriginClass | undefined;
  occurrences: number;
  distinctSessions: number;
  distinctVariants: number;
  lastSeenAt: string;
  score: number;
  signals: {
    frequency: number;
    recency: number;
    diversity: number;
    conceptual: number;
    consolidation: number;
  };
  promotable: boolean;
};

export type MemoryDreamReport = {
  sweptAt: string;
  windowDays: number;
  examined: number;
  candidates: MemoryDreamCandidate[];
  promotions: string[];
  blockedByOrigin: string[];
  consolidationMode: 'mechanical' | 'consolidator';
};

type DreamRuntime = {
  memoryLoop: DreamMemoryLoopPort;
  now?: () => Date;
  consolidator?: DreamConsolidator;
  /** Optional semantic seam: near-duplicate phrasings merge into one variant. */
  embedText?: (text: string) => Promise<readonly number[] | null>;
  policy?: MemoryDreamPolicy;
};

type EntryGroup = {
  entries: ZavorthLearningMemoryEntry[];
  key: string;
  userId: string | null;
  scopeId: string;
};

/**
 * The identity of a group of repetitions.
 *
 * The scope belongs to it: the same key learned in two projects is two facts,
 * and a promotion may never carry one into the other.
 */
function groupKeyOf(entry: ZavorthLearningMemoryEntry): string {
  return `${entry.userId ?? ''}::${entry.scopeId}::${entry.key}`;
}

/**
 * Recurring-knowledge promotion: session-layer memories that keep coming
 * back inside the window earn a durable persistent-layer twin, gated by
 * origin trust (owner/agent only) and scored by the data policy. Never
 * throws into the caller: the report is the contract.
 */
export class MemoryDreamService {
  private readonly memoryLoop: DreamMemoryLoopPort;
  private readonly now: () => Date;
  private readonly consolidator: DreamConsolidator | null;
  private readonly embedText: ((text: string) => Promise<readonly number[] | null>) | null;
  private readonly policy: MemoryDreamPolicy;

  constructor(runtime: DreamRuntime) {
    this.memoryLoop = runtime.memoryLoop;
    this.now = runtime.now ?? (() => new Date());
    this.consolidator = runtime.consolidator ?? null;
    this.embedText = runtime.embedText ?? null;
    this.policy = runtime.policy ?? MEMORY_DREAM_POLICY;
  }

  public async sweep(): Promise<MemoryDreamReport> {
    const now = this.now();
    const sinceIso = new Date(now.getTime() - this.policy.thresholds.windowDays * 24 * 60 * 60 * 1000).toISOString();
    const sessionEntries = await this.memoryLoop.listEntries('session', { sinceIso, limit: 2000 });

    const groups = new Map<string, EntryGroup>();
    for (const entry of sessionEntries) {
      const groupKey = groupKeyOf(entry);
      const group = groups.get(groupKey) ?? {
        entries: [],
        key: entry.key,
        userId: entry.userId,
        scopeId: entry.scopeId,
      };
      group.entries.push(entry);
      groups.set(groupKey, group);
    }

    const candidates: MemoryDreamCandidate[] = [];
    const promotions: string[] = [];
    const blockedByOrigin: string[] = [];
    let consolidatedVariants = false;

    for (const group of groups.values()) {
      const candidate = this.score(group, now);
      candidates.push(candidate);
      if (!candidate.promotable) {
        if (candidate.occurrences >= this.policy.thresholds.minOccurrences) {
          blockedByOrigin.push(group.key);
        }
        continue;
      }
      if (promotions.length >= this.policy.thresholds.maxPromotionsPerSweep) {
        continue;
      }
      if (candidate.occurrences < this.policy.thresholds.minOccurrences
        || candidate.score < this.policy.thresholds.minScore) {
        continue;
      }

      const ordered = [...group.entries].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      const variants = await this.mergeSemanticVariants(
        [...new Set(ordered.flatMap((entry) => entry.variants))],
      );
      let content = ordered[0].content;
      if (this.consolidator) {
        content = await this.consolidator(variants);
        consolidatedVariants = true;
      }
      const originClass = candidate.originClass ?? 'untrusted';
      await this.memoryLoop.remember({
        layer: 'persistent',
        key: group.key,
        content,
        userId: group.userId,
        sessionId: null,
        // The promotion continues the fact it promotes: it stays in the scope
        // the fact was learned in.
        scopeId: group.scopeId,
        source: 'memory-dream',
        confidence: Math.max(...ordered.map((entry) => entry.confidence)),
        risk: 'low',
        metadata: {
          originClass,
          promotedFromSession: true,
          dreampromotedat: now.toISOString(),
          dreamoccurrences: candidate.occurrences,
          dreamscore: Number(candidate.score.toFixed(4)),
          dreamvariants: variants.length,
        },
      });
      promotions.push(group.key);
    }

    candidates.sort((a, b) => b.score - a.score);
    return {
      sweptAt: now.toISOString(),
      windowDays: this.policy.thresholds.windowDays,
      examined: sessionEntries.length,
      candidates,
      promotions,
      blockedByOrigin,
      consolidationMode: consolidatedVariants ? 'consolidator' : 'mechanical',
    };
  }

  /**
   * Merges near-duplicate phrasings into one representative when the semantic
   * seam is live; without it the exact-distinct list passes through untouched.
   * The first phrasing of each cluster is the freshest (callers order newest first).
   */
  private async mergeSemanticVariants(variants: string[]): Promise<string[]> {
    if (!this.embedText || variants.length < 2) return variants;
    const vectors: Array<readonly number[] | null> = [];
    for (const variant of variants) {
      try {
        vectors.push(await this.embedText(variant));
      } catch {
        vectors.push(null);
      }
    }
    const representatives: string[] = [];
    const consumed = new Set<number>();
    for (let i = 0; i < variants.length; i += 1) {
      if (consumed.has(i)) continue;
      consumed.add(i);
      for (let j = i + 1; j < variants.length; j += 1) {
        if (consumed.has(j) || !vectors[i] || !vectors[j]) continue;
        if (cosineSimilarity(vectors[i] ?? [], vectors[j] ?? [])
          >= this.policy.thresholds.semanticVariantSimilarity) {
          consumed.add(j);
        }
      }
      representatives.push(variants[i]);
    }
    return representatives;
  }

  private score(group: EntryGroup, now: Date): MemoryDreamCandidate {
    const { weights, thresholds } = this.policy;
    const entries = group.entries;
    // The repetition of a fact lives in its history: the active row plus the
    // versions it superseded. The entry carries the count, the sessions and
    // the contents, so the policy reads one truth.
    const occurrences = Math.max(...entries.map((entry) => entry.occurrences), entries.length);
    const sessions = new Set(entries.flatMap((entry) => entry.sessions));
    const distinctSessions = sessions.size;
    const variants = new Set(entries.flatMap((entry) => entry.variants));
    const distinctVariants = variants.size;
    const lastSeenAt = entries
      .map((entry) => entry.updatedAt)
      .sort((a, b) => b.localeCompare(a))[0] ?? now.toISOString();
    const ageHours = Math.max(0, (now.getTime() - new Date(lastSeenAt).getTime()) / (60 * 60 * 1000));

    const frequency = Math.min(1, occurrences / thresholds.frequencySaturation);
    const recency = Math.pow(0.5, ageHours / thresholds.recencyHalfLifeHours);
    const diversity = Math.min(1, distinctSessions / thresholds.diversitySaturationSessions);
    const conceptual = Math.min(1, distinctVariants / thresholds.conceptualSaturationVariants);
    const consolidation = occurrences > 1
      ? (occurrences - distinctVariants) / Math.max(1, occurrences - 1)
      : 0;

    const originClass = entries[0].originClass ?? (entries[0].metadata?.originClass as MemoryOriginClass | undefined);
    const score = weights.frequency * frequency
      + weights.recency * recency
      + weights.diversity * diversity
      + weights.conceptual * conceptual
      + weights.consolidation * consolidation;

    return {
      key: group.key,
      userId: group.userId,
      originClass,
      occurrences,
      distinctSessions,
      distinctVariants,
      lastSeenAt,
      score,
      signals: { frequency, recency, diversity, conceptual, consolidation },
      promotable: isPromotableMemoryOrigin(originClass),
    };
  }
}
