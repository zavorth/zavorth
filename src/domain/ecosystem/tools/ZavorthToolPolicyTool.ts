import fs from "fs";
import os from "os";
import path from "path";
import { BaseTool } from "./BaseTool.js";
import type { ToolDefinition } from "../../../domain/providers/domain/ports/ILanguageModelProvider.js";
import { resetToolPolicyCache } from "../../../domain/governance/infrastructure/policy/ToolPolicyPipeline.js";

export class ZavorthToolPolicyTool extends BaseTool {
  public readonly name = "zavorth_tool_policy";
  public readonly description =
    "Manage the hierarchical tool policy pipeline. Configure allow/deny rules by provider, sender, and sandbox. Data-driven and surface-agnostic.";

  public readonly parameters: ToolDefinition["parameters"] = {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["get", "set", "add_rule", "remove_rule", "clear"],
        description: "Action to perform.",
      },
      policy: {
        type: "string",
        description: "JSON string with full ToolPolicyConfig. Required for set.",
      },
      rule: {
        type: "string",
        description: "JSON string with partial rule to merge (e.g., {\"byProvider\":{\"openai\":{\"deny\":[\"bash\"]}}}). For add_rule.",
      },
      toolId: {
        type: "string",
        description: "Tool identifier for remove_rule (e.g., 'bash').",
      },
    },
    required: ["action"],
  };

  private getPolicyPath(): string {
    const override = String(process.env.ZAVORTH_TOOL_POLICY_PATH || "").trim();
    if (override && path.isAbsolute(override)) return override;
    return path.join(os.homedir(), ".config", "zavorth", "tool-policy.json");
  }

  private readPolicy(): Record<string, unknown> {
    const policyPath = this.getPolicyPath();
    try {
      if (!fs.existsSync(policyPath)) return {};
      const raw = fs.readFileSync(policyPath, "utf-8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  private writePolicy(data: Record<string, unknown>): void {
    const policyPath = this.getPolicyPath();
    fs.mkdirSync(path.dirname(policyPath), { recursive: true });
    fs.writeFileSync(policyPath, JSON.stringify(data, null, 2), "utf-8");
    resetToolPolicyCache();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || "").trim();

    if (action === "get") {
      const policy = this.readPolicy();
      return JSON.stringify({ status: "success", policy }, null, 2);
    }

    if (action === "set") {
      const raw = String(args.policy || "").trim();
      if (!raw) return JSON.stringify({ status: "error", message: "policy JSON is required." });
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return JSON.stringify({ status: "error", message: "policy must be valid JSON." });
      }
      this.writePolicy(parsed);
      return JSON.stringify({ status: "success", action: "set", policy: parsed }, null, 2);
    }

    if (action === "add_rule") {
      const raw = String(args.rule || "").trim();
      if (!raw) return JSON.stringify({ status: "error", message: "rule JSON is required." });
      let rule: Record<string, unknown>;
      try {
        rule = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return JSON.stringify({ status: "error", message: "rule must be valid JSON." });
      }
      const policy = this.readPolicy();
      const merged = { ...policy, ...rule };
      for (const key of ["byProvider", "bySender", "group", "sandbox"]) {
        if (rule[key] && typeof rule[key] === "object" && policy[key] && typeof policy[key] === "object") {
          merged[key] = { ...(policy[key] as Record<string, unknown>), ...(rule[key] as Record<string, unknown>) };
        }
      }
      this.writePolicy(merged);
      return JSON.stringify({ status: "success", action: "add_rule", policy: merged }, null, 2);
    }

    if (action === "remove_rule") {
      const toolId = String(args.toolId || "").trim();
      if (!toolId) return JSON.stringify({ status: "error", message: "toolId is required." });
      const policy = this.readPolicy();
      let changed = false;
      for (const key of ["allow", "deny"] as const) {
        const arr = policy[key] as string[] | undefined;
        if (Array.isArray(arr)) {
          const filtered = arr.filter((id) => String(id).toLowerCase() !== toolId.toLowerCase());
          if (filtered.length !== arr.length) {
            policy[key] = filtered;
            changed = true;
          }
        }
      }
      if (changed) this.writePolicy(policy);
      return JSON.stringify({ status: "success", action: "remove_rule", toolId, policy }, null, 2);
    }

    if (action === "clear") {
      this.writePolicy({});
      return JSON.stringify({ status: "success", action: "clear", message: "Policy cleared." }, null, 2);
    }

    return JSON.stringify({ status: "error", message: `Unknown action: ${action}` });
  }
}
