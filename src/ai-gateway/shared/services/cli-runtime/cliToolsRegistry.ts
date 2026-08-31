import fs from "fs";
import os from "os";
import path from "path";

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

function getExternalRegistryPath(): string {
  const override = String(process.env.ZAVORTH_CLI_TOOLS_PATH || "").trim();
  if (override && path.isAbsolute(override)) return override;
  return path.join(os.homedir(), ".config", "zavorth", "cli-tools.json");
}

function loadExternalRegistry(): CliToolsRegistry | null {
  const externalPath = getExternalRegistryPath();
  try {
    const stat = fs.statSync(externalPath);
    if (cachedRegistry && cachedMtimeMs === stat.mtimeMs) return cachedRegistry;
    const raw = fs.readFileSync(externalPath, "utf-8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const external: CliToolsRegistry = {};
    for (const [toolId, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== "object") continue;
      const candidate = entry as Partial<CliToolDefinition>;
      if (!candidate.paths || typeof candidate.paths !== "object") continue;
      external[toolId] = candidate as CliToolDefinition;
    }
    cachedMtimeMs = stat.mtimeMs;
    return external;
  } catch {
    return null;
  }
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

export function resetCliToolsRegistryCache(): void {
  cachedRegistry = null;
  cachedMtimeMs = null;
}
