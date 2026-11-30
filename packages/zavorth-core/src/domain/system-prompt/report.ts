/**
 * Context weight: the measured breakdown of what occupies one session's
 * context window.
 *
 * The gateway already records this report per session entry; this module owns
 * the read model every surface consumes, so a desktop panel and a web panel
 * explain the same numbers. Parsing happens once at the boundary: a payload
 * that cannot be trusted yields `undefined` (unknown) instead of zeros.
 */

import type { SessionSystemPromptComposition } from './contract.js';
import { normalizeSessionSystemPromptComposition } from './normalize.js';

/** Bounds so one pathological report cannot turn into unbounded render work. */
export const SESSION_CONTEXT_WEIGHT_MAX_FILES = 512;
export const SESSION_CONTEXT_WEIGHT_MAX_SKILLS = 512;
export const SESSION_CONTEXT_WEIGHT_MAX_TOOLS = 512;
export const SESSION_CONTEXT_WEIGHT_MAX_DEFERRED_TOOLS = 512;

export type SessionContextFileOrigin =
  | 'agent-workspace'
  | 'execution-project'
  | 'personal'
  | 'other';

export type SessionContextToolSource = 'zavorth' | 'mcp' | 'client';

/** One bootstrap file that was declared or injected. */
export type SessionContextWeightFile = {
  name: string;
  path: string;
  originKind: SessionContextFileOrigin;
  rootPath: string | null;
  missing: boolean;
  rawChars: number;
  /** Null when the producer could not prove the injected size. */
  injectedChars: number | null;
  truncated: boolean | null;
  /** `verified` only when the producer proved the measurement. */
  injectionStatus: 'verified' | 'native_unverified' | 'unknown';
};

export type SessionContextWeightSkill = {
  name: string;
  blockChars: number;
};

export type SessionContextWeightTool = {
  name: string;
  source: SessionContextToolSource;
  sourceName: string | null;
  serverName: string | null;
  summaryChars: number;
  schemaChars: number;
};

export type SessionContextWeightDeferredTool = {
  name: string;
  source: SessionContextToolSource;
  sourceName: string | null;
  serverName: string | null;
  schemaChars: number | null;
};

/** The subset of the recorded report a context panel actually explains. */
export type SessionContextWeight = {
  generatedAt: number;
  model: string | null;
  provider: string | null;
  systemPromptChars: number;
  /** Null when the producer did not prove the split. */
  projectContextChars: number | null;
  nonProjectContextChars: number | null;
  turnPromptChars: number | null;
  turnRuntimeContextChars: number | null;
  turnModelOnlyPromptChars: number | null;
  files: SessionContextWeightFile[];
  skills: { promptChars: number | null; entries: SessionContextWeightSkill[] };
  tools: {
    listChars: number | null;
    schemaChars: number | null;
    entries: SessionContextWeightTool[];
    deferred: {
      schemaChars: number | null;
      entries: SessionContextWeightDeferredTool[];
    } | null;
  };
  /** Normalized composition, when the producer attached a readable one. */
  composition: SessionSystemPromptComposition | undefined;
};

const FILE_ORIGINS = new Set<SessionContextFileOrigin>([
  'agent-workspace',
  'execution-project',
  'personal',
  'other',
]);
const TOOL_SOURCES = new Set<SessionContextToolSource>(['zavorth', 'mcp', 'client']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonNegativeInteger(value: unknown): number | undefined {
  return Number.isSafeInteger(value) && Number(value) >= 0 ? Number(value) : undefined;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function boundedArray(value: unknown, cap: number): unknown[] | undefined {
  return Array.isArray(value) && value.length <= cap ? value : undefined;
}

function parseFileOrigin(
  value: unknown,
): { kind: SessionContextFileOrigin; rootPath: string | null } {
  if (!isRecord(value)) {
    return { kind: 'other', rootPath: null };
  }
  const kind =
    typeof value.kind === 'string' && FILE_ORIGINS.has(value.kind as SessionContextFileOrigin)
      ? (value.kind as SessionContextFileOrigin)
      : 'other';
  return { kind, rootPath: nonEmptyString(value.rootPath) ?? null };
}

/**
 * A file counts as verified only when the producer measured it. The
 * `native_unverified` marker stays distinguishable instead of being folded into
 * a zero size.
 */
function parseFile(value: unknown): SessionContextWeightFile | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const name = nonEmptyString(value.name);
  const path = nonEmptyString(value.path);
  const rawChars = nonNegativeInteger(value.rawChars);
  if (name === undefined || path === undefined || rawChars === undefined) {
    return undefined;
  }
  const origin = parseFileOrigin(value.origin);
  const missing = value.missing === true;
  if (value.injectionStatus === 'native_unverified') {
    return {
      name,
      path,
      originKind: origin.kind,
      rootPath: origin.rootPath,
      missing,
      rawChars,
      injectedChars: null,
      truncated: null,
      injectionStatus: 'native_unverified',
    };
  }
  if (value.injectionStatus !== undefined && value.injectionStatus !== 'verified') {
    return undefined;
  }
  const injectedChars = nonNegativeInteger(value.injectedChars);
  if (injectedChars === undefined) {
    return {
      name,
      path,
      originKind: origin.kind,
      rootPath: origin.rootPath,
      missing,
      rawChars,
      injectedChars: null,
      truncated: null,
      injectionStatus: 'unknown',
    };
  }
  return {
    name,
    path,
    originKind: origin.kind,
    rootPath: origin.rootPath,
    missing,
    rawChars,
    injectedChars,
    truncated: value.truncated === true,
    injectionStatus: 'verified',
  };
}

function parseSkill(value: unknown): SessionContextWeightSkill | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const name = nonEmptyString(value.name);
  const blockChars = nonNegativeInteger(value.blockChars);
  return name === undefined || blockChars === undefined ? undefined : { name, blockChars };
}

function parseToolSource(value: unknown): SessionContextToolSource {
  return typeof value === 'string' && TOOL_SOURCES.has(value as SessionContextToolSource)
    ? (value as SessionContextToolSource)
    : 'zavorth';
}

function parseTool(value: unknown): SessionContextWeightTool | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const name = nonEmptyString(value.name);
  const summaryChars = nonNegativeInteger(value.summaryChars);
  const schemaChars = nonNegativeInteger(value.schemaChars);
  if (name === undefined || summaryChars === undefined || schemaChars === undefined) {
    return undefined;
  }
  return {
    name,
    source: parseToolSource(value.source),
    sourceName: nonEmptyString(value.sourceName) ?? null,
    serverName: nonEmptyString(value.serverName) ?? null,
    summaryChars,
    schemaChars,
  };
}

function parseDeferredTool(value: unknown): SessionContextWeightDeferredTool | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const name = nonEmptyString(value.name);
  if (name === undefined) {
    return undefined;
  }
  return {
    name,
    source: parseToolSource(value.source),
    sourceName: nonEmptyString(value.sourceName) ?? null,
    serverName: nonEmptyString(value.serverName) ?? null,
    schemaChars: nonNegativeInteger(value.schemaChars) ?? null,
  };
}

function collect<T>(values: unknown[] | undefined, parse: (value: unknown) => T | undefined): T[] {
  if (values === undefined) {
    return [];
  }
  const parsed: T[] = [];
  for (const value of values) {
    const item = parse(value);
    if (item !== undefined) {
      parsed.push(item);
    }
  }
  return parsed;
}

/**
 * Parses one recorded `contextWeight` payload into the surface read model.
 * Returns `undefined` when the report cannot be read: a missing size is never
 * reported as zero.
 */
export function buildSessionContextWeight(value: unknown): SessionContextWeight | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const systemPrompt = value.systemPrompt;
  if (!isRecord(systemPrompt)) {
    return undefined;
  }
  const systemPromptChars = nonNegativeInteger(systemPrompt.chars);
  const generatedAt = finiteNumber(value.generatedAt);
  if (systemPromptChars === undefined || generatedAt === undefined) {
    return undefined;
  }

  const skills = isRecord(value.skills) ? value.skills : {};
  const tools = isRecord(value.tools) ? value.tools : {};
  const turn = isRecord(value.currentTurn) ? value.currentTurn : undefined;
  const deferred = isRecord(tools.deferred) ? tools.deferred : undefined;

  return {
    generatedAt,
    model: nonEmptyString(value.model) ?? null,
    provider: nonEmptyString(value.provider) ?? null,
    systemPromptChars,
    projectContextChars: nonNegativeInteger(systemPrompt.projectContextChars) ?? null,
    nonProjectContextChars: nonNegativeInteger(systemPrompt.nonProjectContextChars) ?? null,
    turnPromptChars: turn === undefined ? null : (nonNegativeInteger(turn.promptChars) ?? null),
    turnRuntimeContextChars:
      turn === undefined ? null : (nonNegativeInteger(turn.runtimeContextChars) ?? null),
    turnModelOnlyPromptChars:
      turn === undefined ? null : (nonNegativeInteger(turn.modelOnlyPromptChars) ?? null),
    files: collect(
      boundedArray(value.injectedWorkspaceFiles, SESSION_CONTEXT_WEIGHT_MAX_FILES),
      parseFile,
    ),
    skills: {
      promptChars: nonNegativeInteger(skills.promptChars) ?? null,
      entries: collect(
        boundedArray(skills.entries, SESSION_CONTEXT_WEIGHT_MAX_SKILLS),
        parseSkill,
      ),
    },
    tools: {
      listChars: nonNegativeInteger(tools.listChars) ?? null,
      schemaChars: nonNegativeInteger(tools.schemaChars) ?? null,
      entries: collect(boundedArray(tools.entries, SESSION_CONTEXT_WEIGHT_MAX_TOOLS), parseTool),
      deferred:
        deferred === undefined
          ? null
          : {
              schemaChars: nonNegativeInteger(deferred.schemaChars) ?? null,
              entries: collect(
                boundedArray(deferred.entries, SESSION_CONTEXT_WEIGHT_MAX_DEFERRED_TOOLS),
                parseDeferredTool,
              ),
            },
    },
    composition: normalizeSessionSystemPromptComposition(value.composition),
  };
}
