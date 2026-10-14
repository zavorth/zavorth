/**
 * Operational state-db factory wiring (autonomy sub-module).
 *
 * Encapsulates the construction of the operational state db used by the
 * autonomy routine worker so the autonomy bootstrap stays within the
 * composition-root import ceiling.
 */

import { ZavorthOperationalStateDbService } from '../services/ZavorthOperationalStateDbService.js';

/** Builds the operational state db used to persist routine receipts and events. */
export function createOperationalStateDbFactory() {
  return (runtime: ConstructorParameters<typeof ZavorthOperationalStateDbService>[0]): ZavorthOperationalStateDbService =>
    new ZavorthOperationalStateDbService(runtime);
}
