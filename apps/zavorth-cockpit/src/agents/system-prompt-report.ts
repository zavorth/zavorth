/**
 * System prompt report builder.
 *
 * Session metadata uses this report to account for prompt size, bootstrap file
 * injection, skills, and tool schema footprint without storing raw prompt text.
 */
/**
 * Imports resolve the AI package by source path on purpose.
 *
 * The `@zavorth/ai` alias exists only in the cockpit tsconfig paths and in the
 * published package exports (which expose built `dist` files). The root Jest
 * runner maps `@zavorth/*` to `<rootDir>/src/*`, and this checkout has no
 * `@zavorth/ai` entry in `node_modules`, so the alias resolves nowhere at
 * runtime or in tests. These two subpaths have no alias mapping at all.
 */
import {
  splitSystemPromptCacheBoundary,
  SYSTEM_PROMPT_CACHE_BOUNDARY,
} from "../../packages/ai/src/utils/system-prompt-cache-boundary.js";
import { getPublishedRuntimeToolInputSchema } from "../../packages/ai/src/providers/tool-schema-json-projection.js";
import { sha256Hex } from "@zavorth/normalization-core/node-crypto";
import type {
  SessionSystemPromptCacheRegion,
  SessionSystemPromptComposition,
  SessionSystemPromptLayer,
  SessionSystemPromptReport,
  SessionSystemPromptStage,
  SessionSystemPromptSubmission,
} from "../config/sessions/session-system-prompt-report.js";
import { pruneMapToMaxSize } from "../infra/map-size.js";
import { classifyAgentToolSource } from "../plugins/tool-metadata.js";
import { indexFirstByKey } from "../shared/dedupe-by-key.js";
import type { BootstrapInjectionStat } from "./bootstrap-budget.types.js";
import {
  appendSystemPromptCompositionEntry,
  appendSystemPromptCompositionStage,
  type SystemPromptCompositionEntryInput,
  classifyBootstrapInjectionDisposition,
  createSystemPromptComposition,
  normalizeSessionSystemPromptComposition,
} from "./system-prompt-composition.js";

export {
  appendSystemPromptCompositionEntry,
  appendSystemPromptCompositionStage,
  createSystemPromptComposition,
  normalizeSessionSystemPromptComposition,
};
import type { ToolSearchCatalogEntry } from "./tool-search-types.js";
type PromptReportTool = { name: string; parameters: unknown; description?: string; label?: string };

type ToolReportEntry = SessionSystemPromptReport["tools"]["entries"][number];

// Finalization rebuilds tool objects, while Code Mode updates retained descriptions.
// Cache only the summary digest, with bounded key size and entry count.
const toolSummaryHashCache = new Map<string, string>();
const MAX_TOOL_SUMMARY_HASHES = 512;
const MAX_CACHED_TOOL_SUMMARY_CHARS = 4_096;
const toolSchemaStatsCache = new WeakMap<
  object,
  Pick<ToolReportEntry, "propertiesCount" | "schemaChars" | "schemaHash">
>();

function parseSkillBlocks(skillsPrompt: string): Array<{ name: string; blockChars: number }> {
  return Array.from(skillsPrompt.matchAll(/<skill>[\s\S]*?<\/skill>/gi), (match) => {
    const block = match[0];
    const nameStart = block.search(/<name>\s*[^<]+?\s*<\/name>/i);
    const name =
      nameStart < 0
        ? "(unknown)"
        : block.slice(nameStart + 6, block.indexOf("<", nameStart + 6)).trim() || "(unknown)";
    // Flatten a name-sized string before slicing so captures cannot retain the whole catalog.
    return { name: ` ${name}`.slice(1), blockChars: block.length };
  });
}

function buildToolSchemaStats(
  parameters: unknown,
): Pick<ToolReportEntry, "propertiesCount" | "schemaChars" | "schemaHash"> {
  if (!parameters || typeof parameters !== "object") {
    return { schemaChars: 0, schemaHash: sha256Hex(""), propertiesCount: null };
  }
  const cached = toolSchemaStatsCache.get(parameters);
  if (cached) {
    return cached;
  }
  let schemaJson;
  try {
    schemaJson = JSON.stringify(parameters);
  } catch {
    schemaJson = "";
  }
  const properties = (parameters as Record<string, unknown>).properties;
  const stats = {
    schemaChars: schemaJson.length,
    schemaHash: sha256Hex(schemaJson),
    propertiesCount:
      properties && typeof properties === "object" ? Object.keys(properties).length : null,
  };
  // Tool parameter objects are reused across runs; cache their stable size/hash
  // so report generation stays cheap during frequent prompt rebuilds.
  toolSchemaStatsCache.set(parameters, stats);
  return stats;
}

function resolveSummaryHash(summary: string): string {
  if (summary.length > MAX_CACHED_TOOL_SUMMARY_CHARS) {
    return sha256Hex(summary);
  }
  const cached = toolSummaryHashCache.get(summary);
  if (cached !== undefined) {
    return cached;
  }
  const hash = sha256Hex(summary);
  toolSummaryHashCache.set(summary, hash);
  pruneMapToMaxSize(toolSummaryHashCache, MAX_TOOL_SUMMARY_HASHES);
  return hash;
}

function buildToolsEntries(
  tools: PromptReportTool[],
  catalogEntries?: readonly ToolSearchCatalogEntry[],
): SessionSystemPromptReport["tools"]["entries"] {
  const visibleEntries = catalogEntries
    ? indexFirstByKey(
        catalogEntries.filter((entry) => entry.directVisible),
        (entry) => entry.name,
      )
    : undefined;
  return tools.map((tool) => {
    const name = tool.name;
    const summary = tool.description?.trim() || tool.label?.trim() || "";
    const summaryChars = summary.length;
    const schemaStats = buildToolSchemaStats(tool.parameters);
    const catalogEntry = visibleEntries?.get(name);
    const provenance = catalogEntry ?? classifyAgentToolSource(tool);
    return {
      name,
      summaryChars,
      summaryHash: resolveSummaryHash(summary),
      ...schemaStats,
      source: provenance.source,
      sourceName: provenance.sourceName,
      serverName: provenance.mcp?.serverName,
    };
  });
}

function buildDeferredToolsReport(
  catalogEntries: readonly ToolSearchCatalogEntry[],
): NonNullable<SessionSystemPromptReport["tools"]["deferred"]> {
  const entries = catalogEntries
    .filter((entry) => !entry.directVisible)
    .map((entry) => {
      // Remote/client schemas may be lazy hostile objects. Only their owner's
      // detached JSON publication can supply a size without traversing them.
      const published = getPublishedRuntimeToolInputSchema(entry.parameters);
      const schemaChars =
        published?.json.length ??
        (entry.source === "zavorth" ? buildToolSchemaStats(entry.parameters).schemaChars : null);
      return {
        name: entry.name,
        source: entry.source,
        sourceName: entry.sourceName,
        serverName: entry.mcp?.serverName,
        schemaChars,
      };
    });
  return {
    entries,
    schemaChars: entries.reduce((sum, entry) => sum + (entry.schemaChars ?? 0), 0),
  };
}

function measureRenderedProjectContextChars(systemPrompt: string): number {
  // Project Context ends before the run-scoped capability and catalog instructions.
  const startMarker = "\n# Project Context\n";
  const start = systemPrompt.indexOf(startMarker);
  if (start === -1) {
    return 0;
  }
  const end = systemPrompt.indexOf(SYSTEM_PROMPT_CACHE_BOUNDARY, start + startMarker.length);
  return (end === -1 ? systemPrompt.length : end) - start;
}

function resolveRenderedSkillsPrompt(systemPrompt: string, skillsPrompt: string): string {
  const catalog = skillsPrompt.trim();
  if (!catalog) {
    return "";
  }
  // The renderer places the catalog after this boundary. Workspace examples and
  // provider headings in the stable prefix are not the rendered Skills section.
  const prompt = splitSystemPromptCacheBoundary(systemPrompt)?.dynamicSuffix ?? systemPrompt;
  for (const heading of prompt.matchAll(/(?:^|\n)## Skills\n/g)) {
    const sectionStart = heading.index + heading[0].length;
    const catalogStart = prompt.indexOf(catalog, sectionStart);
    const nextSection = prompt.indexOf("\n#", sectionStart);
    // Match the whole known catalog, allowing headings inside its descriptions,
    // only when it starts in the rendered Skills section.
    if (catalogStart >= 0 && (nextSection < 0 || catalogStart < nextSection)) {
      return catalog;
    }
  }
  return "";
}

export type SystemPromptReportInitialBoundary = {
  stage: SessionSystemPromptStage;
  cacheRegion: SessionSystemPromptCacheRegion;
  submission?: SessionSystemPromptSubmission;
};

function resolveBootstrapLayer(stat: BootstrapInjectionStat): SessionSystemPromptLayer {
  if (stat.origin?.kind === "personal") {
    return "personal";
  }
  if (stat.origin?.kind === "other") {
    return "other";
  }
  return "workspace";
}

function appendBootstrapCompositionEntries(
  composition: SessionSystemPromptComposition,
  stats: readonly BootstrapInjectionStat[],
  generatedAt: number,
): SessionSystemPromptComposition {
  const roleIndexes = new Map<string, number>();
  const sourceIds = stats.map((stat) => {
    const role = resolveBootstrapLayer(stat);
    const index = roleIndexes.get(role) ?? 0;
    roleIndexes.set(role, index + 1);
    return `${role}.bootstrap.${index}`;
  });
  const activePersonalUserIndex = stats.findIndex(
    (stat) =>
      stat.name.toLowerCase() === "user.md" &&
      stat.origin?.kind === "personal" &&
      ["injected", "truncated"].includes(classifyBootstrapInjectionDisposition(stat)),
  );
  const personalWinnerSourceId =
    activePersonalUserIndex >= 0 ? sourceIds[activePersonalUserIndex] : undefined;
  const existingSourceIds = new Set(composition.entries.map((entry) => entry.sourceId));
  let next = composition;
  for (const [index, stat] of stats.entries()) {
    const sourceId = sourceIds[index]!;
    if (existingSourceIds.has(sourceId)) {
      continue;
    }
    const layer = resolveBootstrapLayer(stat);
    const disposition = classifyBootstrapInjectionDisposition(stat);
    const filename = stat.name.toLowerCase();
    const active = disposition === "injected" || disposition === "truncated";
    const conflict =
      filename === "soul.md"
        ? {
            key: "agent-persona",
            outcome: active ? ("winner" as const) : ("unknown" as const),
            ...(active ? { winnerSourceId: sourceId } : {}),
          }
        : filename === "user.md"
          ? {
              key: "human-preferences",
              outcome: personalWinnerSourceId
                ? sourceId === personalWinnerSourceId
                  ? ("winner" as const)
                  : ("overridden" as const)
                : active
                  ? ("winner" as const)
                  : ("unknown" as const),
              ...(personalWinnerSourceId
                ? { winnerSourceId: personalWinnerSourceId }
                : active
                  ? { winnerSourceId: sourceId }
                  : {}),
            }
          : undefined;
    next = appendSystemPromptCompositionEntry(next, {
      sourceId,
      layer,
      stage: "bootstrap-budget",
      cacheRegion: "stable",
      disposition,
      generatedAt,
      ...(disposition === "unknown"
        ? {}
        : { chars: active ? stat.injectedChars : 0 }),
      ...(conflict ? { conflict } : {}),
    });
  }
  return next;
}

/**
 * Publishes one immutable composition update on a live report.
 *
 * The report keeps its identity, so every holder (the running attempt, the
 * session store, the persisted snapshot) observes the newest lineage, while
 * the composition object itself is replaced instead of mutated: the previously
 * published lineage stays readable and unchanged.
 */
export function publishSystemPromptComposition(
  report: SessionSystemPromptReport,
  composition: SessionSystemPromptComposition,
): SessionSystemPromptReport {
  report.composition = composition;
  return report;
}

/** Builds the stored report for a rendered system prompt and its inputs. */
export function buildSystemPromptReport(params: {
  source: SessionSystemPromptReport["source"];
  generatedAt: number;
  sessionId?: string;
  sessionKey?: string;
  provider?: string;
  model?: string;
  workspaceDir?: string;
  bootstrapMaxChars: number;
  bootstrapTotalMaxChars?: number;
  bootstrapTruncation?: SessionSystemPromptReport["bootstrapTruncation"];
  sandbox?: SessionSystemPromptReport["sandbox"];
  systemPrompt: string;
  injectedWorkspaceFiles: BootstrapInjectionStat[];
  skillsPrompt: string;
  tools: PromptReportTool[];
  catalogEntries?: readonly ToolSearchCatalogEntry[];
  currentTurn?: SessionSystemPromptReport["currentTurn"];
  /** Previous or explicitly-created run-scoped lineage. */
  composition?: SessionSystemPromptComposition;
  /** Declared source facts emitted by the real renderer and extension seams. */
  sourceEntries?: readonly SystemPromptCompositionEntryInput[];
  /** Explicit logical-prompt boundary for the hash calculated by this builder. */
  initialBoundary?: SystemPromptReportInitialBoundary;
}): SessionSystemPromptReport {
  const systemPromptChars = params.systemPrompt.length;
  const projectContextChars = measureRenderedProjectContextChars(params.systemPrompt);
  const toolsEntries = buildToolsEntries(params.tools, params.catalogEntries);
  const toolsSchemaChars = toolsEntries.reduce((sum, t) => sum + (t.schemaChars ?? 0), 0);
  const skillsPrompt = resolveRenderedSkillsPrompt(params.systemPrompt, params.skillsPrompt);
  const skillsEntries = parseSkillBlocks(skillsPrompt);
  const systemPromptHash = sha256Hex(params.systemPrompt);

  const compositionProvided = params.composition !== undefined;
  let composition = compositionProvided
    ? normalizeSessionSystemPromptComposition(params.composition)
    : undefined;
  if (!compositionProvided && params.initialBoundary) {
    composition = createSystemPromptComposition();
  }
  if (composition) {
    composition = appendBootstrapCompositionEntries(
      composition,
      params.injectedWorkspaceFiles,
      params.generatedAt,
    );
  }
  if (composition && params.sourceEntries) {
    const existingSourceIds = new Set(composition.entries.map((entry) => entry.sourceId));
    for (const entry of params.sourceEntries) {
      if (existingSourceIds.has(entry.sourceId)) {
        continue;
      }
      composition = appendSystemPromptCompositionEntry(composition, entry);
      existingSourceIds.add(entry.sourceId);
    }
  }
  if (composition && params.initialBoundary) {
    composition = appendSystemPromptCompositionStage(composition, {
      stage: params.initialBoundary.stage,
      cacheRegion: params.initialBoundary.cacheRegion,
      chars: systemPromptChars,
      hash: systemPromptHash,
      scope: "system-prompt",
      generatedAt: params.generatedAt,
      ...(params.initialBoundary.submission === undefined
        ? {}
        : { submission: params.initialBoundary.submission }),
    });
  }

  return {
    source: params.source,
    generatedAt: params.generatedAt,
    sessionId: params.sessionId,
    sessionKey: params.sessionKey,
    provider: params.provider,
    model: params.model,
    workspaceDir: params.workspaceDir,
    bootstrapMaxChars: params.bootstrapMaxChars,
    bootstrapTotalMaxChars: params.bootstrapTotalMaxChars,
    ...(params.bootstrapTruncation ? { bootstrapTruncation: params.bootstrapTruncation } : {}),
    sandbox: params.sandbox,
    systemPrompt: {
      chars: systemPromptChars,
      hash: systemPromptHash,
      projectContextChars,
      nonProjectContextChars: Math.max(0, systemPromptChars - projectContextChars),
    },
    ...(composition ? { composition } : {}),
    ...(params.currentTurn ? { currentTurn: params.currentTurn } : {}),
    injectedWorkspaceFiles: params.injectedWorkspaceFiles,
    skills: {
      promptChars: skillsPrompt.length,
      hash: sha256Hex(skillsPrompt),
      entries: skillsEntries,
    },
    tools: {
      listChars: 0,
      schemaChars: toolsSchemaChars,
      entries: toolsEntries,
      ...(params.catalogEntries
        ? { deferred: buildDeferredToolsReport(params.catalogEntries) }
        : {}),
    },
  };
}
