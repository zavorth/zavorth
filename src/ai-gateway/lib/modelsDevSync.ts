import { asErrorLike } from '../../utils/errorLike';
/**
 * modelsDevSync.ts — Pricing and capabilities for the gateway's model routes.
 *
 * The gateway used to reach models.dev on its own: its own HTTP client, its
 * own wire types, its own provider map and its own cache. That was a second
 * origin for the same data, and the two drifted apart — a field the runtime
 * knew about could be missing in the gateway, and a fix to one path left the
 * other untouched.
 *
 * The origin is now the catalog source port (`ModelCatalogSource`). The
 * gateway reads the canonical catalog shape — the same one the runtime uses
 * — and keeps only what is its own business: which provider identifiers
 * receive a model, where the result is stored, and when the refresh runs.
 * Swapping the origin (a private mirror, a vendored snapshot) is one
 * injected source, not a second implementation of the catalog.
 *
 * Resolution order for a price (highest → lowest):
 *   1. User overrides (`pricing` namespace)
 *   2. Catalog sync (`models_dev_pricing` namespace)
 *   3. LiteLLM sync (`pricing_synced` namespace)
 *   4. Hardcoded defaults (`pricing.ts`)
 *
 * Opt-in via MODELS_DEV_SYNC_ENABLED=true (default: false).
 */

import { getDbInstance } from "./db/core";
import { invalidateDbCache } from "./db/readCache";
import { backupDbFile } from "./db/backup";
import { safeParseInt } from "../shared/utils/safeParseInt.js";
import { logger } from "@/shared/utils/logger";
import type {
  ModelCatalogSnapshot,
  ModelCatalogSource,
} from "../../domain/providers/catalog/ModelCatalogSource.js";
import { createDefaultModelCatalogSource } from "../../domain/providers/infrastructure/catalog/defaultModelCatalogSource.js";

// ─── Types ───────────────────────────────────────────────

type PricingEntry = {
  input: number;
  output: number;
  cached?: number;
  cache_creation?: number;
  reasoning?: number;
};

type PricingModels = Record<string, PricingEntry>;
type PricingByProvider = Record<string, PricingModels>;

interface CapabilityEntry {
  tool_call: boolean | null;
  reasoning: boolean | null;
  attachment: boolean | null;
  structured_output: boolean | null;
  temperature: boolean | null;
  modalities_input: string; // JSON array
  modalities_output: string; // JSON array
  knowledge_cutoff: string | null;
  release_date: string | null;
  last_updated: string | null;
  status: string | null;
  family: string | null;
  open_weights: boolean | null;
  limit_context: number | null;
  limit_input: number | null;
  limit_output: number | null;
  interleaved_field: string | null;
}

type CapabilitiesByProvider = Record<string, Record<string, CapabilityEntry>>;

interface SyncStatus {
  enabled: boolean;
  lastSync: string | null;
  lastSyncModelCount: number;
  lastSyncCapabilityCount: number;
  nextSync: string | null;
  intervalMs: number;
}

interface SyncResult {
  success: boolean;
  modelCount: number;
  providerCount: number;
  capabilityCount: number;
  dryRun: boolean;
  data?: { pricing: PricingByProvider; capabilities: CapabilitiesByProvider };
  error?: string;
}

// ─── Configuration ───────────────────────────────────────

const parsedInterval = safeParseInt(process.env.MODELS_DEV_SYNC_INTERVAL, 86400);
const SYNC_INTERVAL_MS =
  Number.isFinite(parsedInterval) && parsedInterval > 0 ? parsedInterval * 1000 : 86400 * 1000;

// ─── Provider mapping: models.dev provider ID → ZavorthGateway provider IDs/aliases ──
//
// models.dev uses canonical provider IDs (e.g. "openai", "anthropic", "google").
// ZavorthGateway uses both full IDs and short aliases (e.g. "cc" for claude, "cx" for codex).
// We map each models.dev provider to ALL ZavorthGateway identifiers that should receive
// its pricing/capability data.

const MODELS_DEV_PROVIDER_MAP: Record<string, string[]> = {
  // Major providers
  openai: ["openai", "cx"], // cx = Codex (uses OpenAI models)
  anthropic: ["anthropic", "cc"], // cc = Claude Code
  google: ["gemini", "gemini-cli"],
  vertex_ai: ["gemini", "vertex"],
  deepseek: ["deepseek", "if"], // if = Qoder (routes through DeepSeek)
  groq: ["groq"],
  xai: ["xai"],
  mistral: ["mistral"],
  together_ai: ["together", "openrouter"],
  fireworks: ["fireworks"],
  cerebras: ["cerebras"],
  cohere: ["cohere"],
  nvidia: ["nvidia"],
  nebius: ["nebius"],
  siliconflow: ["siliconflow"],
  hyperbolic: ["hyperbolic"],
  huggingface: ["hf", "huggingface"],
  openrouter: ["openrouter"],
  perplexity: ["pplx", "perplexity"],
  // OAuth / special providers
  bedrock: ["kiro", "kr"], // kr = Kiro (AWS Bedrock)
  // Additional providers that may overlap with ZavorthGateway
  alibaba: ["ali", "alibaba", "bcp", "alicode", "alicode-intl"],
  zai: ["zai", "glm"], // GLM models via Z.AI
  moonshot: ["kimi", "kimi-coding", "kmc", "kmca"],
  minimax: ["minimax", "minimax-cn"],
  longcat: ["lc", "longcat"],
  pollinations: ["pol", "pollinations"],
  puter: ["pu", "puter"],
  cloudflare: ["cf"],
  scaleway: ["scw"],
  ollama: ["ollamacloud", "ollama-cloud"],
  blackbox: ["bb", "blackbox"],
  kilocode: ["kc", "kilocode"],
  cline: ["cl", "cline"],
  cursor: ["cu", "cursor"],
  github: ["gh", "github"],
  // Fallback: if no mapping exists, use the models.dev ID as-is
};

/**
 * Map a models.dev provider ID to ZavorthGateway provider IDs.
 * Returns array of provider identifiers (may include aliases).
 */
export function mapProviderId(modelsDevProviderId: string): string[] {
  return MODELS_DEV_PROVIDER_MAP[modelsDevProviderId] || [modelsDevProviderId];
}

// ─── Periodic sync state ─────────────────────────────────

let syncTimer: ReturnType<typeof setInterval> | null = null;
let lastSyncTime: string | null = null;
let lastSyncModelCount = 0;
let lastSyncCapabilityCount = 0;
let activeSyncIntervalMs = SYNC_INTERVAL_MS;
let catalogSource: ModelCatalogSource | null = null;

// ─── Core: read the catalog ──────────────────────────────

/**
 * Replaces the catalog origin. The gateway keeps consuming the same
 * canonical shape; only the place the data comes from changes.
 */
export function setModelCatalogSource(source: ModelCatalogSource | null): void {
  catalogSource = source;
}

/** The catalog origin in use. */
export function getModelCatalogSource(): ModelCatalogSource {
  catalogSource ??= createDefaultModelCatalogSource();
  return catalogSource;
}

/**
 * Reads the current catalog snapshot. The source owns the transport and the
 * wire format, so a failed read is an error the caller can act on instead
 * of a silent empty catalog.
 */
export async function fetchModelCatalogSnapshot(): Promise<ModelCatalogSnapshot> {
  return getModelCatalogSource().fetchCatalog();
}

// ─── Transform: Pricing ──────────────────────────────────

/**
 * Transform the canonical catalog → the gateway's pricing shape.
 *
 * Costs are already in $/1M tokens. Maps: cache_read → cached,
 * cache_write → cache_creation.
 */
export function transformCatalogToPricing(snapshot: ModelCatalogSnapshot): PricingByProvider {
  const result: PricingByProvider = {};

  for (const [providerId, provider] of snapshot.providers) {
    const ZavorthGatewayProviders = mapProviderId(providerId);

    for (const [modelId, model] of Object.entries(provider.models ?? {})) {
      const cost = model.cost;
      // A model without an input price has no price at all.
      if (!cost || cost.input == null) continue;

      const entry: PricingEntry = {
        input: cost.input,
        output: cost.output ?? 0,
      };

      if (cost.cache_read != null) {
        entry.cached = cost.cache_read;
      }
      if (cost.cache_write != null) {
        entry.cache_creation = cost.cache_write;
      }
      if (cost.reasoning != null) {
        entry.reasoning = cost.reasoning;
      }

      // Write to ALL mapped ZavorthGateway providers
      for (const omniProvider of ZavorthGatewayProviders) {
        if (!result[omniProvider]) result[omniProvider] = {};
        result[omniProvider][modelId] = entry;
      }
    }
  }

  return result;
}

// ─── Transform: Capabilities ─────────────────────────────

/**
 * Transform the canonical catalog → the gateway's capabilities shape.
 */
export function transformCatalogToCapabilities(snapshot: ModelCatalogSnapshot): CapabilitiesByProvider {
  const result: CapabilitiesByProvider = {};

  for (const [providerId, provider] of snapshot.providers) {
    const ZavorthGatewayProviders = mapProviderId(providerId);

    for (const [modelId, model] of Object.entries(provider.models ?? {})) {
      const cap: CapabilityEntry = {
        tool_call: model.tool_call ?? null,
        reasoning: model.reasoning ?? null,
        attachment: model.attachment ?? null,
        structured_output: model.structured_output ?? null,
        temperature: model.temperature ?? null,
        modalities_input: JSON.stringify(model.modalities?.input ?? []),
        modalities_output: JSON.stringify(model.modalities?.output ?? []),
        knowledge_cutoff: model.knowledge ?? null,
        release_date: ((model as Record<string, unknown>).release_date as string | null | undefined) ?? null,
        last_updated: ((model as Record<string, unknown>).last_updated as string | null | undefined) ?? null,
        status: model.status ?? null,
        family: model.family ?? null,
        open_weights: model.open_weights ?? null,
        limit_context: model.limit?.context ?? null,
        limit_input: model.limit?.input ?? null,
        limit_output: model.limit?.output ?? null,
        interleaved_field: model.interleaved_field ?? null,
      };

      for (const omniProvider of ZavorthGatewayProviders) {
        if (!result[omniProvider]) result[omniProvider] = {};
        result[omniProvider][modelId] = cap;
      }
    }
  }

  return result;
}

// ─── DB: models.dev pricing namespace ────────────────────

function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/**
 * Read synced pricing from `models_dev_pricing` namespace.
 */
export function getModelsDevPricing(): PricingByProvider {
  const db = getDbInstance();
  const rows = db
    .prepare("SELECT key, value FROM key_value WHERE namespace = 'models_dev_pricing'")
    .all();
  const synced: PricingByProvider = {};
  for (const row of rows) {
    const record = toRecord(row);
    const key = typeof record.key === "string" ? record.key : null;
    const rawValue = typeof record.value === "string" ? record.value : null;
    if (!key || rawValue === null) continue;
    try {
      synced[key] = JSON.parse(rawValue) as PricingModels;
    } catch (error: unknown) {logger.warn(`[MODELS_DEV] Corrupted pricing data for provider "${key}", skipping`);
    }
  }
  return synced;
}

/**
 * Save synced pricing to `models_dev_pricing` namespace (full replace).
 */
export function saveModelsDevPricing(data: PricingByProvider): void {
  const db = getDbInstance();
  const del = db.prepare("DELETE FROM key_value WHERE namespace = 'models_dev_pricing'");
  const insert = db.prepare(
    "INSERT INTO key_value (namespace, key, value) VALUES ('models_dev_pricing', ?, ?)"
  );
  const tx = db.transaction(() => {
    del.run();
    for (const [provider, models] of Object.entries(data)) {
      insert.run(provider, JSON.stringify(models));
    }
  });
  tx();
  backupDbFile("pre-write");
  invalidateDbCache("pricing");
}

/**
 * Clear all models.dev synced pricing data.
 */
export function clearModelsDevPricing(): void {
  const db = getDbInstance();
  db.prepare("DELETE FROM key_value WHERE namespace = 'models_dev_pricing'").run();
  backupDbFile("pre-write");
  invalidateDbCache("pricing");
}

// ─── DB: model_capabilities table ────────────────────────

/**
 * Ensure the model_capabilities table exists.
 * Call this before any capability operations.
 */
export function ensureCapabilitiesTable(): void {
  const db = getDbInstance();
  db.exec(`
    CREATE TABLE IF NOT EXISTS model_capabilities (
      provider TEXT NOT NULL,
      model_id TEXT NOT NULL,
      tool_call BOOLEAN,
      reasoning BOOLEAN,
      attachment BOOLEAN,
      structured_output BOOLEAN,
      temperature BOOLEAN,
      modalities_input TEXT,
      modalities_output TEXT,
      knowledge_cutoff TEXT,
      release_date TEXT,
      last_updated TEXT,
      status TEXT,
      family TEXT,
      open_weights BOOLEAN,
      limit_context INTEGER,
      limit_input INTEGER,
      limit_output INTEGER,
      interleaved_field TEXT,
      last_synced TEXT,
      PRIMARY KEY (provider, model_id)
    )
  `);
}

/**
 * Read synced capabilities from `model_capabilities` table.
 */
export function getSyncedCapabilities(
  provider?: string,
  modelId?: string
): Record<string, Record<string, CapabilityEntry>> {
  const db = getDbInstance();
  ensureCapabilitiesTable();

  let query = "SELECT * FROM model_capabilities";
  const params: (string | number)[] = [];

  if (provider) {
    query += " WHERE provider = ?";
    params.push(provider);
    if (modelId) {
      query += " AND model_id = ?";
      params.push(modelId);
    }
  }

  const rows = db.prepare(query).all(...params);
  const result: Record<string, Record<string, CapabilityEntry>> = {};

  for (const row of rows) {
    const record = toRecord(row);
    const prov = typeof record.provider === "string" ? record.provider : null;
    const mid = typeof record.model_id === "string" ? record.model_id : null;
    if (!prov || !mid) continue;

    if (!result[prov]) result[prov] = {};
    result[prov][mid] = {
      tool_call: record.tool_call === 1 ? true : record.tool_call === 0 ? false : null,
      reasoning: record.reasoning === 1 ? true : record.reasoning === 0 ? false : null,
      attachment: record.attachment === 1 ? true : record.attachment === 0 ? false : null,
      structured_output:
        record.structured_output === 1 ? true : record.structured_output === 0 ? false : null,
      temperature: record.temperature === 1 ? true : record.temperature === 0 ? false : null,
      modalities_input:
        typeof record.modalities_input === "string" ? record.modalities_input : "[]",
      modalities_output:
        typeof record.modalities_output === "string" ? record.modalities_output : "[]",
      knowledge_cutoff:
        typeof record.knowledge_cutoff === "string" ? record.knowledge_cutoff : null,
      release_date: typeof record.release_date === "string" ? record.release_date : null,
      last_updated: typeof record.last_updated === "string" ? record.last_updated : null,
      status: typeof record.status === "string" ? record.status : null,
      family: typeof record.family === "string" ? record.family : null,
      open_weights: record.open_weights === 1 ? true : record.open_weights === 0 ? false : null,
      limit_context: typeof record.limit_context === "number" ? record.limit_context : null,
      limit_input: typeof record.limit_input === "number" ? record.limit_input : null,
      limit_output: typeof record.limit_output === "number" ? record.limit_output : null,
      interleaved_field:
        typeof record.interleaved_field === "string" ? record.interleaved_field : null,
    };
  }

  return result;
}

/**
 * Save synced capabilities to `model_capabilities` table (full replace).
 */
export function saveModelsDevCapabilities(data: CapabilitiesByProvider): void {
  const db = getDbInstance();
  ensureCapabilitiesTable();

  const del = db.prepare("DELETE FROM model_capabilities");
  const insert = db.prepare(`
    INSERT INTO model_capabilities (
      provider, model_id, tool_call, reasoning, attachment, structured_output,
      temperature, modalities_input, modalities_output, knowledge_cutoff,
      release_date, last_updated, status, family, open_weights,
      limit_context, limit_input, limit_output, interleaved_field, last_synced
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    del.run();
    for (const [provider, models] of Object.entries(data)) {
      for (const [modelId, cap] of Object.entries(models)) {
        insert.run(
          provider,
          modelId,
          cap.tool_call === null ? null : cap.tool_call ? 1 : 0,
          cap.reasoning === null ? null : cap.reasoning ? 1 : 0,
          cap.attachment === null ? null : cap.attachment ? 1 : 0,
          cap.structured_output === null ? null : cap.structured_output ? 1 : 0,
          cap.temperature === null ? null : cap.temperature ? 1 : 0,
          cap.modalities_input,
          cap.modalities_output,
          cap.knowledge_cutoff,
          cap.release_date,
          cap.last_updated,
          cap.status,
          cap.family,
          cap.open_weights === null ? null : cap.open_weights ? 1 : 0,
          cap.limit_context,
          cap.limit_input,
          cap.limit_output,
          cap.interleaved_field,
          now
        );
      }
    }
  });
  tx();
  backupDbFile("pre-write");
}

/**
 * Clear all synced capability data.
 */
export function clearModelsDevCapabilities(): void {
  const db = getDbInstance();
  ensureCapabilitiesTable();
  db.prepare("DELETE FROM model_capabilities").run();
  backupDbFile("pre-write");
}

// ─── Main sync function ──────────────────────────────────

/**
 * Fetch, transform, and save pricing + capabilities from models.dev.
 */
export async function syncModelsDev(opts?: {
  dryRun?: boolean;
  syncCapabilities?: boolean;
}): Promise<SyncResult> {
  const dryRun = opts?.dryRun ?? false;
  const syncCapabilities = opts?.syncCapabilities ?? true;

  try {
    const snapshot = await fetchModelCatalogSnapshot();
    const pricing = transformCatalogToPricing(snapshot);
    const capabilities = syncCapabilities ? transformCatalogToCapabilities(snapshot) : {};

    const modelCount = Object.values(pricing).reduce(
      (sum, models) => sum + Object.keys(models).length,
      0
    );
    const providerCount = Object.keys(pricing).length;
    const capabilityCount = syncCapabilities
      ? Object.values(capabilities).reduce((sum, models) => sum + Object.keys(models).length, 0)
      : 0;

    if (!dryRun) {
      saveModelsDevPricing(pricing);
      if (syncCapabilities) {
        ensureCapabilitiesTable();
        saveModelsDevCapabilities(capabilities);
      }
      lastSyncTime = new Date().toISOString();
      lastSyncModelCount = modelCount;
      lastSyncCapabilityCount = capabilityCount;
    }

    return {
      success: true,
      modelCount,
      providerCount,
      capabilityCount,
      dryRun,
      ...(dryRun ? { data: { pricing, capabilities } } : {}),
    };
  } catch (error: unknown) {
    const err = asErrorLike(error);
    const message = err instanceof Error ? err.message : String(err);
    logger.warn("[MODELS_DEV] Sync failed:", message);
    return {
      success: false,
      modelCount: 0,
      providerCount: 0,
      capabilityCount: 0,
      dryRun,
      error: message,
    };
  }
}

// ─── Periodic sync ───────────────────────────────────────

/**
 * Start periodic models.dev sync (non-blocking).
 */
export function startPeriodicSync(intervalMs?: number): void {
  if (syncTimer) return; // Already running

  const interval = intervalMs ?? SYNC_INTERVAL_MS;
  activeSyncIntervalMs = interval;
  logger.info(`[MODELS_DEV] Starting periodic sync every ${interval / 1000}s`);

  // Initial sync (non-blocking)
  syncModelsDev()
    .then((result) => {
      if (result.success) {
        logger.info(
          `[MODELS_DEV] Initial sync complete: ${result.modelCount} pricing entries, ${result.capabilityCount} capabilities from ${result.providerCount} providers`
        );
      }
    })
    .catch((err) => {
      logger.warn("[MODELS_DEV] Initial sync error:", err instanceof Error ? err.message : err);
    });

  syncTimer = setInterval(() => {
    syncModelsDev()
      .then((result) => {
        if (result.success) {
          logger.info(`[MODELS_DEV] Periodic sync complete: ${result.modelCount} pricing entries`);
        }
      })
      .catch((err) => {
        logger.warn("[MODELS_DEV] Periodic sync error:", err instanceof Error ? err.message : err);
      });
  }, interval);

  if (syncTimer && typeof syncTimer === "object" && "unref" in syncTimer) {
    (syncTimer as { unref?: () => void }).unref?.();
  }
}

/**
 * Stop periodic sync and cleanup timer.
 */
export function stopPeriodicSync(): void {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
    logger.info("[MODELS_DEV] Periodic sync stopped");
  }
}

/**
 * Get current sync status.
 */
export function getSyncStatus(): SyncStatus {
  // If the sync timer is active, it's enabled.
  const enabled = syncTimer !== null;
  return {
    enabled,
    lastSync: lastSyncTime,
    lastSyncModelCount,
    lastSyncCapabilityCount,
    nextSync:
      syncTimer && lastSyncTime
        ? new Date(new Date(lastSyncTime).getTime() + activeSyncIntervalMs).toISOString()
        : null,
    intervalMs: activeSyncIntervalMs,
  };
}

// ─── Init (called from server-init.ts) ───────────────────

/**
 * Initialize models.dev sync if enabled.
 */
export async function initModelsDevSync(): Promise<void> {
  const { getSettings } = await import("./localDb");
  const settings = await getSettings();

  if (settings.modelsDevSyncEnabled !== true) {
    logger.info("[MODELS_DEV] Disabled (enable via Settings > AI)");
    return;
  }

  const interval = settings.modelsDevSyncInterval as number | undefined;
  startPeriodicSync(interval);
}

/**
 * Get context window limit for a specific model from synced capabilities.
 * Returns null if not available.
 */
export function getModelContextLimit(provider: string, modelId: string): number | null {
  const caps = getSyncedCapabilities(provider, modelId);
  return caps[provider]?.[modelId]?.limit_context ?? null;
}
