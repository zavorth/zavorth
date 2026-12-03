import type {
  SessionSystemPromptConflict,
  SessionSystemPromptDisposition,
  SessionSystemPromptLayer,
  SessionSystemPromptScope,
  SessionSystemPromptStage,
  SessionSystemPromptSubmission,
} from "../../../src/config/sessions/session-system-prompt-report.js";

/**
 * Read-side mirror of the producer's closed version-1 composition contract.
 *
 * The browser bundle must not import the agent runtime that writes this
 * contract, so the surface validates persisted compositions on its own. The
 * producer stays the authority; this mirror only decides what may be shown and
 * refuses anything it cannot read.
 */
const MAX_ENTRIES = 256;
const MAX_STAGES = 256;
const MAX_ID_CHARS = 160;
const SHA256_HEX = /^[0-9a-f]{64}$/u;

const LAYERS = new Set<SessionSystemPromptLayer>([
  "core",
  "workspace",
  "personal",
  "provider",
  "hook",
  "runtime",
  "transport",
  "other",
]);
const STAGES = new Set<SessionSystemPromptStage>([
  "source",
  "bootstrap-budget",
  "render",
  "provider-transform",
  "tool-refresh",
  "prompt-build",
  "model-identity",
  "dispatch",
  "provider-payload",
  "provider-wire",
  "cli-finalize",
  "cli-dispatch",
  "other",
]);
const DISPOSITIONS = new Set<SessionSystemPromptDisposition>([
  "injected",
  "missing",
  "truncated",
  "dropped",
  "excluded",
  "unknown",
]);
const CONFLICT_OUTCOMES = new Set<SessionSystemPromptConflict["outcome"]>([
  "winner",
  "overridden",
  "merged",
  "unknown",
]);
const SCOPES = new Set<SessionSystemPromptScope>([
  "system-prompt",
  "provider-request-payload",
  "provider-wire-body",
  "cli-system-prompt",
]);
const SUBMISSIONS = new Set<SessionSystemPromptSubmission>([
  "provider-api",
  "google-cached-contents",
  "cli-argv",
  "cli-file",
  "cli-plugin",
  "cli-node",
  "none",
  "unknown",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) > 0;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Opaque source identities are never absolute paths or prompt fragments. */
function isValidIdentity(value: unknown): value is string {
  if (typeof value !== "string" || value.trim().length === 0) {
    return false;
  }
  if (value.length > MAX_ID_CHARS || value.includes("\0")) {
    return false;
  }
  return !/^(?:[A-Za-z]:[\\/]|[\\/])/u.test(value);
}

function normalizeLayer(value: unknown): SessionSystemPromptLayer {
  return typeof value === "string" && LAYERS.has(value as SessionSystemPromptLayer)
    ? (value as SessionSystemPromptLayer)
    : "other";
}

function normalizeStage(value: unknown): SessionSystemPromptStage {
  return typeof value === "string" && STAGES.has(value as SessionSystemPromptStage)
    ? (value as SessionSystemPromptStage)
    : "other";
}

function normalizeDisposition(value: unknown): SessionSystemPromptDisposition {
  return typeof value === "string" && DISPOSITIONS.has(value as SessionSystemPromptDisposition)
    ? (value as SessionSystemPromptDisposition)
    : "unknown";
}

function normalizeConflictOutcome(
  value: unknown,
): SessionSystemPromptConflict["outcome"] {
  return typeof value === "string" && CONFLICT_OUTCOMES.has(value as SessionSystemPromptConflict["outcome"])
    ? (value as SessionSystemPromptConflict["outcome"])
    : "unknown";
}

function normalizeSubmission(value: unknown): SessionSystemPromptSubmission {
  return typeof value === "string" && SUBMISSIONS.has(value as SessionSystemPromptSubmission)
    ? (value as SessionSystemPromptSubmission)
    : "unknown";
}

type ReadConflict = {
  key: string;
  outcome: SessionSystemPromptConflict["outcome"];
  winnerSourceId: string | null;
};

type ReadEntry = {
  sequence: number;
  sourceId: string;
  layer: SessionSystemPromptLayer;
  stage: SessionSystemPromptStage;
  disposition: SessionSystemPromptDisposition;
  chars: number | null;
  conflict: ReadConflict | null;
};

type ReadStage = {
  sequence: number;
  stage: SessionSystemPromptStage;
  scope: SessionSystemPromptScope;
  submission: SessionSystemPromptSubmission | null;
  chars: number;
  hash: string;
};

type ReadComposition = {
  entries: ReadEntry[];
  stages: ReadStage[];
  omittedEntries: number;
  omittedStages: number;
};

function readConflict(value: unknown): ReadConflict | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!isRecord(value) || !isValidIdentity(value.key)) {
    return undefined;
  }
  if (value.winnerSourceId !== undefined && !isValidIdentity(value.winnerSourceId)) {
    return undefined;
  }
  return {
    key: value.key,
    outcome: normalizeConflictOutcome(value.outcome),
    winnerSourceId: typeof value.winnerSourceId === "string" ? value.winnerSourceId : null,
  };
}

function readEntry(value: unknown): ReadEntry | undefined {
  if (!isRecord(value) || !isPositiveSafeInteger(value.sequence)) {
    return undefined;
  }
  if (!isValidIdentity(value.sourceId) || !isFiniteNumber(value.generatedAt)) {
    return undefined;
  }
  const chars = value.chars;
  if (chars !== undefined && !isNonNegativeSafeInteger(chars)) {
    return undefined;
  }
  const conflict = readConflict(value.conflict);
  if (value.conflict !== undefined && conflict === undefined) {
    return undefined;
  }
  return {
    sequence: value.sequence,
    sourceId: value.sourceId,
    layer: normalizeLayer(value.layer),
    stage: normalizeStage(value.stage),
    disposition: normalizeDisposition(value.disposition),
    chars: chars === undefined ? null : chars,
    conflict: conflict ?? null,
  };
}

function readStage(value: unknown): ReadStage | undefined {
  if (!isRecord(value) || !isPositiveSafeInteger(value.sequence)) {
    return undefined;
  }
  const hash = value.hash;
  const chars = value.chars;
  const scope = value.scope;
  if (
    typeof hash !== "string" ||
    !SHA256_HEX.test(hash) ||
    !isNonNegativeSafeInteger(chars) ||
    !isFiniteNumber(value.generatedAt) ||
    typeof scope !== "string" ||
    !SCOPES.has(scope as SessionSystemPromptScope)
  ) {
    return undefined;
  }
  const submission = value.submission;
  return {
    sequence: value.sequence,
    stage: normalizeStage(value.stage),
    scope: scope as SessionSystemPromptScope,
    submission: submission === undefined ? null : normalizeSubmission(submission),
    chars,
    hash,
  };
}

function hasStrictlyIncreasingSequences(
  entries: readonly ReadEntry[],
  stages: readonly ReadStage[],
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

/** Reads one persisted composition, or refuses it when the contract is broken. */
function readComposition(value: unknown): ReadComposition | undefined {
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !isPositiveSafeInteger(value.nextSequence) ||
    !Array.isArray(value.entries) ||
    !Array.isArray(value.stages) ||
    value.entries.length > MAX_ENTRIES ||
    value.stages.length > MAX_STAGES ||
    !isNonNegativeSafeInteger(value.omittedEntries) ||
    !isNonNegativeSafeInteger(value.omittedStages)
  ) {
    return undefined;
  }

  const entries: ReadEntry[] = [];
  for (const rawEntry of value.entries) {
    const entry = readEntry(rawEntry);
    if (!entry) {
      return undefined;
    }
    entries.push(entry);
  }
  const stages: ReadStage[] = [];
  for (const rawStage of value.stages) {
    const stage = readStage(rawStage);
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
  if (!Number.isSafeInteger(assignedCount) || value.nextSequence !== assignedCount + 1) {
    return undefined;
  }

  return {
    entries,
    stages,
    omittedEntries: value.omittedEntries,
    omittedStages: value.omittedStages,
  };
}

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
    outcome: SessionSystemPromptConflict["outcome"];
    winnerSourceId: string | null;
  } | null;
};

/** One recorded stage observation, projected for display. */
export type SystemPromptLineageStage = {
  sequence: number;
  stage: SessionSystemPromptStage;
  scope: SessionSystemPromptScope;
  submission: SessionSystemPromptSubmission | null;
  chars: number;
  hash: string;
};

export type SystemPromptLineage = {
  known: boolean;
  entries: SystemPromptLineageEntry[];
  stages: SystemPromptLineageStage[];
  omittedEntries: number;
  omittedStages: number;
};

export function buildSystemPromptLineage(composition: unknown): SystemPromptLineage {
  const normalized = readComposition(composition);
  if (!normalized) {
    return { known: false, entries: [], stages: [], omittedEntries: 0, omittedStages: 0 };
  }
  return {
    known: true,
    entries: normalized.entries.map((entry) => ({
      sequence: entry.sequence,
      sourceId: entry.sourceId,
      layer: entry.layer,
      stage: entry.stage,
      disposition: entry.disposition,
      chars: entry.chars,
      conflict: entry.conflict
        ? {
            key: entry.conflict.key,
            outcome: entry.conflict.outcome,
            winnerSourceId: entry.conflict.winnerSourceId,
          }
        : null,
    })),
    stages: normalized.stages.map((stage) => ({
      sequence: stage.sequence,
      stage: stage.stage,
      scope: stage.scope,
      submission: stage.submission,
      chars: stage.chars,
      hash: stage.hash.slice(0, 8),
    })),
    omittedEntries: normalized.omittedEntries,
    omittedStages: normalized.omittedStages,
  };
}

/** Operator words for the closed protocol enums. */
export type SystemPromptLineageVocabulary = {
  layers: Record<SessionSystemPromptLayer, string>;
  stages: Record<SessionSystemPromptStage, string>;
  scopes: Record<SessionSystemPromptScope, string>;
  submissions: Record<SessionSystemPromptSubmission, string>;
};

/**
 * Builds the shared vocabulary from one translation function. Each surface
 * passes its own `t`, so no surface inherits another surface's wording and the
 * library stays free of any i18n runtime dependency.
 */
export function buildSystemPromptLineageVocabulary(
  translate: (key: string) => string,
): SystemPromptLineageVocabulary {
  return {
    layers: {
      core: translate("systemPromptLineage.layers.core"),
      workspace: translate("systemPromptLineage.layers.workspace"),
      personal: translate("systemPromptLineage.layers.personal"),
      provider: translate("systemPromptLineage.layers.provider"),
      hook: translate("systemPromptLineage.layers.hook"),
      runtime: translate("systemPromptLineage.layers.runtime"),
      transport: translate("systemPromptLineage.layers.transport"),
      other: translate("systemPromptLineage.layers.other"),
    },
    stages: {
      source: translate("systemPromptLineage.stages.source"),
      "bootstrap-budget": translate("systemPromptLineage.stages.bootstrap-budget"),
      render: translate("systemPromptLineage.stages.render"),
      "provider-transform": translate("systemPromptLineage.stages.provider-transform"),
      "tool-refresh": translate("systemPromptLineage.stages.tool-refresh"),
      "prompt-build": translate("systemPromptLineage.stages.prompt-build"),
      "model-identity": translate("systemPromptLineage.stages.model-identity"),
      dispatch: translate("systemPromptLineage.stages.dispatch"),
      "provider-payload": translate("systemPromptLineage.stages.provider-payload"),
      "provider-wire": translate("systemPromptLineage.stages.provider-wire"),
      "cli-finalize": translate("systemPromptLineage.stages.cli-finalize"),
      "cli-dispatch": translate("systemPromptLineage.stages.cli-dispatch"),
      other: translate("systemPromptLineage.stages.other"),
    },
    scopes: {
      "system-prompt": translate("systemPromptLineage.scopes.system-prompt"),
      "provider-request-payload": translate("systemPromptLineage.scopes.provider-request-payload"),
      "provider-wire-body": translate("systemPromptLineage.scopes.provider-wire-body"),
      "cli-system-prompt": translate("systemPromptLineage.scopes.cli-system-prompt"),
    },
    submissions: {
      "provider-api": translate("systemPromptLineage.submissions.provider-api"),
      "google-cached-contents": translate("systemPromptLineage.submissions.google-cached-contents"),
      "cli-argv": translate("systemPromptLineage.submissions.cli-argv"),
      "cli-file": translate("systemPromptLineage.submissions.cli-file"),
      "cli-plugin": translate("systemPromptLineage.submissions.cli-plugin"),
      "cli-node": translate("systemPromptLineage.submissions.cli-node"),
      none: translate("systemPromptLineage.submissions.none"),
      unknown: translate("systemPromptLineage.submissions.unknown"),
    },
  };
}
