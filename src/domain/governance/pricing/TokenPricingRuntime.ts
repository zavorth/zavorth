/**
 * Process-wide token pricing.
 *
 * The cost estimator is a static utility used by many surfaces, and the
 * session engine needs the same prices. The pricing source is therefore
 * bound once — at the composition root — and resolved by whoever asks.
 *
 * Without a binding the model catalog is used directly, so pricing works
 * even in a runtime that never booted the governance wiring.
 */

import { ModelCatalogPricingAdapter } from './ModelCatalogPricingAdapter.js';
import type { TokenPricingPort } from './TokenPricingPort.js';

let boundPricingPort: TokenPricingPort | null = null;
let catalogPricingPort: TokenPricingPort | null = null;

/** Binds the pricing source of this process. Passing null restores the default. */
export function bindTokenPricingPort(port: TokenPricingPort | null): void {
  boundPricingPort = port;
}

/** The bound pricing source, or the model catalog when nothing is bound. */
export function resolveTokenPricingPort(): TokenPricingPort {
  if (boundPricingPort) return boundPricingPort;
  catalogPricingPort ??= new ModelCatalogPricingAdapter();
  return catalogPricingPort;
}

/** Releases the process-wide binding (tests and shutdown). */
export function resetTokenPricingRuntime(): void {
  boundPricingPort = null;
  catalogPricingPort = null;
}
