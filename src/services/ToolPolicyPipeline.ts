import fs from "fs";
import os from "os";
import path from "path";

export interface ToolPolicyConfig {
  profile?: string;
  allow?: string[];
  deny?: string[];
  byProvider?: Record<string, { allow?: string[]; deny?: string[] }>;
  bySender?: Record<string, string[]>;
  group?: { allow?: string[]; deny?: string[] };
  sandbox?: { allow?: string[]; deny?: string[] };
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
  if (pattern === "*") return true;
  if (pattern.startsWith("group:")) return false;
  if (pattern.endsWith("*")) return toolId.toLowerCase().startsWith(pattern.slice(0, -1).toLowerCase());
  return toolId.toLowerCase() === pattern.toLowerCase();
}

function expandAllowList(patterns: string[], allTools: string[]): Set<string> {
  const result = new Set<string>();
  for (const pattern of patterns) {
    if (pattern === "*") {
      for (const tool of allTools) result.add(tool.toLowerCase());
    } else if (pattern.startsWith("group:")) {
      continue;
    } else {
      for (const tool of allTools) {
        if (matchesPattern(tool, pattern)) result.add(tool.toLowerCase());
      }
    }
  }
  return result;
}

export interface PolicyContext {
  provider?: string | null;
  senderId?: string | null;
  isSandbox?: boolean;
  isOwner?: boolean;
}

export function filterToolsByPolicy(
  tools: string[],
  context?: PolicyContext,
): { allowed: string[]; denied: { toolId: string; reason: string }[] } {
  const policy = loadPolicy();
  const denied: { toolId: string; reason: string }[] = [];
  let current = new Set(tools.map((t) => t.toLowerCase()));
  const toolMap = new Map(tools.map((t) => [t.toLowerCase(), t]));

  const applyDeny = (patterns: string[] | undefined, reason: string) => {
    if (!patterns || patterns.length === 0) return;
    const denySet = expandAllowList(patterns, tools);
    for (const toolLower of Array.from(current)) {
      if (denySet.has(toolLower) || patterns.includes("*")) {
        if (patterns.some((p) => matchesPattern(toolLower, p))) {
          current.delete(toolLower);
          denied.push({ toolId: toolMap.get(toolLower) || toolLower, reason });
        }
      }
    }
  };

  const applyAllow = (patterns: string[] | undefined, reason: string) => {
    if (!patterns || patterns.length === 0) return;
    const allowSet = expandAllowList(patterns, tools);
    for (const toolLower of Array.from(current)) {
      if (!allowSet.has(toolLower) && !patterns.includes("*")) {
        const shouldKeep = patterns.some((p) => matchesPattern(toolLower, p));
        if (!shouldKeep && allowSet.size > 0) {
          current.delete(toolLower);
          denied.push({ toolId: toolMap.get(toolLower) || toolLower, reason });
        }
      }
    }
    if (patterns.includes("*")) return;
    for (const pattern of patterns) {
      for (const tool of tools) {
        if (matchesPattern(tool, pattern) && !current.has(tool.toLowerCase())) {
          current.add(tool.toLowerCase());
        }
      }
    }
  };

  if (policy.deny) applyDeny(policy.deny, "policy-deny");
  if (policy.allow) {
    const allowSet = expandAllowList(policy.allow, tools);
    if (allowSet.size > 0) {
      for (const toolLower of Array.from(current)) {
        if (!allowSet.has(toolLower)) {
          let keep = false;
          for (const p of policy.allow || []) {
            if (matchesPattern(toolLower, p)) { keep = true; break; }
          }
          if (!keep) {
            current.delete(toolLower);
            denied.push({ toolId: toolMap.get(toolLower) || toolLower, reason: "policy-allow-filter" });
          }
        }
      }
    }
  }

  if (context?.provider && policy.byProvider?.[context.provider]) {
    const entry = policy.byProvider[context.provider];
    if (entry.deny) applyDeny(entry.deny, `byProvider-deny:${context.provider}`);
    if (entry.allow) applyAllow(entry.allow, `byProvider-allow:${context.provider}`);
  }

  if (context?.senderId && policy.bySender) {
    const senderKey = Object.keys(policy.bySender).find((k) => k.toLowerCase() === String(context.senderId).toLowerCase());
    if (senderKey) {
      const allowed = policy.bySender[senderKey];
      const allowedSet = new Set(allowed.map((s) => s.toLowerCase()));
      for (const toolLower of Array.from(current)) {
        if (!allowedSet.has(toolLower) && !allowedSet.has("*")) {
          current.delete(toolLower);
          denied.push({ toolId: toolMap.get(toolLower) || toolLower, reason: `bySender-deny:${senderKey}` });
        }
      }
    }
  }

  if (context?.isSandbox && policy.sandbox?.deny) {
    applyDeny(policy.sandbox.deny, "sandbox-deny");
  }

  const allowed = Array.from(current).map((lower) => toolMap.get(lower) || lower);
  return { allowed, denied };
}

export function resetToolPolicyCache(): void {
  cachedPolicy = null;
  cachedMtimeMs = null;
}
