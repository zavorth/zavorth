/**
 * Temporary forwarder barrel. The implementation moved to
 * src/bootstrap/DomainRegistry.ts (M9 composition-root extraction);
 * this path keeps every existing importer working until M13 demolishes
 * the forwarder.
 */
export * from '../bootstrap/DomainRegistry.js';
