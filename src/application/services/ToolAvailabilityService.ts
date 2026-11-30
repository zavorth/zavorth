import { createHash } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { logger } from "../../ai-gateway/shared/utils/logger.js";
import { envEntry } from "@zavorth/config/processEnvironment.js";

export type AvailabilityExpression =
  | { always: boolean }
  | { env: string }
  | { config: string }
  | { auth: { providerId: string; envKeys?: string[] } }
  | { pluginEnabled: { pluginId: string } }
  | { context: { key: string; equals?: string; exists?: boolean } }
  | { profile: { id: string; orAncestor?: boolean } }
  | { allOf: AvailabilityExpression[] }
  | { anyOf: AvailabilityExpression[] }
  | { not: AvailabilityExpression };

export interface DynamicSchemaOverride {
  descriptionSuffix?: string;
  descriptionPrefix?: string;
  setProperties?: Record<string, unknown>;
  removeProperties?: string[];
  replaceInDescription?: Array<{ from: string; to: string }>;
}

export interface ToolAvailabilityEntry {
  enabled?: boolean;
  requiresEnv?: string[];
  requiresAnyEnv?: string[];
  requiresConfigPath?: string;
  allowSenders?: string[];
  denySenders?: string[];
  availability?: AvailabilityExpression;
  ttlMs?: number;
  dynamicSchema?: DynamicSchemaOverride;
}

export type ToolAvailabilityRegistry = Record<string, ToolAvailabilityEntry>;

let cachedRegistry: ToolAvailabilityRegistry | null = null;
let cachedFingerprint = "";

interface CheckCacheEntry {
  result: { available: boolean; reason?: string };
  expiresAt: number;
  everSucceeded: boolean;
  generation?: number;
}

const checkCache = new Map<string, CheckCacheEntry>();

function getAvailabilityRegistryPath(): string {
  const override = String(envEntry('ZAVORTH_TOOL_AVAILABILITY_PATH') || "").trim();
  if (override && path.isAbsolute(override)) return override;
  const zavorthHome = String(envEntry('ZAVORTH_HOME') || "").trim();
  if (zavorthHome && path.isAbsolute(zavorthHome)) {
    return path.join(zavorthHome, "config", "tool-availability.json");
  }
  return path.join(os.homedir(), ".config", "zavorth", "tool-availability.json");
}

function loadRegistry(): ToolAvailabilityRegistry {
  const registryPath = getAvailabilityRegistryPath();
  try {
    const raw = fs.readFileSync(registryPath, "utf-8");
    const fingerprint = createHash("sha256").update(raw).digest("hex").slice(0, 16);
    if (cachedRegistry && cachedFingerprint === fingerprint) return cachedRegistry;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const registry: ToolAvailabilityRegistry = {};
    for (const [toolId, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== "object") continue;
      registry[toolId] = entry as ToolAvailabilityEntry;
    }
    cachedRegistry = registry;
    cachedFingerprint = fingerprint;
    return registry;
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      logger.warn("[ToolAvailability] availability registry unreadable, treating as empty", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    cachedRegistry = {};
    cachedFingerprint = "";
    return {};
  }
}

function isEnvSet(name: string): boolean {
  return String(envEntry(name) || "").trim().length > 0;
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

function resolvePluginRegistryStatePaths(): string[] {
  const override = String(envEntry('ZAVORTH_PLUGIN_REGISTRY_STATE_FILE') || "").trim();
  const paths: string[] = [];
  if (override && path.isAbsolute(override)) paths.push(override);
  paths.push(path.join(process.cwd(), "data", "runtime", "plugin-registry-state.json"));
  return paths;
}

function entryUsesPluginState(entry: ToolAvailabilityEntry): boolean {
  const visit = (expr: AvailabilityExpression | undefined): boolean => {
    if (!expr) return false;
    if ("pluginEnabled" in expr) return true;
    if ("allOf" in expr) return expr.allOf.some(visit);
    if ("anyOf" in expr) return expr.anyOf.some(visit);
    if ("not" in expr) return visit(expr.not);
    return false;
  };
  return visit(entry.availability);
}

function isPluginEnabled(pluginId: string): boolean {
  for (const filePath of resolvePluginRegistryStatePaths()) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8")) as { entries?: Record<string, { trust?: string; sourceTrusted?: boolean | null; pluginId?: string }> };
      const entries = parsed.entries || {};
      for (const [key, entry] of Object.entries(entries)) {
        if (entry?.trust !== "trusted" || entry.sourceTrusted !== true) continue;
        const normalizedKey = key.trim().toLowerCase();
        const normalizedEntryPluginId = String(entry.pluginId || "").trim().toLowerCase();
        const target = pluginId.trim().toLowerCase();
        if ((normalizedKey && normalizedKey === target) || (normalizedEntryPluginId && normalizedEntryPluginId === target)) {
          return true;
        }
      }
    } catch (error: unknown) {
      logger.warn("[ToolAvailability] plugin registry state unreadable at path", {
        path: filePath,
        error: error instanceof Error ? error.message : String(error),
      });
      continue;
    }
  }
  return false;
}

export interface AvailabilityContext {
  senderId?: string | null;
  config?: Record<string, unknown> | null;
  provider?: string | null;
  context?: Record<string, unknown> | null;
  profileId?: string | null;
  toolRegistryGeneration?: number | null;
}

function evaluateExpression(
  expr: AvailabilityExpression,
  context: AvailabilityContext | undefined,
): boolean {
  if ("always" in expr) return Boolean(expr.always);
  if ("env" in expr) return isEnvSet(expr.env);
  if ("config" in expr) {
    if (!context?.config) return false;
    return Boolean(getConfigValueByPath(context.config, expr.config));
  }
  if ("auth" in expr) {
    const auth = expr.auth;
    if (context?.provider && auth.providerId && context.provider.toLowerCase() !== auth.providerId.toLowerCase()) {
      return false;
    }
    if (auth.envKeys && auth.envKeys.length > 0) {
      return auth.envKeys.some((name) => isEnvSet(name));
    }
    return true;
  }
  if ("pluginEnabled" in expr) {
    return isPluginEnabled(expr.pluginEnabled.pluginId);
  }
  if ("context" in expr) {
    const spec = expr.context;
    const value = context?.context ? getConfigValueByPath(context.context, spec.key) : undefined;
    if (spec.equals !== undefined) return String(value) === spec.equals;
    if (spec.exists === true) return value !== undefined && value !== null;
    if (spec.exists === false) return value === undefined || value === null;
    return value !== undefined && value !== null;
  }
  if ("profile" in expr) {
    const profileSpec = expr.profile;
    const currentProfile = String(context?.profileId || "").trim().toLowerCase();
    if (!currentProfile) return false;
    if (currentProfile === profileSpec.id.toLowerCase()) return true;
    if (profileSpec.orAncestor) {
      const separatorIndex = currentProfile.lastIndexOf(":");
      const parent = separatorIndex > 0 ? currentProfile.slice(0, separatorIndex) : null;
      return parent === profileSpec.id.toLowerCase();
    }
    return false;
  }
  if ("allOf" in expr) return expr.allOf.every((sub) => evaluateExpression(sub, context));
  if ("anyOf" in expr) return expr.anyOf.some((sub) => evaluateExpression(sub, context));
  if ("not" in expr) return !evaluateExpression(expr.not, context);
  return true;
}

const FAILURE_GRACE_MS = 60_000;

export function isToolAvailable(
  toolId: string,
  context?: AvailabilityContext,
): { available: boolean; reason?: string } {
  const registry = loadRegistry();
  const entry = registry[toolId] || registry[toolId.toLowerCase()];
  if (!entry) return { available: true };

  const contextKey = JSON.stringify({
    senderId: context?.senderId || null,
    provider: context?.provider || null,
    config: context?.config || null,
    context: context?.context || null,
    profileId: context?.profileId || null,
  });
  const pluginStateFingerprint = entryUsesPluginState(entry)
    ? resolvePluginRegistryStatePaths()
        .map((filePath) => {
          try {
            return fs.statSync(filePath).mtimeMs;
          } catch {
            return 0;
          }
        })
        .join("|")
    : "";
  const cacheKey = `${toolId.toLowerCase()}:${contextKey}:${pluginStateFingerprint}`;
  const ttlMs = entry.ttlMs ?? 30_000;
  const cached = checkCache.get(cacheKey);
  const now = Date.now();
  const generation = context?.toolRegistryGeneration;

  if (cached) {
    const generationValid = generation === null || generation === undefined || cached.generation === undefined || cached.generation === generation;
    if (generationValid && now < cached.expiresAt) return cached.result;
    if (generationValid && !cached.result.available && cached.everSucceeded && now < cached.expiresAt + FAILURE_GRACE_MS) {
      return { available: true, reason: "failure-grace-window" };
    }
  }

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

  const everSucceeded = cached?.everSucceeded || result.available;
  checkCache.set(cacheKey, {
    result,
    expiresAt: now + ttlMs,
    everSucceeded,
    generation: generation ?? undefined,
  });
  return result;
}

export function getDynamicSchemaOverride(toolId: string): DynamicSchemaOverride | null {
  const registry = loadRegistry();
  const entry = registry[toolId] || registry[toolId.toLowerCase()];
  return entry?.dynamicSchema || null;
}

export function applyDynamicSchemaOverrides<T extends { description?: string }>(
  toolId: string,
  definition: T,
): T {
  const override = getDynamicSchemaOverride(toolId);
  if (!override) return definition;
  const next: T = { ...definition };
  let description = typeof next.description === "string" ? next.description : "";
  if (override.descriptionPrefix) description = `${override.descriptionPrefix} ${description}`.trim();
  if (override.descriptionSuffix) description = `${description} ${override.descriptionSuffix}`.trim();
  if (override.replaceInDescription) {
    for (const rule of override.replaceInDescription) {
      description = description.split(rule.from).join(rule.to);
    }
  }
  if (description !== next.description) {
    (next as { description?: string }).description = description;
  }
  if (override.setProperties && typeof next === "object") {
    Object.assign(next as Record<string, unknown>, override.setProperties);
  }
  if (override.removeProperties && Array.isArray(override.removeProperties)) {
    for (const prop of override.removeProperties) {
      delete (next as Record<string, unknown>)[prop];
    }
  }
  return next;
}

export function resetToolAvailabilityCache(): void {
  cachedRegistry = null;
  cachedFingerprint = "";
  checkCache.clear();
}

export function getAvailabilityRegistryPathForExternal(): string {
  return getAvailabilityRegistryPath();
}
