/**
 * Canonical receipt emission for runtime executions (Phase 2 of the runtime
 * unification plan).
 *
 * Owns the single route receipt produced by each canonical model call: it
 * bridges the legacy `LlmRuntimeService` receipt into the canonical
 * `RuntimeRouteReceipt` contract (reusing the Phase 1 mapper as the sole
 * mapping source) and validates every emitted receipt against the contract
 * schema, so a malformed or secret-bearing receipt fails visibly at the
 * source instead of reaching logs or persistence.
 */

import {
  mapLegacyRouteReceipt,
  parseRuntimeRouteReceipt,
  type ResolvedModelRoute,
  type RuntimeRouteReceipt,
} from '../../contracts/runtime/model/index.js';
import type { LlmRuntimeRouteReceipt } from './LlmRuntimeService.js';

export class RuntimeReceiptMapper {
  /**
   * Build the one canonical receipt for an execution. The receipt id is the
   * `routeReceiptId` already stamped on the resolved route, so route and
   * audit receipt stay linked by a single identifier.
   */
  public toCanonicalReceipt(
    legacy: LlmRuntimeRouteReceipt,
    route: ResolvedModelRoute,
  ): RuntimeRouteReceipt {
    return parseRuntimeRouteReceipt(mapLegacyRouteReceipt(legacy, route));
  }
}
