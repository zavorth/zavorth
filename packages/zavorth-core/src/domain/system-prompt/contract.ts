/**
 * Canonical vocabulary for layered system prompt composition.
 *
 * This module is framework-free on purpose: the gateway, the desktop and any
 * future surface describe the same run-scoped facts with the same words. It
 * never carries prompt text, absolute paths or provider receipts; it only
 * describes who contributed, at which stage, with which disposition and size.
 *
 * The closed version-1 shape is persisted with the session report and must
 * stay additive. Unknown, malformed or future data is lineage unknown, never
 * a guess.
 */

/** Ownership layer of one contribution to the assembled prompt. */
export type SessionSystemPromptLayer =
  | 'core'
  | 'workspace'
  | 'personal'
  | 'provider'
  | 'hook'
  | 'runtime'
  | 'transport'
  | 'other';

/** Real mutation or observation boundary the producer measured. */
export type SessionSystemPromptStage =
  | 'source'
  | 'bootstrap-budget'
  | 'render'
  | 'provider-transform'
  | 'tool-refresh'
  | 'prompt-build'
  | 'model-identity'
  | 'dispatch'
  | 'provider-payload'
  | 'provider-wire'
  | 'cli-finalize'
  | 'cli-dispatch'
  | 'other';

/** Where the observed text lives relative to the provider cache. */
export type SessionSystemPromptCacheRegion =
  | 'stable'
  | 'dynamic'
  | 'mixed'
  | 'model-only'
  | 'outside-cache'
  | 'unknown';

/** Measured fate of one declared source. */
export type SessionSystemPromptDisposition =
  | 'injected'
  | 'missing'
  | 'truncated'
  | 'dropped'
  | 'excluded'
  | 'unknown';

/** Declared policy conflict; the key is stable and never prompt text. */
export type SessionSystemPromptConflict = {
  key: string;
  outcome: 'winner' | 'overridden' | 'merged' | 'unknown';
  winnerSourceId?: string;
};

/** One recorded source contribution. */
export type SessionSystemPromptCompositionEntry = {
  /** Shared by entries and stages within one run-scoped composition. */
  sequence: number;
  /** Opaque, stable source identity; never an absolute path or prompt fragment. */
  sourceId: string;
  layer: SessionSystemPromptLayer;
  stage: SessionSystemPromptStage;
  cacheRegion: SessionSystemPromptCacheRegion;
  disposition: SessionSystemPromptDisposition;
  /** Finite observation timestamp. */
  generatedAt: number;
  /** Producer-observed size when known. */
  chars?: number;
  conflict?: SessionSystemPromptConflict;
};

/** How the exact scoped observation reached the provider or the CLI. */
export type SessionSystemPromptSubmission =
  | 'provider-api'
  | 'google-cached-contents'
  | 'cli-argv'
  | 'cli-file'
  | 'cli-plugin'
  | 'cli-node'
  | 'none'
  | 'unknown';

/** Unit boundary the observation was measured at. */
export type SessionSystemPromptScope =
  | 'system-prompt'
  | 'provider-request-payload'
  | 'provider-wire-body'
  | 'cli-system-prompt';

/** One recorded stage observation. */
export type SessionSystemPromptCompositionStage = {
  /** Shared by entries and stages within one run-scoped composition. */
  sequence: number;
  stage: SessionSystemPromptStage;
  cacheRegion: SessionSystemPromptCacheRegion;
  /**
   * Producer-observed size without renaming the field: UTF-16 code units for a
   * logical prompt, and the producer's byteWeight/byteLength for a provider
   * request payload or wire body.
   */
  chars: number;
  /** Lowercase SHA-256 digest of the exact scoped observation. */
  hash: string;
  scope: SessionSystemPromptScope;
  /** Finite observation timestamp. */
  generatedAt: number;
  submission?: SessionSystemPromptSubmission;
};

/** Closed version-1 composition attached to one run-scoped report. */
export type SessionSystemPromptComposition = {
  version: 1;
  /** Next shared sequence to assign; persisted with the run-scoped report. */
  nextSequence: number;
  entries: SessionSystemPromptCompositionEntry[];
  stages: SessionSystemPromptCompositionStage[];
  omittedEntries: number;
  omittedStages: number;
};

export const SYSTEM_PROMPT_COMPOSITION_VERSION = 1;

/** Bounded retention so one pathological run cannot grow the report forever. */
export const SYSTEM_PROMPT_COMPOSITION_MAX_ENTRIES = 256;
export const SYSTEM_PROMPT_COMPOSITION_MAX_STAGES = 256;

/** Opaque identities are bounded; a longer value is not a valid source id. */
export const SYSTEM_PROMPT_COMPOSITION_MAX_ID_CHARS = 160;

export const SYSTEM_PROMPT_LAYERS: readonly SessionSystemPromptLayer[] = [
  'core',
  'workspace',
  'personal',
  'provider',
  'hook',
  'runtime',
  'transport',
  'other',
];

export const SYSTEM_PROMPT_STAGES: readonly SessionSystemPromptStage[] = [
  'source',
  'bootstrap-budget',
  'render',
  'provider-transform',
  'tool-refresh',
  'prompt-build',
  'model-identity',
  'dispatch',
  'provider-payload',
  'provider-wire',
  'cli-finalize',
  'cli-dispatch',
  'other',
];

export const SYSTEM_PROMPT_CACHE_REGIONS: readonly SessionSystemPromptCacheRegion[] = [
  'stable',
  'dynamic',
  'mixed',
  'model-only',
  'outside-cache',
  'unknown',
];

export const SYSTEM_PROMPT_DISPOSITIONS: readonly SessionSystemPromptDisposition[] = [
  'injected',
  'missing',
  'truncated',
  'dropped',
  'excluded',
  'unknown',
];

export const SYSTEM_PROMPT_CONFLICT_OUTCOMES: readonly SessionSystemPromptConflict['outcome'][] = [
  'winner',
  'overridden',
  'merged',
  'unknown',
];

export const SYSTEM_PROMPT_SUBMISSIONS: readonly SessionSystemPromptSubmission[] = [
  'provider-api',
  'google-cached-contents',
  'cli-argv',
  'cli-file',
  'cli-plugin',
  'cli-node',
  'none',
  'unknown',
];

export const SYSTEM_PROMPT_SCOPES: readonly SessionSystemPromptScope[] = [
  'system-prompt',
  'provider-request-payload',
  'provider-wire-body',
  'cli-system-prompt',
];

/**
 * Scopes measured at the provider boundary weigh bytes, not characters. The
 * unit belongs to the observed scope, so the projection never guesses.
 */
export function systemPromptScopeUnit(scope: SessionSystemPromptScope): 'chars' | 'bytes' {
  return scope === 'provider-request-payload' || scope === 'provider-wire-body'
    ? 'bytes'
    : 'chars';
}
