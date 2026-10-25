import { BaseTool } from "./BaseTool.js";
import type { ToolDefinition } from "../../../domain/providers/domain/ports/ILanguageModelProvider.ts";
import { getUnifiedIntegrationById, getUnifiedIntegrations } from "../../../services/UnifiedIntegrationsRegistry.js";

export class ZavorthIntegrationsTool extends BaseTool {
  public readonly name = "zavorth_integrations";
  public readonly description =
    "Unified integrations registry — lists all external integrations (CLI tools and external agents) from a single agnostic source. Surface-agnostic and data-driven.";

  public readonly parameters: ToolDefinition["parameters"] = {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["list", "get"],
        description: "Action to perform.",
      },
      id: {
        type: "string",
        description: "Integration identifier. Required for get.",
      },
      kind: {
        type: "string",
        enum: ["cli-tool", "external-agent"],
        description: "Filter by kind for list.",
      },
    },
    required: ["action"],
  };

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || "").trim();

    if (action === "list") {
      const kind = typeof args.kind === "string" ? String(args.kind).trim() : "";
      let integrations = getUnifiedIntegrations();
      if (kind) integrations = integrations.filter((entry) => entry.kind === kind);
      return JSON.stringify(
        { status: "success", count: integrations.length, integrations },
        null,
        2,
      );
    }

    if (action === "get") {
      const id = String(args.id || "").trim();
      if (!id) return JSON.stringify({ status: "error", message: "id is required for get." });
      const entry = getUnifiedIntegrationById(id);
      if (!entry) return JSON.stringify({ status: "error", message: `Integration "${id}" not found.` });
      return JSON.stringify({ status: "success", integration: entry }, null, 2);
    }

    return JSON.stringify({ status: "error", message: `Unknown action: ${action}` });
  }
}
