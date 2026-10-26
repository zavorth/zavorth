import fs from "fs";
import os from "os";
import path from "path";
import { BaseTool } from "./BaseTool.js";
import type { ToolDefinition } from "../../../domain/providers/domain/ports/ILanguageModelProvider.ts";
import { resetToolAvailabilityCache } from "../../../application/services/ToolAvailabilityService.js";

export class ZavorthToolAvailabilityTool extends BaseTool {
  public readonly name = "zavorth_tool_availability";
  public readonly description =
    "Manage tool availability rules. Configure which tools are enabled, which env vars they require, and sender restrictions. Rules are data-driven and surface-agnostic.";

  public readonly parameters: ToolDefinition["parameters"] = {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["list", "get", "set", "remove", "clear"],
        description: "Action to perform.",
      },
      toolId: {
        type: "string",
        description: "Tool identifier (e.g., 'zavorth_mcp_marketplace'). Required for get/set/remove.",
      },
      rule: {
        type: "string",
        description: "JSON string with availability rule (enabled, requiresEnv, requiresAnyEnv, allowSenders, denySenders, requiresConfigPath, availability {always|env|config|auth|pluginEnabled|context|allOf|anyOf|not}, ttlMs, dynamicSchema {descriptionSuffix, descriptionPrefix, replaceInDescription, setProperties, removeProperties}). Required for set.",
      },
    },
    required: ["action"],
  };

  private getRegistryPath(): string {
    const override = String(process.env.ZAVORTH_TOOL_AVAILABILITY_PATH || "").trim();
    if (override && path.isAbsolute(override)) return override;
    const zavorthHome = String(process.env.ZAVORTH_HOME || "").trim();
    if (zavorthHome && path.isAbsolute(zavorthHome)) {
      return path.join(zavorthHome, "config", "tool-availability.json");
    }
    return path.join(os.homedir(), ".config", "zavorth", "tool-availability.json");
  }

  private readRegistry(): Record<string, unknown> {
    const registryPath = this.getRegistryPath();
    try {
      if (!fs.existsSync(registryPath)) return {};
      const raw = fs.readFileSync(registryPath, "utf-8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  private writeRegistry(data: Record<string, unknown>): void {
    const registryPath = this.getRegistryPath();
    fs.mkdirSync(path.dirname(registryPath), { recursive: true });
    fs.writeFileSync(registryPath, JSON.stringify(data, null, 2), "utf-8");
    resetToolAvailabilityCache();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || "").trim();

    if (action === "list") {
      const registry = this.readRegistry();
      const items = Object.entries(registry).map(([id, rule]) => ({ id, rule }));
      return JSON.stringify({ status: "success", count: items.length, availability: items }, null, 2);
    }

    if (action === "get") {
      const toolId = String(args.toolId || "").trim();
      if (!toolId) return JSON.stringify({ status: "error", message: "toolId is required for get." });
      const registry = this.readRegistry();
      const entry = registry[toolId] || registry[toolId.toLowerCase()];
      if (!entry) return JSON.stringify({ status: "error", message: `No availability rule for "${toolId}". Tool is available by default.` });
      return JSON.stringify({ status: "success", toolId, rule: entry }, null, 2);
    }

    if (action === "set") {
      const toolId = String(args.toolId || "").trim();
      if (!toolId) return JSON.stringify({ status: "error", message: "toolId is required." });
      const rawRule = String(args.rule || "").trim();
      if (!rawRule) return JSON.stringify({ status: "error", message: "rule JSON is required." });
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawRule) as Record<string, unknown>;
      } catch {
        return JSON.stringify({ status: "error", message: "rule must be valid JSON." });
      }
      const registry = this.readRegistry();
      registry[toolId] = parsed;
      this.writeRegistry(registry);
      return JSON.stringify({ status: "success", action: "set", toolId, rule: parsed }, null, 2);
    }

    if (action === "remove") {
      const toolId = String(args.toolId || "").trim();
      if (!toolId) return JSON.stringify({ status: "error", message: "toolId is required for remove." });
      const registry = this.readRegistry();
      if (!registry[toolId] && !registry[toolId.toLowerCase()]) {
        return JSON.stringify({ status: "error", message: `No rule for "${toolId}" to remove.` });
      }
      delete registry[toolId];
      delete registry[toolId.toLowerCase()];
      this.writeRegistry(registry);
      return JSON.stringify({ status: "success", action: "remove", toolId }, null, 2);
    }

    if (action === "clear") {
      this.writeRegistry({});
      return JSON.stringify({ status: "success", action: "clear", message: "All availability rules cleared." }, null, 2);
    }

    return JSON.stringify({ status: "error", message: `Unknown action: ${action}` });
  }
}
