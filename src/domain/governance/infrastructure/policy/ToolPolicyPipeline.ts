import fs from "fs";
import os from "os";
import path from "path";

export interface ToolPolicyRule {
  allow?: string[];
  deny?: string[];
  profile?: string;
}

export interface ToolPolicyConfig {
  profile?: string;
  allow?: string[];
  deny?: string[];
  byProvider?: Record<string, ToolPolicyRule>;
  bySender?: Record<string, string[]>;
  byAgent?: Record<string, ToolPolicyRule>;
  group?: { allow?: string[]; deny?: string[] };
  sandbox?: { allow?: string[]; deny?: string[] };
  ownerOnlyTools?: string[];
  runtime?: { allow?: string[]; deny?: string[] };
  inherited?: string[];
  profiles?: Record<string, { allow: string[] }>;
}

let cachedPolicy: ToolPolicyConfig | null = null;
let cachedMtimeMs: number | null = null;

function getPolicyPath(): string {
  const override = String(process.env.ZAVORTH_TOOL_POLICY_PATH || "").trim();
  if (override && path.isAbsolute(override)) return override;
  return path.join(os.homedir(), ".config", "zavorth", "tool-policy.json");
}

function loadPolicy(): ToolPolicyConfig {
  const policyPath = getPolicyPath();
  try {
    const stat = fs.statSync(policyPath);
    if (cachedPolicy && cachedMtimeMs === stat.mtimeMs) return cachedPolicy;
    const raw = fs.readFileSync(policyPath, "utf-8");
    const parsed = JSON.parse(raw) as ToolPolicyConfig;
    cachedPolicy = parsed;
    cachedMtimeMs = stat.mtimeMs;
    return parsed;
  } catch {
    cachedPolicy = {};
    cachedMtimeMs = null;
    return {};
  }
}

function matchesPattern(toolId: string, pattern: string): boolean {
  const normalizedTool = toolId.toLowerCase();
  const normalizedPattern = pattern.toLowerCase();
  if (normalizedPattern === "*") return true;
  if (normalizedPattern.startsWith("group:")) return false;
  if (normalizedPattern.endsWith("*")) {
    return normalizedTool.startsWith(normalizedPattern.slice(0, -1));
  }
  return normalizedTool === normalizedPattern;
}

function resolveProfileAllowList(config: ToolPolicyConfig, profileName: string | undefined): string[] | null {
  if (!profileName) return null;
  if (profileName === "full" || profileName === "*") return null;
  const defined = config.profiles?.[profileName];
  if (defined && Array.isArray(defined.allow)) return defined.allow;
  const defaults: Record<string, string[]> = {
    minimal: ["web_search", "get_datetime", "read_file", "list_directory"],
    coding: ["web_search", "get_datetime", "read_file", "list_directory", "create_file", "edit_file", "workspace.*", "zavorth_delegate"],
    messaging: ["web_search", "get_datetime", "read_file", "session_search"],
  };
  return defaults[profileName] || null;
}

export interface ToolPolicyContext {
  provider?: string | null;
  senderId?: string | null;
  agentId?: string | null;
  isSandbox?: boolean;
  isOwner?: boolean;
  isInheritedFrom?: string[] | null;
  runtimeAllow?: string[] | null;
  runtimeDeny?: string[] | null;
}

export interface ToolPolicyResult {
  allowed: string[];
  denied: { toolId: string; layer: string; reason: string }[];
}

export function filterToolsByPolicy(
  tools: string[],
  context?: ToolPolicyContext,
): ToolPolicyResult {
  const config = loadPolicy();
  const denied: { toolId: string; layer: string; reason: string }[] = [];
  const current = new Set(tools.map((tool) => tool.toLowerCase()));
  const toolMap = new Map(tools.map((tool) => [tool.toLowerCase(), tool]));
  const allLower = Array.from(current);

  const denyTools = (patterns: string[], layer: string) => {
    for (const toolLower of Array.from(current)) {
      for (const pattern of patterns) {
        if (matchesPattern(toolLower, pattern)) {
          current.delete(toolLower);
          denied.push({ toolId: toolMap.get(toolLower) || toolLower, layer, reason: `denied-by-${layer}` });
          break;
        }
      }
    }
  };

  const allowOnlyTools = (patterns: string[], layer: string) => {
    if (patterns.includes("*")) return;
    const allowSet = new Set<string>();
    for (const pattern of patterns) {
      for (const toolLower of allLower) {
        if (matchesPattern(toolLower, pattern)) allowSet.add(toolLower);
      }
    }
    for (const toolLower of Array.from(current)) {
      if (!allowSet.has(toolLower)) {
        current.delete(toolLower);
        denied.push({ toolId: toolMap.get(toolLower) || toolLower, layer, reason: `not-in-${layer}-allow` });
      }
    }
  };

  const layer1Profile = resolveProfileAllowList(config, config.profile);
  if (layer1Profile) allowOnlyTools(layer1Profile, "profile");

  if (config.deny) denyTools(config.deny, "global-deny");
  if (config.allow) allowOnlyTools(config.allow, "global-allow");

  const providerRule = context?.provider
    ? config.byProvider?.[context.provider] || config.byProvider?.[context.provider.toLowerCase()]
    : null;
  if (providerRule?.profile) {
    const providerProfile = resolveProfileAllowList(config, providerRule.profile);
    if (providerProfile) allowOnlyTools(providerProfile, "byProvider-profile");
  }
  if (providerRule?.deny) denyTools(providerRule.deny, "byProvider-deny");
  if (providerRule?.allow) allowOnlyTools(providerRule.allow, "byProvider-allow");

  if (config.bySender && context?.senderId) {
    const senderKey = Object.keys(config.bySender).find(
      (key) => key.toLowerCase() === String(context.senderId).toLowerCase(),
    );
    if (senderKey) {
      const senderAllow = config.bySender[senderKey];
      const senderSet = new Set(senderAllow.map((tool) => tool.toLowerCase()));
      if (!senderSet.has("*")) {
        for (const toolLower of Array.from(current)) {
          if (!senderSet.has(toolLower)) {
            current.delete(toolLower);
            denied.push({ toolId: toolMap.get(toolLower) || toolLower, layer: "bySender", reason: `not-allowed-for-sender:${senderKey}` });
          }
        }
      }
    }
  }

  const agentRule = context?.agentId
    ? config.byAgent?.[context.agentId] || config.byAgent?.[context.agentId.toLowerCase()]
    : null;
  if (agentRule?.deny) denyTools(agentRule.deny, "byAgent-deny");
  if (agentRule?.allow) allowOnlyTools(agentRule.allow, "byAgent-allow");

  if (config.group?.deny) denyTools(config.group.deny, "group-deny");
  if (config.group?.allow) allowOnlyTools(config.group.allow, "group-allow");

  if (config.sandbox?.deny && context?.isSandbox) denyTools(config.sandbox.deny, "sandbox-deny");
  if (config.sandbox?.allow && context?.isSandbox) allowOnlyTools(config.sandbox.allow, "sandbox-allow");

  if (config.ownerOnlyTools && config.ownerOnlyTools.length > 0 && context?.isOwner === false) {
    const ownerSet = new Set(config.ownerOnlyTools.map((tool) => tool.toLowerCase()));
    for (const toolLower of Array.from(current)) {
      if (ownerSet.has(toolLower)) {
        current.delete(toolLower);
        denied.push({ toolId: toolMap.get(toolLower) || toolLower, layer: "owner-only", reason: "owner-only-tool" });
      }
    }
  }

  if (config.runtime?.deny) denyTools(config.runtime.deny, "runtime-deny");
  if (context?.runtimeDeny) denyTools(context.runtimeDeny, "caller-runtime-deny");
  if (context?.runtimeAllow) allowOnlyTools(context.runtimeAllow, "caller-runtime-allow");

  if (context?.isInheritedFrom && context.isInheritedFrom.length > 0) {
    const inheritedSet = new Set(context.isInheritedFrom.map((tool) => tool.toLowerCase()));
    for (const toolLower of Array.from(current)) {
      if (!inheritedSet.has(toolLower) && !inheritedSet.has("*")) {
        current.delete(toolLower);
        denied.push({ toolId: toolMap.get(toolLower) || toolLower, layer: "inherited", reason: "not-in-inherited-snapshot" });
      }
    }
  }

  const allowed = Array.from(current).map((lower) => toolMap.get(lower) || lower);
  return { allowed, denied };
}

export function resetToolPolicyCache(): void {
  cachedPolicy = null;
  cachedMtimeMs = null;
}
