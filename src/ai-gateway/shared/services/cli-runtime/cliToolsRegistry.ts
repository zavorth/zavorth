import fs from "fs";
import os from "os";
import path from "path";
import { logger } from "../../utils/logger";

export type CliGuideMergeStrategy = "continue" | "opencode" | "generic";

export interface CliToolDefinition {
  defaultCommand?: string | null;
  defaultCommands?: string[];
  envBinKey?: string;
  envBinKeys?: string[];
  requiresBinary?: boolean;
  healthcheckTimeoutMs?: number;
  paths: Record<string, string>;
  configFormat?: "json" | "toml";
  guideMergeStrategy?: CliGuideMergeStrategy;
}

export type CliToolsRegistry = Record<string, CliToolDefinition>;

export type ToolProvenanceSource =
  | "operator-confirmed-dynamic-discovery"
  | "operator-manual"
  | "bundle-import";

export type ToolProvenance = {
  source: ToolProvenanceSource;
  confirmedBy: string;
  confirmedAt: string;
  proposalId?: string | null;
};

export type CliToolsRegistryDocumentV2 = {
  schemaVersion: 2;
  tools: CliToolsRegistry;
  /** Learned alternative names: alias -> canonical tool id. Tool ids always win over aliases. */
  aliases: Record<string, string>;
  meta: Record<string, { provenance?: ToolProvenance }>;
};

const BUILTIN_CLI_TOOLS: CliToolsRegistry = {
  claude: {
    defaultCommand: "claude",
    envBinKey: "CLI_CLAUDE_BIN",
    requiresBinary: true,
    healthcheckTimeoutMs: 4000,
    paths: { settings: ".claude/settings.json" },
  },
  codex: {
    defaultCommand: "codex",
    envBinKey: "CLI_CODEX_BIN",
    requiresBinary: true,
    healthcheckTimeoutMs: 4000,
    paths: { config: ".codex/config.toml", auth: ".codex/auth.json" },
    configFormat: "toml",
  },
  droid: {
    defaultCommand: "droid",
    envBinKey: "CLI_DROID_BIN",
    requiresBinary: true,
    healthcheckTimeoutMs: 8000,
    paths: { settings: ".factory/settings.json" },
  },
  "external-executor": {
    defaultCommands: ["external-executor"],
    envBinKey: "CLI_EXTERNAL_EXECUTOR_BIN",
    envBinKeys: ["CLI_EXTERNAL_EXECUTOR_BIN"],
    requiresBinary: true,
    healthcheckTimeoutMs: 15000,
    paths: { settings: ".zavorth/external-executor.json" },
  },
  cursor: {
    defaultCommands: ["agent", "cursor"],
    envBinKey: "CLI_CURSOR_BIN",
    requiresBinary: true,
    healthcheckTimeoutMs: 15000,
    paths: {
      config: ".cursor/cli-config.json",
      auth: ".config/cursor/auth.json",
      state: ".cursor/agent-cli-state.json",
    },
  },
  windsurf: {
    defaultCommand: null,
    envBinKey: "CLI_WINDSURF_BIN",
    requiresBinary: false,
    healthcheckTimeoutMs: 4000,
    paths: {},
  },
  cline: {
    defaultCommand: "cline",
    envBinKey: "CLI_CLINE_BIN",
    requiresBinary: true,
    healthcheckTimeoutMs: 12000,
    paths: {
      globalState: ".cline/data/globalState.json",
      secrets: ".cline/data/secrets.json",
    },
  },
  kilo: {
    defaultCommand: "kilocode",
    envBinKey: "CLI_KILO_BIN",
    requiresBinary: true,
    healthcheckTimeoutMs: 15000,
    paths: { auth: ".local/share/kilo/auth.json" },
  },
  continue: {
    defaultCommand: null,
    envBinKey: "CLI_CONTINUE_BIN",
    requiresBinary: false,
    healthcheckTimeoutMs: 15000,
    paths: { settings: ".continue/config.json" },
    configFormat: "json",
    guideMergeStrategy: "continue",
  },
  opencode: {
    defaultCommand: "opencode",
    envBinKey: "CLI_OPENCODE_BIN",
    requiresBinary: true,
    healthcheckTimeoutMs: 15000,
    paths: { config: ".config/opencode/opencode.json" },
    configFormat: "json",
    guideMergeStrategy: "opencode",
  },
  qoder: {
    defaultCommand: "qodercli",
    envBinKey: "CLI_QODER_BIN",
    requiresBinary: true,
    healthcheckTimeoutMs: 12000,
    paths: { config: ".qoder/settings.json", auth: ".qoder/auth.json" },
  },
};

let cachedRegistry: CliToolsRegistry | null = null;
let cachedMtimeMs: number | null = null;
let cachedAliases: Record<string, string> | null = null;
let cachedMeta: Record<string, { provenance?: ToolProvenance }> | null = null;

const TOOL_ID_PATTERN = /^[a-z0-9][a-z0-9-_]{1,47}$/;

function isToolId(value: string): boolean {
  return TOOL_ID_PATTERN.test(String(value || "").trim().toLowerCase());
}

function normalizeId(value: string): string {
  return String(value || "").trim().toLowerCase();
}

function getExternalRegistryPath(): string {
  const override = String(process.env.ZAVORTH_CLI_TOOLS_PATH || "").trim();
  if (override && path.isAbsolute(override)) return override;
  return path.join(os.homedir(), ".config", "zavorth", "cli-tools.json");
}

function loadExternalDocument(): { tools: CliToolsRegistry; aliases: Record<string, string>; meta: Record<string, { provenance?: ToolProvenance }> } {
  const fallback = { tools: {}, aliases: {}, meta: {} } as {
    tools: CliToolsRegistry;
    aliases: Record<string, string>;
    meta: Record<string, { provenance?: ToolProvenance }>;
  };
  const externalPath = getExternalRegistryPath();
  try {
    const stat = fs.statSync(externalPath);
    if (cachedRegistry && cachedMtimeMs === stat.mtimeMs && cachedAliases && cachedMeta) {
      return { tools: cachedRegistry, aliases: cachedAliases, meta: cachedMeta };
    }
    const raw = fs.readFileSync(externalPath, "utf-8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fallback;
    if ((parsed as { schemaVersion?: unknown }).schemaVersion === 2) {
      const document = parsed as Partial<CliToolsRegistryDocumentV2>;
      const tools = sanitizeToolsMap(document.tools);
      const aliases = sanitizeAliasesMap(document.aliases, tools);
      const meta = sanitizeMetaMap(document.meta);
      cachedRegistry = tools;
      cachedAliases = aliases;
      cachedMeta = meta;
      cachedMtimeMs = stat.mtimeMs;
      return { tools, aliases, meta };
    }
    // v1 legacy: plain tool-id -> definition map, migrated in memory.
    const tools = sanitizeToolsMap(parsed);
    cachedRegistry = tools;
    cachedAliases = {};
    cachedMeta = {};
    cachedMtimeMs = stat.mtimeMs;
    return { tools, aliases: {}, meta: {} };
  } catch {
    return fallback;
  }
}

function sanitizeToolsMap(input: unknown): CliToolsRegistry {
  const tools: CliToolsRegistry = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return tools;
  for (const [toolId, entry] of Object.entries(input as Record<string, unknown>)) {
    if (!isToolId(toolId) || !entry || typeof entry !== "object") continue;
    const candidate = entry as Partial<CliToolDefinition>;
    if (!candidate.paths || typeof candidate.paths !== "object") continue;
    tools[normalizeId(toolId)] = candidate as CliToolDefinition;
  }
  return tools;
}

function sanitizeAliasesMap(input: unknown, tools: CliToolsRegistry): Record<string, string> {
  const aliases: Record<string, string> = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return aliases;
  for (const [alias, target] of Object.entries(input as Record<string, unknown>)) {
    const cleanAlias = normalizeId(alias);
    const cleanTarget = normalizeId(String(target || ""));
    // A real tool id always wins: aliases may never shadow one.
    if (!isToolId(cleanAlias) || !isToolId(cleanTarget)) continue;
    if (cleanAlias === cleanTarget) continue;
    if (tools[cleanAlias] || BUILTIN_CLI_TOOLS[cleanAlias]) continue;
    aliases[cleanAlias] = cleanTarget;
  }
  return aliases;
}

function sanitizeMetaMap(input: unknown): Record<string, { provenance?: ToolProvenance }> {
  const meta: Record<string, { provenance?: ToolProvenance }> = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return meta;
  for (const [toolId, entry] of Object.entries(input as Record<string, unknown>)) {
    if (!isToolId(toolId) || !entry || typeof entry !== "object") continue;
    const provenance = (entry as { provenance?: unknown }).provenance;
    if (provenance && typeof provenance === "object") {
      const record = provenance as Record<string, unknown>;
      if (typeof record.source === "string" && typeof record.confirmedBy === "string" && typeof record.confirmedAt === "string") {
        meta[normalizeId(toolId)] = {
          provenance: {
            source: record.source as ToolProvenanceSource,
            confirmedBy: record.confirmedBy,
            confirmedAt: record.confirmedAt,
            proposalId: typeof record.proposalId === "string" ? record.proposalId : null,
          },
        };
      }
    }
  }
  return meta;
}

function loadExternalRegistry(): CliToolsRegistry | null {
  const externalPath = getExternalRegistryPath();
  try {
    fs.statSync(externalPath);
  } catch {
    return null;
  }
  return loadExternalDocument().tools;
}

function writeExternalDocument(document: CliToolsRegistryDocumentV2): boolean {
  const externalPath = getExternalRegistryPath();
  try {
    fs.mkdirSync(path.dirname(externalPath), { recursive: true });
    const tmp = `${externalPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(document, null, 2)}\n`, "utf-8");
    fs.renameSync(tmp, externalPath);
    resetCliToolsRegistryCache();
    return true;
  } catch (error: unknown) {
    logger?.warn?.("[Zavorth Cli Tools Registry] external write failed", error);
    return false;
  }
}

function currentDocument(): CliToolsRegistryDocumentV2 {
  const loaded = loadExternalDocument();
  return { schemaVersion: 2, tools: { ...loaded.tools }, aliases: { ...loaded.aliases }, meta: { ...loaded.meta } };
}

export function getCliToolsRegistry(): CliToolsRegistry {
  const external = loadExternalRegistry();
  if (!external) {
    cachedRegistry = BUILTIN_CLI_TOOLS;
    cachedMtimeMs = null;
    return BUILTIN_CLI_TOOLS;
  }
  const merged: CliToolsRegistry = { ...BUILTIN_CLI_TOOLS };
  for (const [toolId, entry] of Object.entries(external)) {
    merged[toolId] = { ...merged[toolId], ...entry } as CliToolDefinition;
  }
  cachedRegistry = merged;
  return merged;
}

export function getCliToolDefinition(toolId: string): CliToolDefinition | null {
  return getCliToolsRegistry()[toolId] || null;
}

/** Directory that owns the external registry plus its sidecars (cache, integrity pins). */
export function getCliToolsConfigDir(): string {
  return path.dirname(getExternalRegistryPath());
}

function sanitizeExternalEntry(entry: Partial<CliToolDefinition> | null | undefined): CliToolDefinition | null {
  if (!entry || typeof entry !== "object") return null;
  if (!entry.paths || typeof entry.paths !== "object") return null;
  return entry as CliToolDefinition;
}

export function saveExternalCliToolDefinition(
  toolId: string,
  definition: Partial<CliToolDefinition>,
  options: { provenance?: ToolProvenance } = {},
): boolean {
  const normalizedId = normalizeId(toolId);
  if (!isToolId(normalizedId)) return false;
  const candidate = sanitizeExternalEntry(definition);
  if (!candidate) return false;

  const document = currentDocument();
  document.tools[normalizedId] = {
    ...(document.tools[normalizedId] || {}),
    ...candidate,
  };
  if (options.provenance) {
    document.meta[normalizedId] = { provenance: options.provenance };
  }
  return writeExternalDocument(document);
}

export function resetCliToolsRegistryCache(): void {
  cachedRegistry = null;
  cachedMtimeMs = null;
  cachedAliases = null;
  cachedMeta = null;
}

/** True when the id lives in the external document (as a tool or alias target source). */
export function isExternalTool(toolId: string): boolean {
  const normalized = normalizeId(toolId);
  if (!isToolId(normalized)) return false;
  return Boolean(loadExternalDocument().tools[normalized]);
}

export function removeExternalCliToolDefinition(toolId: string): boolean {
  const normalized = normalizeId(toolId);
  if (!isToolId(normalized) || BUILTIN_CLI_TOOLS[normalized]) return false;
  const document = currentDocument();
  if (!document.tools[normalized]) return false;
  delete document.tools[normalized];
  delete document.meta[normalized];
  for (const [alias, target] of Object.entries(document.aliases)) {
    if (target === normalized) delete document.aliases[alias];
  }
  return writeExternalDocument(document);
}

/**
 * Canonical resolution: a registered tool id always wins; otherwise a
 * learned alias maps to its canonical tool. Unknown names pass through
 * unchanged so callers can still search them.
 */
export function resolveCanonicalToolId(rawName: string): string {
  const normalized = normalizeId(rawName);
  if (!normalized) return "";
  if (BUILTIN_CLI_TOOLS[normalized] || loadExternalDocument().tools[normalized]) {
    return normalized;
  }
  const alias = loadExternalDocument().aliases[normalized];
  return alias || normalized;
}

export function recordLearnedAlias(alias: string, toolId: string): boolean {
  const cleanAlias = normalizeId(alias);
  const cleanTarget = normalizeId(toolId);
  if (!isToolId(cleanAlias) || !isToolId(cleanTarget) || cleanAlias === cleanTarget) return false;
  if (BUILTIN_CLI_TOOLS[cleanAlias]) return false;
  const document = currentDocument();
  if (document.tools[cleanAlias]) return false;
  if (document.aliases[cleanAlias] === cleanTarget) return true;
  document.aliases[cleanAlias] = cleanTarget;
  return writeExternalDocument(document);
}

export function listLearnedAliases(): Record<string, string> {
  return { ...loadExternalDocument().aliases };
}

export function getToolProvenance(toolId: string): ToolProvenance | null {
  const meta = loadExternalDocument().meta[normalizeId(toolId)];
  return meta?.provenance || null;
}

export type DiscoveryBundle = {
  schemaVersion: 2;
  exportedAt: string;
  tools: CliToolsRegistry;
  aliases: Record<string, string>;
  meta: Record<string, { provenance?: ToolProvenance }>;
};

/**
 * Portable export: registry tools plus learned aliases and provenance.
 * Integrity pins are intentionally excluded — they bind absolute binary
 * bytes to this machine and must be re-established per host.
 */
export function exportDiscoveryBundle(): DiscoveryBundle {
  const loaded = loadExternalDocument();
  return {
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    tools: { ...loaded.tools },
    aliases: { ...loaded.aliases },
    meta: JSON.parse(JSON.stringify(loaded.meta)) as DiscoveryBundle["meta"],
  };
}

export function importDiscoveryBundle(
  document: unknown,
  options: { mode?: "merge" | "replace" } = {},
): { imported: number; skipped: number; errors: string[] } {
  const result = { imported: 0, skipped: 0, errors: [] as string[] };
  if (!document || typeof document !== "object" || Array.isArray(document)) {
    result.errors.push("bundle must be an object");
    return result;
  }
  const incoming = document as Partial<CliToolsRegistryDocumentV2>;
  if (incoming.schemaVersion !== 2) {
    result.errors.push("unsupported bundle schemaVersion (expected 2)");
    return result;
  }
  const tools = sanitizeToolsMap(incoming.tools);
  const aliases = sanitizeAliasesMap(incoming.aliases, tools);
  const meta = sanitizeMetaMap(incoming.meta);
  const mode = options.mode === "replace" ? "replace" : "merge";

  const next: CliToolsRegistryDocumentV2 = mode === "replace"
    ? { schemaVersion: 2, tools: {}, aliases: {}, meta: {} }
    : currentDocument();
  for (const [toolId, definition] of Object.entries(tools)) {
    next.tools[toolId] = definition;
    result.imported += 1;
  }
  for (const [alias, target] of Object.entries(aliases)) {
    if (next.tools[alias] || BUILTIN_CLI_TOOLS[alias]) {
      result.skipped += 1;
      continue;
    }
    next.aliases[alias] = target;
    result.imported += 1;
  }
  for (const [toolId, entry] of Object.entries(meta)) {
    if (entry.provenance) next.meta[toolId] = { provenance: entry.provenance };
  }
  if (!writeExternalDocument(next)) {
    result.errors.push("registry write failed");
    return result;
  }
  return result;
}
