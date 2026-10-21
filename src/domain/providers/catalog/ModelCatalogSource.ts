/**
 * Catalog source port.
 *
 * The synchronization flow does not care where the catalog comes from: it
 * cares that a source can hand over a canonical snapshot of providers and
 * models. HTTP is one implementation of this port, not the port itself, so
 * the catalog can be mirrored, vendored or served by a private endpoint
 * without touching the cache format, the freshness rules or the callers.
 *
 * A source owns the translation from its own wire format into the canonical
 * `ProviderDefinition` shape; everything downstream (cache envelope,
 * freshness, capabilities, routing) only ever sees the canonical shape.
 */

import type { ProviderDefinition } from './DynamicModelCatalogService.js';

/** A canonical catalog snapshot: providers with their models. */
export type ModelCatalogSnapshot = {
  providers: Map<string, ProviderDefinition>;
  modelCount: number;
};

/**
 * A source of model catalog data.
 *
 * Implementations must reject (never resolve with an empty snapshot) when the
 * upstream data cannot be read: an empty snapshot is indistinguishable from a
 * catalog with no providers and would silently wipe the cache.
 */
export interface ModelCatalogSource {
  /** Stable identifier of the source, used in logs and diagnostics. */
  readonly id: string;
  /** Reads the current catalog snapshot. */
  fetchCatalog(): Promise<ModelCatalogSnapshot>;
}
