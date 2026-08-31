import fs from "fs";
import os from "os";
import path from "path";

export interface ToolAvailabilityEntry {
  enabled?: boolean;
  requiresEnv?: string[];
  requiresAnyEnv?: string[];
  requiresConfigPath?: string;
  allowSenders?: string[];
  denySenders?: string[];
}

export type ToolAvailabilityRegistry = Record<string, ToolAvailabilityEntry>;

let cachedRegistry: ToolAvailabilityRegistry | null = null;
let cachedMtimeMs: number | null = null;

function getAvailabilityRegistryPath(): string {
  const override = String(process.env.ZAVORTH_TOOL_AVAILABILITY_PATH || "").trim();
  if (override && path.isAbsolute(override)) return override;
  return path.join(os.homedir(), ".config", "zavorth", "tool-availability.json");
}

function loadRegistry(): ToolAvailabilityRegistry {
  const registryPath = getAvailabilityRegistryPath();
  try {
    const stat = fs.statSync(registryPath);
    if (cachedRegistry && cachedMtimeMs === stat.mtimeMs) return cachedRegistry;
    const raw = fs.readFileSync(registryPath, "utf-8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const registry: ToolAvailabilityRegistry = {};
    for (const [toolId, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== "object") continue;
      registry[toolId] = entry as ToolAvailabilityEntry;
    }
    cachedRegistry = registry;
    cachedMtimeMs = stat.mtimeMs;
    return registry;
  } catch {
    cachedRegistry = {};
    cachedMtimeMs = null;
    return {};
  }
}

function isEnvSet(name: string): boolean {
  const value = String(process.env[name] || "").trim();
  return value.length > 0;
}

function getConfigValueByPath(obj: Record<string, unknown>, dotPath: string): unknown {
  const parts = dotPath.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export function isToolAvailable(
  toolId: string,
  context?: { senderId?: string | null; config?: Record<string, unknown> | null },
): { available: boolean; reason?: string } {
  const registry = loadRegistry();
  const entry = registry[toolId] || registry[toolId.toLowerCase()];
  if (!entry) return { available: true };

  if (entry.enabled === false) {
    return { available: false, reason: "disabled-by-availability-config" };
  }

  if (entry.requiresEnv && entry.requiresEnv.length > 0) {
    for (const envName of entry.requiresEnv) {
      if (!isEnvSet(envName)) {
        return { available: false, reason: `missing-env:${envName}` };
      }
    }
  }

  if (entry.requiresAnyEnv && entry.requiresAnyEnv.length > 0) {
    const anySet = entry.requiresAnyEnv.some((name) => isEnvSet(name));
    if (!anySet) {
      return { available: false, reason: `missing-any-env:${entry.requiresAnyEnv.join(",")}` };
    }
  }

  if (entry.requiresConfigPath && context?.config) {
    const value = getConfigValueByPath(context.config, entry.requiresConfigPath);
    if (!value) {
      return { available: false, reason: `missing-config:${entry.requiresConfigPath}` };
    }
  }

  if (entry.denySenders && context?.senderId) {
    const normalizedSender = String(context.senderId).toLowerCase();
    if (entry.denySenders.some((id) => String(id).toLowerCase() === normalizedSender)) {
      return { available: false, reason: "denied-for-sender" };
    }
  }

  if (entry.allowSenders && entry.allowSenders.length > 0 && context?.senderId) {
    const normalizedSender = String(context.senderId).toLowerCase();
    const allowed = entry.allowSenders.some((id) => String(id).toLowerCase() === normalizedSender);
    if (!allowed) {
      return { available: false, reason: "not-allowed-for-sender" };
    }
  }

  return { available: true };
}

export function resetToolAvailabilityCache(): void {
  cachedRegistry = null;
  cachedMtimeMs = null;
}

export function getAvailabilityRegistryPathForExternal(): string {
  return getAvailabilityRegistryPath();
}
