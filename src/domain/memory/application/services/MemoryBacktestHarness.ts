import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../../../logger.js';
import type {
  BacktestCandidateInput,
  BacktestCorpus,
  BacktestEvaluationEpisode,
  IMemoryBacktestHarness,
  MemoryBacktestOptions,
  MemoryBacktestReceipt,
  MemoryBacktestResult,
} from '../../../../contracts/memory/MemoryBacktestContract.js';

const DEFAULT_MIN_LIFT_THRESHOLD = 0.02;

const FALLBACK_CORPUS: BacktestCorpus = {
  corpusId: 'zavorth-fallback-backtest-v1',
  version: '1.0.0',
  description: 'Built-in baseline evaluation corpus for memory lift backtesting',
  episodes: [
    {
      id: 'ep-ts-fallback',
      query: 'What language and type guidelines are enforced?',
      expectedKeywords: ['typescript', 'strict', 'english', 'clean-code'],
      groundTruthContext: 'Strict TypeScript with zero any and English-first comments.',
      idealCategory: 'preference',
    },
    {
      id: 'ep-safety-fallback',
      query: 'What is our policy on recursive file deletion?',
      expectedKeywords: ['prohibited', 'safety', 'atomic'],
      groundTruthContext: 'Batch and recursive deletions are strictly prohibited.',
      idealCategory: 'safety',
    },
  ],
};

export class MemoryBacktestHarness implements IMemoryBacktestHarness {
  private readonly corpus: BacktestCorpus;
  private readonly clock: () => Date;

  constructor(options: MemoryBacktestOptions = {}) {
    this.clock = options.clock ?? (() => new Date());
    this.corpus = this.loadCorpus(options);
  }

  public getEvaluationCorpus(): BacktestCorpus {
    return this.corpus;
  }

  public async runBacktest(
    candidate: BacktestCandidateInput,
    options: MemoryBacktestOptions = {},
  ): Promise<MemoryBacktestResult> {
    return Promise.resolve(this.runBacktestSync(candidate, options));
  }

  public runBacktestSync(
    candidate: BacktestCandidateInput,
    options: MemoryBacktestOptions = {},
  ): MemoryBacktestResult {
    const minLiftThreshold = options.minLiftThreshold ?? DEFAULT_MIN_LIFT_THRESHOLD;
    const episodes = this.corpus.episodes;
    const timestamp = this.clock().toISOString();

    if (episodes.length === 0) {
      const receipt: MemoryBacktestReceipt = {
        receiptId: `receipt_backtest_${crypto.randomBytes(8).toString('hex')}`,
        candidateKey: candidate.key,
        corpusId: this.corpus.corpusId,
        lift: 0,
        baselineScore: 0,
        augmentedScore: 0,
        promoted: false,
        timestamp,
        signature: 'empty-corpus-rejection',
      };
      return {
        candidateKey: candidate.key,
        corpusId: this.corpus.corpusId,
        baselineScore: 0,
        augmentedScore: 0,
        lift: 0,
        promoted: false,
        minLiftThreshold,
        evaluatedEpisodesCount: 0,
        timestamp,
        receipt,
      };
    }

    let totalBaselineScore = 0;
    let totalAugmentedScore = 0;

    for (const episode of episodes) {
      const baselineScore = this.evaluateEpisodeScore(episode, null);
      const augmentedScore = this.evaluateEpisodeScore(episode, candidate);

      totalBaselineScore += baselineScore;
      totalAugmentedScore += augmentedScore;
    }

    const baselineAverage = totalBaselineScore / episodes.length;
    const augmentedAverage = totalAugmentedScore / episodes.length;
    const lift = Math.round((augmentedAverage - baselineAverage) * 10000) / 10000;
    const promoted = lift >= minLiftThreshold;

    const payload = `${candidate.key}:${this.corpus.corpusId}:${lift.toFixed(4)}:${baselineAverage.toFixed(4)}:${augmentedAverage.toFixed(4)}:${promoted}:${timestamp}`;
    const signature = crypto.createHash('sha256').update(payload).digest('hex');
    const receiptId = `receipt_backtest_${signature.slice(0, 16)}`;

    const receipt: MemoryBacktestReceipt = {
      receiptId,
      candidateKey: candidate.key,
      corpusId: this.corpus.corpusId,
      lift,
      baselineScore: Math.round(baselineAverage * 10000) / 10000,
      augmentedScore: Math.round(augmentedAverage * 10000) / 10000,
      promoted,
      timestamp,
      signature,
    };

    return {
      candidateKey: candidate.key,
      corpusId: this.corpus.corpusId,
      baselineScore: receipt.baselineScore,
      augmentedScore: receipt.augmentedScore,
      lift,
      promoted,
      minLiftThreshold,
      evaluatedEpisodesCount: episodes.length,
      timestamp,
      receipt,
    };
  }

  private evaluateEpisodeScore(
    episode: BacktestEvaluationEpisode,
    candidate: BacktestCandidateInput | null,
  ): number {
    const queryTokens = this.tokenize(episode.query);
    const keywords = episode.expectedKeywords.map((kw) => kw.toLowerCase().trim());
    const groundTruthTokens = this.tokenize(episode.groundTruthContext || '');

    // Baseline score reflects default query-ground truth relevance
    let matchedKeywords = 0;
    for (const kw of keywords) {
      if (groundTruthTokens.has(kw) || episode.query.toLowerCase().includes(kw)) {
        matchedKeywords += 1;
      }
    }
    const keywordBaseline = keywords.length > 0 ? matchedKeywords / keywords.length : 0.5;
    let score = keywordBaseline * 0.5;

    if (!candidate) {
      return Math.max(0, Math.min(1, score));
    }

    const candidateTokens = this.tokenize(`${candidate.key} ${candidate.value}`);

    // Check relevance of candidate to this episode
    let candidateQueryOverlap = 0;
    for (const qToken of queryTokens) {
      if (candidateTokens.has(qToken)) {
        candidateQueryOverlap += 1;
      }
    }

    let candidateKeywordMatches = 0;
    for (const kw of keywords) {
      if (candidateTokens.has(kw)) {
        candidateKeywordMatches += 1;
      }
    }

    const queryOverlapRatio = queryTokens.size > 0 ? candidateQueryOverlap / queryTokens.size : 0;
    const keywordMatchRatio = keywords.length > 0 ? candidateKeywordMatches / keywords.length : 0;

    // If candidate provides high-relevance information for this episode query
    if (queryOverlapRatio > 0.1 || keywordMatchRatio > 0.2) {
      const candidateBoost = keywordMatchRatio * 0.4 + queryOverlapRatio * 0.2;
      score += candidateBoost;
    }

    return Math.max(0, Math.min(1, score));
  }

  private tokenize(text: string): Set<string> {
    const tokens = text
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, ' ')
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 1);
    return new Set(tokens);
  }

  private loadCorpus(options: MemoryBacktestOptions): BacktestCorpus {
    if (options.customCorpus) {
      return options.customCorpus;
    }

    const defaultPath =
      options.corpusPath ||
      path.join(process.cwd(), 'config', 'memory-backtest-corpus.json');

    if (fs.existsSync(defaultPath)) {
      try {
        const raw = fs.readFileSync(defaultPath, 'utf8');
        const parsed: unknown = JSON.parse(raw);
        if (
          parsed &&
          typeof parsed === 'object' &&
          'corpusId' in parsed &&
          'episodes' in parsed &&
          Array.isArray((parsed as BacktestCorpus).episodes)
        ) {
          return parsed as BacktestCorpus;
        }
      } catch (error: unknown) {
        logger.warn(`[MemoryBacktestHarness] Failed to load backtest corpus from ${defaultPath}:`, error);
      }
    }

    return FALLBACK_CORPUS;
  }
}
