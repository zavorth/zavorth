/**
 * Read model for surfaces that explain one assembled system prompt.
 *
 * The projection is the only thing a view needs: it normalizes the persisted
 * composition once and exposes bounded rows, so every surface renders the same
 * facts without re-parsing the wire shape. It carries no wording and no
 * formatting; labels, sizes and hash display belong to the surface.
 */

import {
  type SessionSystemPromptComposition,
  type SessionSystemPromptDisposition,
  type SessionSystemPromptLayer,
  type SessionSystemPromptScope,
  type SessionSystemPromptStage,
} from './contract.js';
import { normalizeSessionSystemPromptComposition } from './normalize.js';

/** One recorded source contribution, projected for display. */
export type SystemPromptLineageEntry = {
  sequence: number;
  sourceId: string;
  layer: SessionSystemPromptLayer;
  stage: SessionSystemPromptStage;
  disposition: SessionSystemPromptDisposition;
  chars: number | null;
  conflict: {
    key: string;
    outcome: 'winner' | 'overridden' | 'merged' | 'unknown';
    winnerSourceId: string | null;
  } | null;
};

/** One recorded stage observation, projected for display. */
export type SystemPromptLineageStage = {
  sequence: number;
  stage: SessionSystemPromptStage;
  scope: SessionSystemPromptScope;
  submission: string | null;
  chars: number;
  /** Full lowercase SHA-256 digest; the surface decides how much to show. */
  hash: string;
};

export type SystemPromptLineage = {
  /** False when the record is absent, malformed or from an unknown version. */
  known: boolean;
  entries: SystemPromptLineageEntry[];
  stages: SystemPromptLineageStage[];
  omittedEntries: number;
  omittedStages: number;
};

const UNKNOWN_LINEAGE: SystemPromptLineage = {
  known: false,
  entries: [],
  stages: [],
  omittedEntries: 0,
  omittedStages: 0,
};

/**
 * Projects a persisted composition into the surface read model. An unreadable
 * record reports `known: false` instead of inventing sources or stages.
 */
export function buildSystemPromptLineage(composition: unknown): SystemPromptLineage {
  const normalized: SessionSystemPromptComposition | undefined =
    normalizeSessionSystemPromptComposition(composition);
  if (!normalized) {
    return { ...UNKNOWN_LINEAGE };
  }
  return {
    known: true,
    entries: normalized.entries.map((entry) => ({
      sequence: entry.sequence,
      sourceId: entry.sourceId,
      layer: entry.layer,
      stage: entry.stage,
      disposition: entry.disposition,
      chars: entry.chars ?? null,
      conflict: entry.conflict
        ? {
            key: entry.conflict.key,
            outcome: entry.conflict.outcome,
            winnerSourceId: entry.conflict.winnerSourceId ?? null,
          }
        : null,
    })),
    stages: normalized.stages.map((stage) => ({
      sequence: stage.sequence,
      stage: stage.stage,
      scope: stage.scope,
      submission: stage.submission ?? null,
      chars: stage.chars,
      hash: stage.hash,
    })),
    omittedEntries: normalized.omittedEntries,
    omittedStages: normalized.omittedStages,
  };
}
