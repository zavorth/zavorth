/**
 * Default catalog source.
 *
 * The application decides which catalog the product reads by default; the
 * domain only knows the `ModelCatalogSource` port. Swapping the origin
 * (a private mirror, a vendored snapshot, a different aggregator) is a new
 * adapter plus one line at the composition root — the cache format, the
 * freshness rules and the callers stay untouched.
 */

import { RemoteModelCatalogSource } from './RemoteModelCatalogSource.js';
import type { ModelCatalogSource } from '../../catalog/ModelCatalogSource.js';

/** The catalog source the product uses when no other source is injected. */
export function createDefaultModelCatalogSource(): ModelCatalogSource {
  return new RemoteModelCatalogSource();
}
