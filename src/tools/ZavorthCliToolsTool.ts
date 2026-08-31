import fs from "fs";
import os from "os";
import path from "path";
import { BaseTool } from "./BaseTool.js";
import type { ToolDefinition } from "../providers/ILlmProvider.js";
import {
  getCliToolsRegistry,
  resetCliToolsRegistryCache,
} from "../ai-gateway/shared/services/cli-runtime/cliToolsRegistry.js";

export class ZavorthCliToolsTool extends BaseTool {
  public readonly name = "zavorth_cli_tools";
  public readonly description =
    "Manage external CLI tool integrations. Register, list, inspect, and remove CLI tools whose config files Zavorth can write via the gateway. The registry is data-driven and surface-agnostic.";

  public readonly parameters: ToolDefinition["parameters"] = {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["list", "get", "add", "update", "remove"],
        description: "Action to perform.",
      },
      toolId: {
        type: "string",
        description: "Tool identifier (e.g., 'my-tool'). Required for get/add/update/remove.",
      },
      definition: {
        type: "string",
        description: "JSON string with CliToolDefinition fields (paths, defaultCommand, envBinKey, guideMergeStrategy, configFormat). Required for add/update unless configPath is provided.",
      },
      configPath: {
        type: "string",
        description: "Shortcut: config file path relative to home (e.g., '.mytool/config.json'). Alternative to definition for simple add.",
      },
      guideMergeStrategy: {
        type: "string",
        enum: ["generic", "continue", "opencode"],
        description: "Merge strategy for guide-settings. Use generic for new tools.",
      },
    },
    required: ["action"],
  };

  private getExternalRegistryPath(): string {
    const override = String(process.env.ZAVORTH_CLI_TOOLS_PATH || "").trim();
    if (override && path.isAbsolute(override)) return override;
    return path.join(os.homedir(), ".config", "zavorth", "cli-tools.json");
  }

  private readExternalRegistry(): Record<string, unknown> {
    const externalPath = this.getExternalRegistryPath();
    try {
      if (!fs.existsSync(externalPath)) return {};
      const raw = fs.readFileSync(externalPath, "utf-8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  private writeExternalRegistry(data: Record<string, unknown>): void {
    const externalPath = this.getExternalRegistryPath();
    fs.mkdirSync(path.dirname(externalPath), { recursive: true });
    fs.writeFileSync(externalPath, JSON.stringify(data, null, 2), "utf-8");
    resetCliToolsRegistryCache();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || "").trim();

    if (action === "list") {
      const registry = getCliToolsRegistry();
      const items = Object.entries(registry).map(([id, def]) => {
        const record = def as unknown as Record<string, unknown>;
        return {
          id,
          paths: record.paths,
          guideMergeStrategy: record.guideMergeStrategy || null,
          requiresBinary: record.requiresBinary,
        };
      });
      return JSON.stringify({ status: "success", count: items.length, tools: items }, null, 2);
    }

    if (action === "get") {
      const toolId = String(args.toolId || "").trim();
      if (!toolId) return JSON.stringify({ status: "error", message: "toolId is required for get." });
      const registry = getCliToolsRegistry();
      const entry = registry[toolId];
      if (!entry) return JSON.stringify({ status: "error", message: `Tool "${toolId}" not found.` });
      return JSON.stringify({ status: "success", toolId, definition: entry }, null, 2);
    }

    if (action === "add" || action === "update") {
      const toolId = String(args.toolId || "").trim();
      if (!toolId) return JSON.stringify({ status: "error", message: "toolId is required." });
      let parsed: Record<string, unknown>;
      const rawDef = args.definition;
      const shortcutPath = typeof args.configPath === "string" ? String(args.configPath).trim() : "";
      const shortcutStrategy = typeof args.guideMergeStrategy === "string" ? String(args.guideMergeStrategy).trim() : "";
      if (shortcutPath) {
        parsed = { paths: { config: shortcutPath }, guideMergeStrategy: shortcutStrategy || "generic" };
        if (rawDef && typeof rawDef === "object") Object.assign(parsed, rawDef as Record<string, unknown>);
        else if (typeof rawDef === "string" && rawDef.trim()) {
          try {
            Object.assign(parsed, JSON.parse(rawDef.trim()));
          } catch {
            return JSON.stringify({ status: "error", message: "definition must be valid JSON when provided alongside configPath." });
          }
        }
      } else if (typeof rawDef === "string") {
        const trimmed = rawDef.trim();
        if (!trimmed) return JSON.stringify({ status: "error", message: "definition JSON is required." });
        try {
          parsed = JSON.parse(trimmed) as Record<string, unknown>;
        } catch {
          return JSON.stringify({ status: "error", message: "definition must be valid JSON." });
        }
      } else if (rawDef && typeof rawDef === "object") {
        parsed = rawDef as Record<string, unknown>;
      } else {
        return JSON.stringify({ status: "error", message: "definition JSON is required (or provide configPath)." });
      }
      if (!parsed.paths || typeof parsed.paths !== "object") {
        return JSON.stringify({ status: "error", message: "definition.paths is required." });
      }
      const external = this.readExternalRegistry();
      if (action === "add" && external[toolId]) {
        return JSON.stringify({ status: "error", message: `Tool "${toolId}" already exists. Use update.` });
      }
      if (action === "update" && !external[toolId] && !getCliToolsRegistry()[toolId]) {
        return JSON.stringify({ status: "error", message: `Tool "${toolId}" not found.` });
      }
      external[toolId] = parsed;
      this.writeExternalRegistry(external);
      return JSON.stringify({ status: "success", action, toolId, definition: parsed }, null, 2);
    }

    if (action === "remove") {
      const toolId = String(args.toolId || "").trim();
      if (!toolId) return JSON.stringify({ status: "error", message: "toolId is required for remove." });
      const external = this.readExternalRegistry();
      if (!external[toolId]) {
        return JSON.stringify({ status: "error", message: `Tool "${toolId}" not found in external registry. Built-in tools cannot be removed, only overridden.` });
      }
      delete external[toolId];
      this.writeExternalRegistry(external);
      return JSON.stringify({ status: "success", action: "remove", toolId }, null, 2);
    }

    return JSON.stringify({ status: "error", message: `Unknown action: ${action}` });
  }
}
