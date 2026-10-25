import { describe, it, expect } from '@jest/globals';

import {
  isCurrentModelCatalogCache,
  MODEL_CATALOG_CACHE_VERSION,
  readModelCatalogCache,
  writeModelCatalogCache,
} from '../../../../src/domain/providers/catalog/modelCatalogCacheEnvelope.js';

/**
 * Phase E: the catalog cache carries the format version it was written
 * with, so a cache left over from an older format is refreshed on its own
 * instead of needing a manual sync.
 */
describe('model catalog cache envelope', () => {
  it('writes the current format version', () => {
    const raw = writeModelCatalogCache({ acme: { id: 'acme' } });

    expect(JSON.parse(raw)).toEqual({
      version: MODEL_CATALOG_CACHE_VERSION,
      providers: { acme: { id: 'acme' } },
    });
    expect(isCurrentModelCatalogCache(raw)).toBe(true);
  });

  it('reads the providers out of the current envelope', () => {
    const { providers, version } = readModelCatalogCache(
      writeModelCatalogCache({ acme: { id: 'acme' } }),
    );

    expect(version).toBe(MODEL_CATALOG_CACHE_VERSION);
    expect(providers).toEqual({ acme: { id: 'acme' } });
  });

  it('still reads a cache written in the previous bare-map format', () => {
    const { providers, version } = readModelCatalogCache(
      JSON.stringify({ acme: { id: 'acme' } }),
    );

    expect(version).toBeNull();
    expect(providers).toEqual({ acme: { id: 'acme' } });
  });

  it('treats a cache from an older format as stale even when it is recent', () => {
    const previousFormat = JSON.stringify({ acme: { id: 'acme' } });

    expect(isCurrentModelCatalogCache(previousFormat)).toBe(false);
  });

  it('treats an unreadable cache as stale instead of throwing', () => {
    expect(isCurrentModelCatalogCache('not json')).toBe(false);
  });
});
