import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  IMemoryRecallScorer,
  MemoryCandidate,
  MemoryRecallWeights,
  RecallAuditReceipt,
  ScoredMemoryResult,
} from '../../../../contracts/memory/MemoryRecallScorerContract.js';
import type { RecallCausalLineage, RecallCausalTrace } from '../../../../contracts/memory/MemoryCausalLineageContract.js';
import type { IMemoryTrustLedger } from '../../../../contracts/memory/MemoryTrustLedgerContract.js';
import { logger } from '../../../../logger.js';

const DEFAULT_WEIGHTS: MemoryRecallWeights = {
  relevance: 0.35,
  trust: 0.2,
  recency: 0.15,
  frequency: 0.1,
  diversity: 0.1,
  consolidation: 0.1,
  halfLifeDays: 90,
  minTrustThreshold: 0.25,
  maxCharsPerEntry: 500,
};

export type TrivialPromptsCatalog = {
  readonly locale: string;
  readonly version: string;
  readonly exactPrompts: readonly string[];
  readonly greetingRoots: readonly string[];
  readonly fillers: readonly string[];
};

export interface MemoryRecallScorerOptions {
  readonly weights?: Partial<MemoryRecallWeights>;
  readonly trustLedger?: IMemoryTrustLedger;
  readonly clock?: () => Date;
  readonly configPath?: string;
  readonly trivialCatalogsDir?: string;
  readonly locales?: readonly string[];
}

export class MemoryRecallScorer implements IMemoryRecallScorer {
  public static readonly DEFAULT_HALF_LIFE_DAYS = DEFAULT_WEIGHTS.halfLifeDays;

  /**
   * Canonical half-life temporal decay formula shared across all memory subsystems.
   * Half-life default is 90 days.
   */
  public static calculateTemporalDecay(
    timestampOrDate: string | Date | number,
    halfLifeDays: number = DEFAULT_WEIGHTS.halfLifeDays,
    nowMs: number = Date.now(),
  ): number {
    const targetMs =
      typeof timestampOrDate === 'number'
        ? timestampOrDate
        : timestampOrDate instanceof Date
          ? timestampOrDate.getTime()
          : Date.parse(String(timestampOrDate));
    if (Number.isNaN(targetMs) || targetMs > nowMs) {
      return 1.0;
    }
    const ageInDays = (nowMs - targetMs) / (1000 * 60 * 60 * 24);
    return Math.pow(0.5, ageInDays / Math.max(1, halfLifeDays));
  }

  private readonly weights: MemoryRecallWeights;
  private readonly trustLedger: IMemoryTrustLedger | null;
  private readonly clock: () => Date;
  private readonly trivialExactPrompts: Set<string>;
  private readonly trivialGreetingRoots: Set<string>;
  private readonly trivialFillers: Set<string>;

  constructor(options: MemoryRecallScorerOptions = {}) {
    this.clock = options.clock ?? (() => new Date());
    this.trustLedger = options.trustLedger ?? null;
    this.weights = this.resolveWeights(options);

    const loadedCatalogs = this.loadTrivialCatalogs(options.trivialCatalogsDir, options.locales);
    this.trivialExactPrompts = loadedCatalogs.exactPrompts;
    this.trivialGreetingRoots = loadedCatalogs.greetingRoots;
    this.trivialFillers = loadedCatalogs.fillers;
  }

  private loadTrivialCatalogs(
    customDir?: string,
    locales?: readonly string[],
  ): {
    exactPrompts: Set<string>;
    greetingRoots: Set<string>;
    fillers: Set<string>;
  } {
    const catalogDir =
      customDir ||
      path.join(process.cwd(), 'src', 'services', 'localization', 'catalogs', 'trivial');

    const exactPrompts = new Set<string>();
    const greetingRoots = new Set<string>();
    const fillers = new Set<string>();

    const targetLocales = locales && locales.length > 0 ? locales : ['en', 'pt', 'es'];

    for (const loc of targetLocales) {
      const filePath = path.join(catalogDir, `trivialPrompts.${loc}.json`);
      if (fs.existsSync(filePath)) {
        try {
          const raw = fs.readFileSync(filePath, 'utf8');
          const parsed: TrivialPromptsCatalog = JSON.parse(raw);
          if (Array.isArray(parsed.exactPrompts)) {
            for (const item of parsed.exactPrompts) {
              if (typeof item === 'string') exactPrompts.add(item.trim().toLowerCase());
            }
          }
          if (Array.isArray(parsed.greetingRoots)) {
            for (const item of parsed.greetingRoots) {
              if (typeof item === 'string') greetingRoots.add(item.trim().toLowerCase());
            }
          }
          if (Array.isArray(parsed.fillers)) {
            for (const item of parsed.fillers) {
              if (typeof item === 'string') fillers.add(item.trim().toLowerCase());
            }
          }
        } catch (error: unknown) {
          logger.warn(`[MemoryRecallScorer] Failed reading trivial prompts catalog from ${filePath}:`, error);
        }
      }
    }

    if (exactPrompts.size === 0) {
      for (const fallback of ['hi', 'hello', 'hey', 'greetings', 'thanks', 'thank you', 'ok', 'okay', 'yes', 'no', 'sure', 'bye', 'goodbye']) {
        exactPrompts.add(fallback);
      }
      for (const root of ['hi', 'hello', 'hey', 'greetings']) {
        greetingRoots.add(root);
      }
      for (const filler of ['there', 'again', 'all', 'everyone', 'friend', 'bot', 'assistant', 'team']) {
        fillers.add(filler);
      }
    }

    return { exactPrompts, greetingRoots, fillers };
  }

  public isTrivialPrompt(prompt: string): boolean {
    if (!prompt) return true;
    const clean = prompt
      .trim()
      .toLowerCase()
      .replace(/[!?,.:;]+$/g, '')
      .trim();

    if (this.trivialExactPrompts.has(clean)) {
      return true;
    }

    const parts = clean.split(/\s+/);
    if (parts.length === 2 && this.trivialGreetingRoots.has(parts[0]) && this.trivialFillers.has(parts[1])) {
      return true;
    }

    return false;
  }

  public scoreCandidates(
    candidates: readonly MemoryCandidate[],
    query: string,
    topK: number = 5,
  ): ScoredMemoryResult[] {
    if (!candidates || candidates.length === 0 || this.isTrivialPrompt(query)) {
      return [];
    }

    const now = this.clock().getTime();
    const scoredList: ScoredMemoryResult[] = [];

    for (const candidate of candidates) {
      const relevance = Math.max(0, Math.min(1, candidate.relevanceScore));
      const trust = 0.5; // Synchronous fallback neutral trust
      const frequency = 0;
      const diversity = 0;

      let recency = 1.0;
      let temporalDecayMultiplier = 1.0;

      if (candidate.createdAt) {
        temporalDecayMultiplier = MemoryRecallScorer.calculateTemporalDecay(
          candidate.createdAt,
          this.weights.halfLifeDays,
          now,
        );
        recency = temporalDecayMultiplier;
      }

      let consolidation = 0.7;
      if (candidate.contradicted) {
        consolidation = 0.2;
      } else if (candidate.source === 'knowledge_graph') {
        consolidation = 1.0;
      } else if (candidate.source === 'historical') {
        consolidation = 0.85;
      } else if (candidate.source === 'vector') {
        consolidation = 0.75;
      } else if (candidate.source === 'fts') {
        consolidation = 0.65;
      }

      if (trust < this.weights.minTrustThreshold) {
        continue;
      }

      const rawScore =
        this.weights.relevance * relevance +
        this.weights.trust * trust +
        this.weights.recency * recency +
        this.weights.frequency * frequency +
        this.weights.diversity * diversity +
        this.weights.consolidation * consolidation;

      const contradictionMultiplier = candidate.contradicted ? 0.6 : 1.0;
      const finalCompositeScore = Math.max(
        0,
        Math.min(1, rawScore * temporalDecayMultiplier * contradictionMultiplier),
      );

      let spilled = false;
      let processedValue = candidate.value;
      if (candidate.value && candidate.value.length > this.weights.maxCharsPerEntry) {
        processedValue =
          candidate.value.slice(0, this.weights.maxCharsPerEntry) + '... [SPILL]';
        spilled = true;
      }

      scoredList.push({
        candidate: {
          ...candidate,
          value: processedValue,
        },
        compositeScore: Math.round(finalCompositeScore * 10000) / 10000,
        dimensionScores: {
          relevance,
          trust,
          recency,
          frequency,
          diversity,
          consolidation,
        },
        temporalDecayMultiplier: Math.round(temporalDecayMultiplier * 10000) / 10000,
        spilled,
        contradictionFlagged: Boolean(candidate.contradicted),
      });
    }

    return this.attachLineage(scoredList, query, topK, new Date(now).toISOString());
  }

  public async scoreCandidatesAsync(
    candidates: readonly MemoryCandidate[],
    query: string,
    topK: number = 5,
  ): Promise<ScoredMemoryResult[]> {
    if (!candidates || candidates.length === 0 || this.isTrivialPrompt(query)) {
      return [];
    }

    const now = this.clock().getTime();
    const queryHash = crypto
      .createHash('sha256')
      .update(query.trim().toLowerCase())
      .digest('hex')
      .slice(0, 16);

    const scoredList: ScoredMemoryResult[] = [];

    for (const candidate of candidates) {
      const relevance = Math.max(0, Math.min(1, candidate.relevanceScore));

      // Retrieve dynamic trust and stats from ledger if available
      let trust = 0.5;
      let frequency = 0;
      let diversity = 0;

      if (this.trustLedger) {
        const trustEntry = await this.trustLedger.getTrust(candidate.key);
        trust = trustEntry.trustScore;
        frequency = Math.min(
          1.0,
          Math.log1p(trustEntry.recallCount) / Math.log1p(10),
        );
        diversity = Math.min(1.0, trustEntry.queryHashes.length / 5);
      }

      // Half-life decay
      let recency = 1.0;
      let temporalDecayMultiplier = 1.0;

      if (candidate.createdAt) {
        temporalDecayMultiplier = MemoryRecallScorer.calculateTemporalDecay(
          candidate.createdAt,
          this.weights.halfLifeDays,
          now,
        );
        recency = temporalDecayMultiplier;
      }

      let consolidation = 0.7;
      if (candidate.contradicted) {
        consolidation = 0.2;
      } else if (candidate.source === 'knowledge_graph') {
        consolidation = 1.0;
      } else if (candidate.source === 'historical') {
        consolidation = 0.85;
      } else if (candidate.source === 'vector') {
        consolidation = 0.75;
      } else if (candidate.source === 'fts') {
        consolidation = 0.65;
      }

      if (trust < this.weights.minTrustThreshold) {
        continue;
      }

      const rawScore =
        this.weights.relevance * relevance +
        this.weights.trust * trust +
        this.weights.recency * recency +
        this.weights.frequency * frequency +
        this.weights.diversity * diversity +
        this.weights.consolidation * consolidation;

      const contradictionMultiplier = candidate.contradicted ? 0.6 : 1.0;
      const finalCompositeScore = Math.max(
        0,
        Math.min(1, rawScore * temporalDecayMultiplier * contradictionMultiplier),
      );

      let spilled = false;
      let processedValue = candidate.value;
      if (candidate.value && candidate.value.length > this.weights.maxCharsPerEntry) {
        processedValue =
          candidate.value.slice(0, this.weights.maxCharsPerEntry) + '... [SPILL]';
        spilled = true;
      }

      scoredList.push({
        candidate: {
          ...candidate,
          value: processedValue,
        },
        compositeScore: Math.round(finalCompositeScore * 10000) / 10000,
        dimensionScores: {
          relevance,
          trust,
          recency,
          frequency,
          diversity,
          consolidation,
        },
        temporalDecayMultiplier: Math.round(temporalDecayMultiplier * 10000) / 10000,
        spilled,
        contradictionFlagged: Boolean(candidate.contradicted),
      });
    }

    return this.attachLineage(scoredList, query, topK, new Date(now).toISOString());
  }

  public createAuditReceipt(
    query: string,
    skippedTrivial: boolean,
    totalCandidates: number,
    selectedCount: number,
    causalTrace?: RecallCausalTrace,
  ): RecallAuditReceipt {
    const timestamp = this.clock().toISOString();
    const payload = `${query}:${skippedTrivial}:${totalCandidates}:${selectedCount}:${timestamp}`;
    const signature = crypto.createHash('sha256').update(payload).digest('hex');
    const receiptId = `receipt_recall_${signature.slice(0, 16)}`;

    return {
      receiptId,
      query,
      skippedTrivial,
      totalCandidates,
      selectedCount,
      timestamp,
      signature,
      causalTrace,
    };
  }

  private attachLineage(
    scoredList: ScoredMemoryResult[],
    query: string,
    topK: number,
    timestamp: string,
  ): ScoredMemoryResult[] {
    scoredList.sort((a, b) => b.compositeScore - a.compositeScore);
    const topResults = scoredList.slice(0, topK);

    return topResults.map((result, idx) => {
      const rank = idx + 1;
      const dims = result.dimensionScores;
      const relContrib = Math.round(this.weights.relevance * dims.relevance * 10000) / 10000;
      const trustContrib = Math.round(this.weights.trust * dims.trust * 10000) / 10000;
      const recencyContrib = Math.round(this.weights.recency * dims.recency * 10000) / 10000;
      const freqContrib = Math.round(this.weights.frequency * dims.frequency * 10000) / 10000;
      const divContrib = Math.round(this.weights.diversity * dims.diversity * 10000) / 10000;
      const consolContrib = Math.round(this.weights.consolidation * dims.consolidation * 10000) / 10000;

      const lineage: RecallCausalLineage = {
        query,
        memoryKey: result.candidate.key,
        rank,
        finalScore: result.compositeScore,
        relevanceContribution: relContrib,
        trustContribution: trustContrib,
        recencyContribution: recencyContrib,
        frequencyContribution: freqContrib,
        diversityContribution: divContrib,
        consolidationContribution: consolContrib,
        selectedReason: `Ranked #${rank} with composite score ${result.compositeScore.toFixed(4)} (relevance=${relContrib}, trust=${trustContrib}, recency=${recencyContrib}).`,
        timestamp,
      };

      return {
        ...result,
        lineage,
      };
    });
  }

  private resolveWeights(options: MemoryRecallScorerOptions): MemoryRecallWeights {
    let fileWeights: Partial<MemoryRecallWeights> = {};
    const configPath =
      options.configPath ||
      path.join(process.cwd(), 'config', 'memory-recall-weights.json');

    if (fs.existsSync(configPath)) {
      try {
        const raw = fs.readFileSync(configPath, 'utf8');
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          fileWeights = parsed as Partial<MemoryRecallWeights>;
        }
      } catch (error: unknown) {
        logger.warn(`[MemoryRecallScorer] Failed to parse weights config from ${configPath}:`, error);
        fileWeights = {};
      }
    }

    const merged = {
      ...DEFAULT_WEIGHTS,
      ...fileWeights,
      ...(options.weights || {}),
    };

    return {
      relevance: this.validateWeight(merged.relevance, DEFAULT_WEIGHTS.relevance),
      trust: this.validateWeight(merged.trust, DEFAULT_WEIGHTS.trust),
      recency: this.validateWeight(merged.recency, DEFAULT_WEIGHTS.recency),
      frequency: this.validateWeight(merged.frequency, DEFAULT_WEIGHTS.frequency),
      diversity: this.validateWeight(merged.diversity, DEFAULT_WEIGHTS.diversity),
      consolidation: this.validateWeight(merged.consolidation, DEFAULT_WEIGHTS.consolidation),
      halfLifeDays: Math.max(1, this.validateWeight(merged.halfLifeDays, DEFAULT_WEIGHTS.halfLifeDays)),
      minTrustThreshold: Math.max(0, Math.min(1, this.validateWeight(merged.minTrustThreshold, DEFAULT_WEIGHTS.minTrustThreshold))),
      maxCharsPerEntry: Math.max(10, Math.floor(this.validateWeight(merged.maxCharsPerEntry, DEFAULT_WEIGHTS.maxCharsPerEntry))),
    };
  }

  private validateWeight(value: unknown, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
  }
}
