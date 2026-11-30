/**
 * Defensive normalization and append helpers for the composition contract.
 *
 * Everything here is pure: no clock, no filesystem, no transport. The producer
 * supplies measured facts; this module decides whether the persisted shape is
 * trustworthy and how the shared sequence advances. A value that cannot be
 * trusted becomes "unknown lineage" (undefined), never a repaired guess.
 */

import {
  SYSTEM_PROMPT_CACHE_REGIONS,
  SYSTEM_PROMPT_COMPOSITION_MAX_ENTRIES,
  SYSTEM_PROMPT_COMPOSITION_MAX_ID_CHARS,
  SYSTEM_PROMPT_COMPOSITION_MAX_STAGES,
  SYSTEM_PROMPT_COMPOSITION_VERSION,
  SYSTEM_PROMPT_CONFLICT_OUTCOMES,
  SYSTEM_PROMPT_DISPOSITIONS,
  SYSTEM_PROMPT_LAYERS,
  SYSTEM_PROMPT_SCOPES,
  SYSTEM_PROMPT_STAGES,
  SYSTEM_PROMPT_SUBMISSIONS,
  type SessionSystemPromptCacheRegion,
  type SessionSystemPromptComposition,
  type SessionSystemPromptCompositionEntry,
  type SessionSystemPromptCompositionStage,
  type SessionSystemPromptConflict,
  type SessionSystemPromptDisposition,
  type SessionSystemPromptLayer,
  type SessionSystemPromptScope,
  type SessionSystemPromptStage,
  type SessionSystemPromptSubmission,
} from './contract.js';

export type SystemPromptCompositionEntryInput = Omit<
  SessionSystemPromptCompositionEntry,
  'sequence'
>;
export type SystemPromptCompositionStageInput = Omit<
  SessionSystemPromptCompositionStage,
  'sequence'
>;

const layers = new Set<SessionSystemPromptLayer>(SYSTEM_PROMPT_LAYERS);
const stages = new Set<SessionSystemPromptStage>(SYSTEM_PROMPT_STAGES);
const cacheRegions = new Set<SessionSystemPromptCacheRegion>(SYSTEM_PROMPT_CACHE_REGIONS);
const dispositions = new Set<SessionSystemPromptDisposition>(SYSTEM_PROMPT_DISPOSITIONS);
const conflictOutcomes = new Set<SessionSystemPromptConflict['outcome']>(
  SYSTEM_PROMPT_CONFLICT_OUTCOMES,
);
const submissions = new Set<SessionSystemPromptSubmission>(SYSTEM_PROMPT_SUBMISSIONS);
const scopes = new Set<SessionSystemPromptScope>(SYSTEM_PROMPT_SCOPES);
const SHA256_HEX = /^[0-9a-f]{64}$/u;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPositiveSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) > 0;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * An opaque identity is bounded, non-empty and never an absolute path: the
 * report may be shared with surfaces that must not learn local paths.
 */
export function isSystemPromptIdentity(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return false;
  }
  if (value.length > SYSTEM_PROMPT_COMPOSITION_MAX_ID_CHARS || value.includes('\0')) {
    return false;
  }
  return !/^(?:[A-Za-z]:[\\/]|[\\/])/u.test(value);
}

function normalizeLayer(value: unknown): SessionSystemPromptLayer {
  return typeof value === 'string' && layers.has(value as SessionSystemPromptLayer)
    ? (value as SessionSystemPromptLayer)
    : 'other';
}

function normalizeStage(value: unknown): SessionSystemPromptStage {
  return typeof value === 'string' && stages.has(value as SessionSystemPromptStage)
    ? (value as SessionSystemPromptStage)
    : 'other';
}

function normalizeCacheRegion(value: unknown): SessionSystemPromptCacheRegion {
  return typeof value === 'string' && cacheRegions.has(value as SessionSystemPromptCacheRegion)
    ? (value as SessionSystemPromptCacheRegion)
    : 'unknown';
}

function normalizeDisposition(value: unknown): SessionSystemPromptDisposition {
  return typeof value === 'string' && dispositions.has(value as SessionSystemPromptDisposition)
    ? (value as SessionSystemPromptDisposition)
    : 'unknown';
}

function normalizeConflictOutcome(value: unknown): SessionSystemPromptConflict['outcome'] {
  return typeof value === 'string' &&
    conflictOutcomes.has(value as SessionSystemPromptConflict['outcome'])
    ? (value as SessionSystemPromptConflict['outcome'])
    : 'unknown';
}

function normalizeSubmission(value: unknown): SessionSystemPromptSubmission {
  return typeof value === 'string' && submissions.has(value as SessionSystemPromptSubmission)
    ? (value as SessionSystemPromptSubmission)
    : 'unknown';
}

function normalizeConflict(value: unknown): SessionSystemPromptConflict | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!isRecord(value) || !isSystemPromptIdentity(value.key)) {
    return undefined;
  }
  if (value.winnerSourceId !== undefined && !isSystemPromptIdentity(value.winnerSourceId)) {
    return undefined;
  }
  return {
    key: value.key,
    outcome: normalizeConflictOutcome(value.outcome),
    ...(value.winnerSourceId === undefined ? {} : { winnerSourceId: value.winnerSourceId }),
  };
}

function normalizeEntry(value: unknown): SessionSystemPromptCompositionEntry | undefined {
  if (!isRecord(value) || !isPositiveSafeInteger(value.sequence)) {
    return undefined;
  }
  if (!isSystemPromptIdentity(value.sourceId) || !isFiniteNumber(value.generatedAt)) {
    return undefined;
  }
  if (value.chars !== undefined && !isNonNegativeSafeInteger(value.chars)) {
    return undefined;
  }
  const conflict = normalizeConflict(value.conflict);
  if (value.conflict !== undefined && conflict === undefined) {
    return undefined;
  }
  return {
    sequence: value.sequence,
    sourceId: value.sourceId,
    layer: normalizeLayer(value.layer),
    stage: normalizeStage(value.stage),
    cacheRegion: normalizeCacheRegion(value.cacheRegion),
    disposition: normalizeDisposition(value.disposition),
    generatedAt: value.generatedAt,
    ...(value.chars === undefined ? {} : { chars: value.chars }),
    ...(conflict === undefined ? {} : { conflict }),
  };
}

function normalizeStageObservation(
  value: unknown,
): SessionSystemPromptCompositionStage | undefined {
  if (!isRecord(value) || !isPositiveSafeInteger(value.sequence)) {
    return undefined;
  }
  if (
    typeof value.hash !== 'string' ||
    !SHA256_HEX.test(value.hash) ||
    !isNonNegativeSafeInteger(value.chars) ||
    !isFiniteNumber(value.generatedAt) ||
    typeof value.scope !== 'string' ||
    !scopes.has(value.scope as SessionSystemPromptScope)
  ) {
    return undefined;
  }
  return {
    sequence: value.sequence,
    stage: normalizeStage(value.stage),
    cacheRegion: normalizeCacheRegion(value.cacheRegion),
    chars: value.chars,
    hash: value.hash,
    scope: value.scope as SessionSystemPromptScope,
    generatedAt: value.generatedAt,
    ...(value.submission === undefined
      ? {}
      : { submission: normalizeSubmission(value.submission) }),
  };
}

/**
 * Entries and stages share one monotonic sequence. A duplicated, out-of-order
 * or unassigned sequence means the recorded facts contradict each other, so the
 * whole composition is rejected instead of silently reordered.
 */
function hasStrictlyIncreasingSequences(
  entries: readonly SessionSystemPromptCompositionEntry[],
  stages: readonly SessionSystemPromptCompositionStage[],
  nextSequence: number,
): boolean {
  const seen = new Set<number>();
  let previousEntrySequence = 0;
  for (const entry of entries) {
    if (
      entry.sequence <= previousEntrySequence ||
      entry.sequence >= nextSequence ||
      seen.has(entry.sequence)
    ) {
      return false;
    }
    previousEntrySequence = entry.sequence;
    seen.add(entry.sequence);
  }
  let previousStageSequence = 0;
  for (const stage of stages) {
    if (
      stage.sequence <= previousStageSequence ||
      stage.sequence >= nextSequence ||
      seen.has(stage.sequence)
    ) {
      return false;
    }
    previousStageSequence = stage.sequence;
    seen.add(stage.sequence);
  }
  return true;
}

/**
 * Classifies one bootstrap observation from measured facts only: a source that
 * cannot prove its injection status stays unknown.
 */
export function classifyBootstrapInjectionDisposition(file: {
  missing?: unknown;
  rawChars?: unknown;
  injectedChars?: unknown;
  injectionStatus?: unknown;
}): SessionSystemPromptDisposition {
  if (file.injectionStatus !== undefined && file.injectionStatus !== 'verified') {
    return 'unknown';
  }
  if (typeof file.missing !== 'boolean') {
    return 'unknown';
  }
  if (file.missing) {
    return 'missing';
  }
  if (
    !Number.isSafeInteger(file.rawChars) ||
    Number(file.rawChars) < 0 ||
    !Number.isSafeInteger(file.injectedChars) ||
    Number(file.injectedChars) < 0
  ) {
    return 'unknown';
  }
  const rawChars = Number(file.rawChars);
  const injectedChars = Number(file.injectedChars);
  if (rawChars === 0) {
    return 'excluded';
  }
  if (injectedChars === 0) {
    return 'dropped';
  }
  return injectedChars < rawChars ? 'truncated' : 'injected';
}

/**
 * Projects persisted composition data onto the closed version-1 contract.
 * Missing, malformed or unsupported data means lineage unknown.
 */
export function normalizeSessionSystemPromptComposition(
  value: unknown,
): SessionSystemPromptComposition | undefined {
  if (
    !isRecord(value) ||
    value.version !== SYSTEM_PROMPT_COMPOSITION_VERSION ||
    !isPositiveSafeInteger(value.nextSequence) ||
    !Array.isArray(value.entries) ||
    !Array.isArray(value.stages) ||
    value.entries.length > SYSTEM_PROMPT_COMPOSITION_MAX_ENTRIES ||
    value.stages.length > SYSTEM_PROMPT_COMPOSITION_MAX_STAGES ||
    !isNonNegativeSafeInteger(value.omittedEntries) ||
    !isNonNegativeSafeInteger(value.omittedStages)
  ) {
    return undefined;
  }

  const entries: SessionSystemPromptCompositionEntry[] = [];
  for (const rawEntry of value.entries) {
    const entry = normalizeEntry(rawEntry);
    if (!entry) {
      return undefined;
    }
    entries.push(entry);
  }
  const stages: SessionSystemPromptCompositionStage[] = [];
  for (const rawStage of value.stages) {
    const stage = normalizeStageObservation(rawStage);
    if (!stage) {
      return undefined;
    }
    stages.push(stage);
  }

  if (!hasStrictlyIncreasingSequences(entries, stages, value.nextSequence)) {
    return undefined;
  }
  const assignedCount =
    entries.length + stages.length + value.omittedEntries + value.omittedStages;
  if (
    !Number.isSafeInteger(assignedCount) ||
    value.nextSequence !== assignedCount + 1
  ) {
    return undefined;
  }

  return {
    version: SYSTEM_PROMPT_COMPOSITION_VERSION,
    nextSequence: value.nextSequence,
    entries,
    stages,
    omittedEntries: value.omittedEntries,
    omittedStages: value.omittedStages,
  };
}

/** Creates an empty run-scoped composition whose first sequence is one. */
export function createSystemPromptComposition(): SessionSystemPromptComposition {
  return {
    version: SYSTEM_PROMPT_COMPOSITION_VERSION,
    nextSequence: 1,
    entries: [],
    stages: [],
    omittedEntries: 0,
    omittedStages: 0,
  };
}

function requireIdentity(value: unknown, label: string): asserts value is string {
  if (!isSystemPromptIdentity(value)) {
    throw new TypeError(`Invalid system prompt composition ${label}`);
  }
}

function normalizeEntryInput(
  input: SystemPromptCompositionEntryInput,
): SystemPromptCompositionEntryInput {
  if (!isRecord(input)) {
    throw new TypeError('Invalid system prompt composition entry input');
  }
  requireIdentity(input.sourceId, 'sourceId');
  if (!isFiniteNumber(input.generatedAt)) {
    throw new TypeError('Invalid system prompt composition entry generatedAt');
  }
  if (input.chars !== undefined && !isNonNegativeSafeInteger(input.chars)) {
    throw new TypeError('Invalid system prompt composition entry chars');
  }
  const conflict = normalizeConflict(input.conflict);
  if (input.conflict !== undefined && conflict === undefined) {
    throw new TypeError('Invalid system prompt composition conflict key');
  }
  return {
    sourceId: input.sourceId,
    layer: normalizeLayer(input.layer),
    stage: normalizeStage(input.stage),
    cacheRegion: normalizeCacheRegion(input.cacheRegion),
    disposition: normalizeDisposition(input.disposition),
    generatedAt: input.generatedAt,
    ...(input.chars === undefined ? {} : { chars: input.chars }),
    ...(conflict === undefined ? {} : { conflict }),
  };
}

function normalizeStageInput(
  input: SystemPromptCompositionStageInput,
): SystemPromptCompositionStageInput {
  if (!isRecord(input)) {
    throw new TypeError('Invalid system prompt composition stage input');
  }
  if (typeof input.hash !== 'string' || !SHA256_HEX.test(input.hash)) {
    throw new TypeError('Invalid system prompt composition stage hash');
  }
  if (!isNonNegativeSafeInteger(input.chars)) {
    throw new TypeError('Invalid system prompt composition stage chars');
  }
  if (!isFiniteNumber(input.generatedAt)) {
    throw new TypeError('Invalid system prompt composition stage generatedAt');
  }
  if (typeof input.scope !== 'string' || !scopes.has(input.scope as SessionSystemPromptScope)) {
    throw new TypeError('Invalid system prompt composition stage scope');
  }
  return {
    stage: normalizeStage(input.stage),
    cacheRegion: normalizeCacheRegion(input.cacheRegion),
    chars: input.chars,
    hash: input.hash,
    scope: input.scope as SessionSystemPromptScope,
    generatedAt: input.generatedAt,
    ...(input.submission === undefined
      ? {}
      : { submission: normalizeSubmission(input.submission) }),
  };
}

function appendBase(
  composition: SessionSystemPromptComposition | undefined,
): SessionSystemPromptComposition {
  if (composition === undefined) {
    return createSystemPromptComposition();
  }
  const normalized = normalizeSessionSystemPromptComposition(composition);
  if (!normalized) {
    throw new TypeError('Invalid system prompt composition');
  }
  return normalized;
}

function nextSequenceValue(composition: SessionSystemPromptComposition): number {
  if (!Number.isSafeInteger(composition.nextSequence + 1)) {
    throw new RangeError('System prompt composition sequence exhausted');
  }
  return composition.nextSequence + 1;
}

/**
 * Appends one source observation without mutating the prior composition.
 * Beyond the retention bound the fact is counted as omitted, never dropped
 * silently: the shared sequence still advances.
 */
export function appendSystemPromptCompositionEntry(
  composition: SessionSystemPromptComposition | undefined,
  input: SystemPromptCompositionEntryInput,
): SessionSystemPromptComposition {
  const base = appendBase(composition);
  const sequence = base.nextSequence;
  const nextSequence = nextSequenceValue(base);
  const normalized = normalizeEntryInput(input);

  if (base.entries.length >= SYSTEM_PROMPT_COMPOSITION_MAX_ENTRIES) {
    return {
      ...base,
      nextSequence,
      entries: [...base.entries],
      stages: [...base.stages],
      omittedEntries: base.omittedEntries + 1,
    };
  }
  return {
    ...base,
    nextSequence,
    entries: [...base.entries, { sequence, ...normalized }],
    stages: [...base.stages],
    omittedEntries: base.omittedEntries,
  };
}

/** Appends one stage observation without mutating the prior composition. */
export function appendSystemPromptCompositionStage(
  composition: SessionSystemPromptComposition | undefined,
  input: SystemPromptCompositionStageInput,
): SessionSystemPromptComposition {
  const base = appendBase(composition);
  const sequence = base.nextSequence;
  const nextSequence = nextSequenceValue(base);
  const normalized = normalizeStageInput(input);

  if (base.stages.length >= SYSTEM_PROMPT_COMPOSITION_MAX_STAGES) {
    return {
      ...base,
      nextSequence,
      entries: [...base.entries],
      stages: [...base.stages],
      omittedStages: base.omittedStages + 1,
    };
  }
  return {
    ...base,
    nextSequence,
    entries: [...base.entries],
    stages: [...base.stages, { sequence, ...normalized }],
    omittedStages: base.omittedStages,
  };
}
