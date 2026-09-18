/**
 * Public contracts for the Mnemos Memory Counterfactual Backtest Harness.
 * Phase 21 (F21.1) — Evidence-based candidate memory promotion via utility lift.
 */

export type BacktestEvaluationEpisode = {
  readonly id: string;
  readonly query: string;
  readonly expectedKeywords: readonly string[];
  readonly groundTruthContext?: string;
  readonly idealCategory?: string;
};

export type BacktestCorpus = {
  readonly corpusId: string;
  readonly version: string;
  readonly description: string;
  readonly episodes: readonly BacktestEvaluationEpisode[];
};

export type BacktestCandidateInput = {
  readonly key: string;
  readonly value: string;
  readonly category?: string | null;
};

export type MemoryBacktestOptions = {
  readonly minLiftThreshold?: number;
  readonly corpusPath?: string;
  readonly customCorpus?: BacktestCorpus;
  readonly clock?: () => Date;
};

export type MemoryBacktestResult = {
  readonly candidateKey: string;
  readonly corpusId: string;
  readonly baselineScore: number;
  readonly augmentedScore: number;
  readonly lift: number;
  readonly promoted: boolean;
  readonly minLiftThreshold: number;
  readonly evaluatedEpisodesCount: number;
  readonly timestamp: string;
  readonly receipt: MemoryBacktestReceipt;
};

export type MemoryBacktestReceipt = {
  readonly receiptId: string;
  readonly candidateKey: string;
  readonly corpusId: string;
  readonly lift: number;
  readonly baselineScore: number;
  readonly augmentedScore: number;
  readonly promoted: boolean;
  readonly timestamp: string;
  readonly signature: string;
};

export interface IMemoryBacktestHarness {
  runBacktest(
    candidate: BacktestCandidateInput,
    options?: MemoryBacktestOptions,
  ): Promise<MemoryBacktestResult>;

  runBacktestSync(
    candidate: BacktestCandidateInput,
    options?: MemoryBacktestOptions,
  ): MemoryBacktestResult;

  getEvaluationCorpus(): BacktestCorpus;
}
