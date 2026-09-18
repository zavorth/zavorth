/**
 * Public contracts for the Mnemos REM Sleep Counterfactual Replay.
 * Phase 21 (F21.2) — Counterfactual replay of episodes for rotted/contradicted fact invalidation and trust decay.
 */

export type RemReplayEpisode = {
  readonly episodeId: string;
  readonly actionSummary: string;
  readonly assumedFacts: readonly string[];
  readonly observedOutcome: string;
  readonly timestamp: string;
};

export type RemReplayCurrentFact = {
  readonly key: string;
  readonly value: string;
  readonly category?: string | null;
};

export type RemReplayContradictionAction = 'decay-trust' | 'invalidate' | 'quarantine';

export type RemReplayContradiction = {
  readonly factKey: string;
  readonly originalFact: string;
  readonly contradictingEvidence: string;
  readonly detectedInEpisodeId: string;
  readonly suggestedAction: RemReplayContradictionAction;
  readonly appliedPenalty: number;
};

export type RemReplayReceipt = {
  readonly receiptId: string;
  readonly operation: 'memory.replay.rem.receipt';
  readonly replayedEpisodesCount: number;
  readonly contradictionsFound: number;
  readonly invalidatedFactKeys: readonly string[];
  readonly trustPenaltiesApplied: Readonly<Record<string, number>>;
  readonly timestamp: string;
  readonly signature: string;
};

export type RemReplayOptions = {
  readonly trustPenaltyPerContradiction?: number;
  readonly clock?: () => Date;
};

export type RemReplayResult = {
  readonly episodesReplayed: number;
  readonly contradictions: readonly RemReplayContradiction[];
  readonly invalidatedCount: number;
  readonly receipt: RemReplayReceipt;
};

export interface IMnemosRemReplayService {
  runRemReplay(
    episodes: readonly RemReplayEpisode[],
    currentFacts: readonly RemReplayCurrentFact[],
    options?: RemReplayOptions,
  ): Promise<RemReplayResult>;
}
