import { logger } from '../../../../logger.js';
import { DynamicModelCatalogService } from '../../../../domain/providers/catalog/DynamicModelCatalogService.js';
import { createDefaultModelCatalogSource } from './defaultModelCatalogSource.js';
import { protocolModelCapabilities } from '../protocols/ModelCapabilities.js';

export type VisionCapabilitySource =
  | 'config'
  | 'static-catalog'
  | 'protocol-default'
  | 'live-catalog';

export interface VisionQuery {
  readonly providerId: string;
  readonly modelId?: string;
  readonly protocol: string;
  readonly pluginVision?: boolean;
}

export interface VisionResolution {
  readonly vision: boolean;
  readonly source: VisionCapabilitySource;
}

export interface ModelCapabilitiesSourceDeps {
  readonly env?: Record<string, string | undefined>;
  readonly lookupAttachment?: (
    providerId: string,
    modelId: string,
  ) => boolean | undefined;
  readonly refreshCatalog?: () => Promise<unknown>;
  readonly now?: () => number;
}

const LIVE_REFRESH_TTL_MS = 60 * 60 * 1000;
const LIVE_REFRESH_COOLDOWN_MS = 5 * 60 * 1000;
const LIVE_FLAG_VALUES: ReadonlySet<string> = new Set(['1', 'true']);

let liveDeps: ModelCapabilitiesSourceDeps = {};
let refreshInFlight: Promise<void> | null = null;
let refreshSucceededAtMs = 0;
let refreshFailedAtMs = 0;

/**
 * Overrides deps for the flag-gated live lookup seam and resets its memo state.
 * Pass null to restore production defaults.
 */
export function setLiveVisionDepsForTests(
  deps: ModelCapabilitiesSourceDeps | null,
): void {
  liveDeps = deps ?? {};
  refreshInFlight = null;
  refreshSucceededAtMs = 0;
  refreshFailedAtMs = 0;
}

function defaultLookupAttachment(
  providerId: string,
  modelId: string,
): boolean | undefined {
  try {
    return DynamicModelCatalogService.getModel(modelId, providerId)?.attachment;
  } catch (error) {
    logger.debug(
      '[Vision] Model catalog unavailable during vision capability lookup.',
      {
        providerId,
        modelId,
        error: error instanceof Error ? error.message : String(error),
      },
    );
    return undefined;
  }
}

async function defaultRefreshCatalog(): Promise<void> {
  await DynamicModelCatalogService.ensureFreshCatalog({ source: createDefaultModelCatalogSource() });
}

/**
 * Resolves vision evidence from local, deterministic sources only: explicit
 * plugin config, then the static catalog `attachment` flag (upgrade-only —
 * it never downgrades a protocol that already advertises vision), then the
 * protocol default. Never performs I/O.
 */
export function resolveVisionSync(
  query: VisionQuery,
  deps: ModelCapabilitiesSourceDeps = {},
): VisionResolution {
  if (query.pluginVision !== undefined) {
    return { vision: query.pluginVision, source: 'config' };
  }
  if (query.modelId) {
    const lookup = deps.lookupAttachment ?? defaultLookupAttachment;
    if (lookup(query.providerId, query.modelId) === true) {
      return { vision: true, source: 'static-catalog' };
    }
  }
  return {
    vision: protocolModelCapabilities(query.protocol).vision,
    source: 'protocol-default',
  };
}

/**
 * Same cascade as resolveVisionSync, plus an optional live models.dev refresh
 * gated by ZAVORTH_LIVE_CATALOG=1|true. With the flag off (default) this is
 * byte-identical to the sync path and performs zero I/O.
 */
export async function resolveVisionWithOptionalLive(
  query: VisionQuery,
  deps: ModelCapabilitiesSourceDeps = {},
): Promise<VisionResolution> {
  const merged: ModelCapabilitiesSourceDeps = { ...liveDeps, ...deps };
  const sync = resolveVisionSync(query, merged);
  // Explicit plugin config is authoritative: never override it via live lookup.
  if (sync.vision || sync.source === 'config') {
    return sync;
  }
  const env = merged.env ?? process.env;
  const flag = env['ZAVORTH_LIVE_CATALOG']?.trim().toLowerCase();
  if (!flag || !LIVE_FLAG_VALUES.has(flag)) {
    return sync;
  }
  const refreshed = await ensureLiveRefresh(merged);
  if (!refreshed || !query.modelId) {
    return sync;
  }
  const lookup = merged.lookupAttachment ?? defaultLookupAttachment;
  if (lookup(query.providerId, query.modelId) === true) {
    return { vision: true, source: 'live-catalog' };
  }
  return sync;
}

async function ensureLiveRefresh(
  deps: ModelCapabilitiesSourceDeps,
): Promise<boolean> {
  const now = deps.now ?? Date.now;
  const refresh = deps.refreshCatalog ?? defaultRefreshCatalog;
  const timestamp = now();
  if (
    refreshSucceededAtMs > 0 &&
    timestamp - refreshSucceededAtMs < LIVE_REFRESH_TTL_MS
  ) {
    return true;
  }
  if (
    refreshFailedAtMs > 0 &&
    timestamp - refreshFailedAtMs < LIVE_REFRESH_COOLDOWN_MS
  ) {
    return false;
  }
  if (!refreshInFlight) {
    refreshInFlight = refresh()
      .then(() => {
        refreshSucceededAtMs = now();
      })
      .catch((error: unknown) => {
        refreshFailedAtMs = now();
        throw error;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  try {
    await refreshInFlight;
    return true;
  } catch (error) {
    logger.debug(
      '[Vision] Live catalog refresh failed; using local capability evidence.',
      {
        error: error instanceof Error ? error.message : String(error),
      },
    );
    return false;
  }
}
