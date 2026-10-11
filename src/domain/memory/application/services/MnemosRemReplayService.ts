import crypto from 'node:crypto';
import type { IMemoryTrustLedger } from '../../../../contracts/memory/MemoryTrustLedgerContract.js';
import type {
  IMnemosRemReplayService,
  RemReplayContradiction,
  RemReplayContradictionAction,
  RemReplayCurrentFact,
  RemReplayEpisode,
  RemReplayOptions,
  RemReplayReceipt,
  RemReplayResult,
} from '../../../../contracts/memory/MnemosRemReplayContract.js';

const DEFAULT_PENALTY = 0.25;

const CONTRADICTION_INDICATORS = [
  'not ',
  'no longer',
  'deprecated',
  'replaced by',
  'migrated to',
  'invalid',
  'failed due to',
  'false',
  'unsupported',
  'broken by',
  'superseded',
  'removed',
];

export class MnemosRemReplayService implements IMnemosRemReplayService {
  private readonly trustLedger?: IMemoryTrustLedger | null;
  private readonly clock: () => Date;

  constructor(options: {
    trustLedger?: IMemoryTrustLedger | null;
    clock?: () => Date;
  } = {}) {
    this.trustLedger = options.trustLedger ?? null;
    this.clock = options.clock ?? (() => new Date());
  }

  public async runRemReplay(
    episodes: readonly RemReplayEpisode[],
    currentFacts: readonly RemReplayCurrentFact[],
    options: RemReplayOptions = {},
  ): Promise<RemReplayResult> {
    const penaltyAmount = options.trustPenaltyPerContradiction ?? DEFAULT_PENALTY;
    const now = (options.clock ?? this.clock)();
    const timestamp = now.toISOString();

    const factsByKey = new Map<string, RemReplayCurrentFact>();
    for (const fact of currentFacts) {
      factsByKey.set(fact.key.toLowerCase(), fact);
    }

    const contradictions: RemReplayContradiction[] = [];
    const trustPenaltiesApplied: Record<string, number> = {};
    const invalidatedKeys = new Set<string>();

    if (this.trustLedger?.beginBatch) {
      this.trustLedger.beginBatch();
    }

    try {
      for (const episode of episodes) {
        const outcomeLower = episode.observedOutcome.toLowerCase();

        for (const assumedFact of episode.assumedFacts) {
          const assumedLower = assumedFact.toLowerCase();
          const matchedFact =
            factsByKey.get(assumedLower) ||
            Array.from(factsByKey.values()).find(
              (f) =>
                assumedLower.includes(f.key.toLowerCase()) ||
                f.key.toLowerCase().includes(assumedLower),
            );

          const factKey = matchedFact ? matchedFact.key : assumedFact;
          const factValue = matchedFact ? matchedFact.value : assumedFact;

          const isContradicted = this.detectContradiction(assumedFact, factValue, outcomeLower);

          if (isContradicted) {
            let suggestedAction: RemReplayContradictionAction = 'decay-trust';
            let finalTrust = 0.5;

            if (this.trustLedger) {
              if (typeof this.trustLedger.recordRefuted === 'function') {
                const entry = await this.trustLedger.recordRefuted(factKey, penaltyAmount);
                finalTrust = entry.trustScore;
              } else {
                const entry = await this.trustLedger.recordUnhelpful(factKey);
                finalTrust = entry.trustScore;
              }
              trustPenaltiesApplied[factKey] = (trustPenaltiesApplied[factKey] || 0) + penaltyAmount;
            } else {
              trustPenaltiesApplied[factKey] = (trustPenaltiesApplied[factKey] || 0) + penaltyAmount;
            }

            if (finalTrust <= 0.15) {
              suggestedAction = 'invalidate';
              invalidatedKeys.add(factKey);
            } else if (finalTrust <= 0.25) {
              suggestedAction = 'decay-trust';
            }

            contradictions.push({
              factKey,
              originalFact: factValue,
              contradictingEvidence: episode.observedOutcome,
              detectedInEpisodeId: episode.episodeId,
              suggestedAction,
              appliedPenalty: penaltyAmount,
            });
          }
        }
      }
    } finally {
      if (this.trustLedger?.endBatch) {
        await this.trustLedger.endBatch();
      }
    }

    const invalidatedFactKeys = Array.from(invalidatedKeys);
    const payload = `${episodes.length}:${contradictions.length}:${invalidatedFactKeys.join(',')}:${timestamp}`;
    const signature = crypto.createHash('sha256').update(payload).digest('hex');
    const receiptId = `receipt_rem_replay_${signature.slice(0, 16)}`;

    const receipt: RemReplayReceipt = {
      receiptId,
      operation: 'memory.replay.rem.receipt',
      replayedEpisodesCount: episodes.length,
      contradictionsFound: contradictions.length,
      invalidatedFactKeys,
      trustPenaltiesApplied,
      timestamp,
      signature,
    };

    return {
      episodesReplayed: episodes.length,
      contradictions,
      invalidatedCount: invalidatedFactKeys.length,
      receipt,
    };
  }

  private detectContradiction(assumed: string, current: string, outcome: string): boolean {
    const assumedTokens = this.tokenize(assumed);
    const outcomeTokens = this.tokenize(outcome);

    // Check if any contradiction phrase in outcome pairs with assumed tokens
    for (const indicator of CONTRADICTION_INDICATORS) {
      if (outcome.includes(indicator)) {
        for (const token of assumedTokens) {
          if (outcomeTokens.has(token)) {
            return true;
          }
        }
      }
    }

    // Check if current fact value explicitly contradicts the assumption
    const currentTokens = this.tokenize(current);
    if (
      (assumed.includes('sqlite') && current.includes('postgres')) ||
      (assumed.includes('enabled') && current.includes('disabled')) ||
      (assumed.includes('true') && current.includes('false')) ||
      (assumed.includes('deprecated') !== current.includes('deprecated'))
    ) {
      return true;
    }

    return false;
  }

  private tokenize(text: string): Set<string> {
    const tokens = text
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, ' ')
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 2);
    return new Set(tokens);
  }
}
