import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  IMemoryRecallScorer,
  MemoryCandidate,
  MemoryRecallWeights,
  RecallAuditReceipt,
  ScoredMemoryResult,
} from '../../contracts/memory/MemoryRecallScorerContract.js';
import type { IMemoryTrustLedger } from '../../contracts/memory/MemoryTrustLedgerContract.js';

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

const TRIVIAL_PROMPTS = new Set([
  'hi',
  'hello',
  'hello there',
  'hey',
  'hey there',
  'hi there',
  'greetings',
  'good day',
  'good morning',
  'good afternoon',
  'good evening',
  'thanks',
  'thank you',
  'thank you very much',
  'thanks a lot',
  'thx',
  'ok',
  'okay',
  'k',
  'yes',
  'yep',
  'no',
  'nope',
  'sure',
  'bye',
  'goodbye',
]);

export interface MemoryRecallScorerOptions {
  readonly weights?: Partial<MemoryRecallWeights>;
  readonly trustLedger?: IMemoryTrustLedger;
  readonly clock?: () => Date;
  readonly configPath?: string;
}

export class MemoryRecallScorer implements IMemoryRecallScorer {
  private readonly weights: MemoryRecallWeights;
  private readonly trustLedger: IMemoryTrustLedger | null;
  private readonly clock: () => Date;

  constructor(options: MemoryRecallScorerOptions = {}) {
    this.clock = options.clock ?? (() => new Date());
    this.trustLedger = options.trustLedger ?? null;
    this.weights = this.resolveWeights(options);
  }

  public isTrivialPrompt(prompt: string): boolean {
    if (!prompt) return true;
    const clean = prompt
      .trim()
      .toLowerCase()
      .replace(/[!?,.:;]+$/g, '')
      .trim();

    if (TRIVIAL_PROMPTS.has(clean)) {
      return true;
    }

    const greetingWords = new Set(['hi', 'hello', 'hey', 'greetings']);
    const fillerWords = new Set(['there', 'again', 'all', 'everyone', 'friend', 'bot', 'assistant', 'team']);
    const parts = clean.split(/\s+/);
    if (parts.length === 2 && greetingWords.has(parts[0]) && fillerWords.has(parts[1])) {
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
        const createdMs = Date.parse(candidate.createdAt);
        if (!Number.isNaN(createdMs) && createdMs <= now) {
          const ageInDays = (now - createdMs) / (1000 * 60 * 60 * 24);
          temporalDecayMultiplier = Math.pow(
            0.5,
            ageInDays / Math.max(1, this.weights.halfLifeDays),
          );
          recency = temporalDecayMultiplier;
        }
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

    scoredList.sort((a, b) => b.compositeScore - a.compositeScore);
    return scoredList.slice(0, topK);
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
        const createdMs = Date.parse(candidate.createdAt);
        if (!Number.isNaN(createdMs) && createdMs <= now) {
          const ageInDays = (now - createdMs) / (1000 * 60 * 60 * 24);
          temporalDecayMultiplier = Math.pow(
            0.5,
            ageInDays / Math.max(1, this.weights.halfLifeDays),
          );
          recency = temporalDecayMultiplier;
        }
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

    scoredList.sort((a, b) => b.compositeScore - a.compositeScore);
    const topResults = scoredList.slice(0, topK);

    // Record recall in ledger for winning candidates
    if (this.trustLedger) {
      for (const res of topResults) {
        await this.trustLedger.recordRecall(res.candidate.key, queryHash);
      }
    }

    return topResults;
  }

  public createAuditReceipt(
    query: string,
    skippedTrivial: boolean,
    totalCandidates: number,
    selectedCount: number,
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
    };
  }

  private resolveWeights(options: MemoryRecallScorerOptions): MemoryRecallWeights {
    let fileWeights: Partial<MemoryRecallWeights> = {};
    const configPath =
      options.configPath ||
      path.join(process.cwd(), 'config', 'memory-recall-weights.json');

    if (fs.existsSync(configPath)) {
      try {
        const raw = fs.readFileSync(configPath, 'utf8');
        fileWeights = JSON.parse(raw);
      } catch {
        fileWeights = {};
      }
    }

    return {
      ...DEFAULT_WEIGHTS,
      ...fileWeights,
      ...(options.weights || {}),
    };
  }
}