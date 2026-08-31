import fs from "fs";
import os from "os";
import path from "path";

export type AvailabilityExpression =
  | { always: boolean }
  | { env: string }
  | { config: string }
  | { allOf: AvailabilityExpression[] }
  | { anyOf: AvailabilityExpression[] }
  | { not: AvailabilityExpression };

export interface ToolAvailabilityEntry {
  enabled?: boolean;
  requiresEnv?: string[];
  requiresAnyEnv?: string[];
  requiresConfigPath?: string;
  allowSenders?: string[];
  denySenders?: string[];
  availability?: AvailabilityExpression;
  ttlMs?: number;
  dynamicSchema?: {
    descriptionSuffix?: string;
  };
}

export type ToolAvailabilityRegistry = Record<string, ToolAvailabilityEntry>;

let cachedRegistry: ToolAvailabilityRegistry | null = null;
let cachedMtimeMs: number | null = null;

type CheckCacheEntry = { result: { available: boolean; reason?: string }; expiresAt: number };
const checkCache = new Map<string, CheckCacheEntry>();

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
  return String(process.env[name] || "").trim().length > 0;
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

function evaluateExpression(
  expr: AvailabilityExpression,
  context?: { senderId?: string | null; config?: Record<string, unknown> | null },
): boolean {
  if ("always" in expr) return Boolean(expr.always);
  if ("env" in expr) return isEnvSet(expr.env);
  if ("config" in expr) {
    if (!context?.config) return false;
    return Boolean(getConfigValueByPath(context.config, expr.config));
  }
  if ("allOf" in expr) return expr.allOf.every((sub) => evaluateExpression(sub, context));
  if ("anyOf" in expr) return expr.anyOf.some((sub) => evaluateExpression(sub, context));
  if ("not" in expr) return !evaluateExpression(expr.not, context);
  return true;
}

export function isToolAvailable(
  toolId: string,
  context?: { senderId?: string | null; config?: Record<string, unknown> | null },
): { available: boolean; reason?: string } {
  const registry = loadRegistry();
  const entry = registry[toolId] || registry[toolId.toLowerCase()];
  if (!entry) return { available: true };

  const cacheKey = `${toolId}:${context?.senderId || ""}:${JSON.stringify(entry)}`;
  const ttlMs = entry.ttlMs ?? 30000;
  const cached = checkCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.result;

  let result: { available: boolean; reason?: string } = { available: true };

  if (entry.enabled === false) {
    result = { available: false, reason: "disabled-by-availability-config" };
  } else if (entry.availability) {
    const ok = evaluateExpression(entry.availability, context);
    if (!ok) result = { available: false, reason: "availability-expression-failed" };
  } else {
    if (entry.requiresEnv && entry.requiresEnv.length > 0) {
      for (const envName of entry.requiresEnv) {
        if (!isEnvSet(envName)) {
          result = { available: false, reason: `missing-env:${envName}` };
          break;
        }
      }
    }
    if (result.available && entry.requiresAnyEnv && entry.requiresAnyEnv.length > 0) {
      const anySet = entry.requiresAnyEnv.some((name) => isEnvSet(name));
      if (!anySet) result = { available: false, reason: `missing-any-env:${entry.requiresAnyEnv.join(",")}` };
    }
    if (result.available && entry.requiresConfigPath && context?.config) {
      const value = getConfigValueByPath(context.config, entry.requiresConfigPath);
      if (!value) result = { available: false, reason: `missing-config:${entry.requiresConfigPath}` };
    }
    if (result.available && entry.denySenders && context?.senderId) {
      const normalizedSender = String(context.senderId).toLowerCase();
      if (entry.denySenders.some((id) => String(id).toLowerCase() === normalizedSender)) {
        result = { available: false, reason: "denied-for-sender" };
      }
    }
    if (result.available && entry.allowSenders && entry.allowSenders.length > 0 && context?.senderId) {
      const normalizedSender = String(context.senderId).toLowerCase();
      const allowed = entry.allowSenders.some((id) => String(id).toLowerCase() === normalizedSender);
      if (!allowed) result = { available: false, reason: "not-allowed-for-sender" };
    }
  }

  checkCache.set(cacheKey, { result, expiresAt: Date.now() + ttlMs });
  return result;
}

export function getDynamicSchemaOverride(toolId: string): string | null {
  const registry = loadRegistry();
  const entry = registry[toolId] || registry[toolId.toLowerCase()];
  return entry?.dynamicSchema?.descriptionSuffix || null;
}

export function resetToolAvailabilityCache(): void {
  cachedRegistry = null;
  cachedMtimeMs = null;
  checkCache.clear();
}

export function getAvailabilityRegistryPathForExternal(): string {
  return getAvailabilityRegistryPath();
}
