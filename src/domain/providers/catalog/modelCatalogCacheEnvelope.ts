import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { logger } from '../../../logger.js';

/**
 * Model catalog cache envelope (hardening phase E).
 *
 * The catalog cache used to be a bare provider map, and its freshness was
 * decided by the file mtime alone. A cache written before a format change
 * therefore stayed "fresh" and was never refreshed, so capabilities added
 * later (the declared modalities) silently never reached the runtime.
 *
 * The cache now carries the format version it was written with. A cache
 * whose version differs from the current one is stale by definition, so the
 * next bootstrap refreshes it on its own — no manual sync, no user action.
 *
 * Reading stays backward compatible: a bare provider map (the previous
 * format) is still accepted, it simply does not satisfy the version check
 * and is refreshed on the next sync.
 */

/** Format version of the on-disk catalog cache. Bump when the shape changes. */
export const MODEL_CATALOG_CACHE_VERSION = 'model-catalog-cache/v2';

export type ModelCatalogCacheEnvelope = {
  version: string;
  providers: Record<string, unknown>;
};

type ProviderMap = Record<string, unknown>;

/**
 * Reads a cache file into its provider map and reports which format it was
 * written in. A file that is not a valid envelope is reported with a null
 * version, which the caller treats as stale.
 */
export function readModelCatalogCache(raw: string): {
  providers: ProviderMap;
  version: string | null;
} {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { providers: {}, version: null };
  }
  const record = parsed as Record<string, unknown>;
  const envelopeVersion = typeof record.version === 'string' ? record.version : null;
  const envelopeProviders = record.providers;
  if (envelopeVersion !== null && envelopeProviders && typeof envelopeProviders === 'object' && !Array.isArray(envelopeProviders)) {
    return { providers: envelopeProviders as ProviderMap, version: envelopeVersion };
  }
  // Previous format: the file is the provider map itself.
  return { providers: record, version: null };
}

/** Serializes a provider map into the current cache envelope. */
export function writeModelCatalogCache(providers: ProviderMap): string {
  const envelope: ModelCatalogCacheEnvelope = {
    version: MODEL_CATALOG_CACHE_VERSION,
    providers,
  };
  return JSON.stringify(envelope);
}

/** Whether a cache file was written with the current format version. */
export function isCurrentModelCatalogCache(raw: string): boolean {
  try {
    return readModelCatalogCache(raw).version === MODEL_CATALOG_CACHE_VERSION;
  } catch {
    return false;
  }
}

/** Where the catalog cache lives by default. */
export function defaultModelCatalogCachePath(): string {
  return path.join(os.homedir(), '.cache', 'zavorth', 'models.json');
}

/**
 * Health of the on-disk catalog cache, as the diagnostics report it: the
 * operator needs to know whether the catalog is there and current, because a
 * missing cache makes the route unresolvable for a reason that has nothing
 * to do with the model.
 */
export type ModelCatalogCacheHealth = {
  cachePath: string;
  exists: boolean;
  ageMs: number | null;
  version: string | null;
  current: boolean;
};

/** Reads the health of the catalog cache file. */
export function readModelCatalogCacheHealth(
  cachePath: string,
  now: () => number = Date.now,
): ModelCatalogCacheHealth {
  try {
    const stats = fs.statSync(cachePath);
    const version = readModelCatalogCacheVersion(cachePath);
    return {
      cachePath,
      exists: true,
      ageMs: Math.max(0, now() - stats.mtimeMs),
      version,
      current: version === MODEL_CATALOG_CACHE_VERSION,
    };
  } catch {
    return {
      cachePath,
      exists: false,
      ageMs: null,
      version: null,
      current: false,
    };
  }
}
/**
 * Reads the format version of a cache file without parsing the whole
 * document: the version is the first field of the envelope, so a short read
 * answers the freshness question and the multi-megabyte body is parsed only
 * when the catalog is actually loaded.
 */
export function readModelCatalogCacheVersion(filePath: string): string | null {
  let handle: number | null = null;
  try {
    handle = fs.openSync(filePath, 'r');
    const buffer = Buffer.alloc(256);
    const bytesRead = fs.readSync(handle, buffer, 0, buffer.length, 0);
    const head = buffer.toString('utf8', 0, bytesRead);
    const match = /"version"\s*:\s*"([^"]*)"/.exec(head);
    if (match) {
      return match[1];
    }
  } catch {
    return null;
  } finally {
    if (handle !== null) {
      try {
        fs.closeSync(handle);
      } catch (error) { logger.debug('A closed handle is already released.', error); }
    }
  }
  try {
    return readModelCatalogCache(fs.readFileSync(filePath, 'utf8')).version;
  } catch {
    return null;
  }
}
