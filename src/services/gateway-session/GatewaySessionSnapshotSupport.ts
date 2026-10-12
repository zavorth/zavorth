/**
 * Temporary forwarder barrel. The implementation moved to
 * src/domain/surface/infrastructure/session/GatewaySessionSnapshotSupport.ts
 * (M11.4F gateway session family drain); this path keeps every existing
 * importer working until M13 demolishes the forwarder.
 *
 * @deprecated Import from the surface bounded context instead.
 */
export * from '../../domain/surface/infrastructure/session/GatewaySessionSnapshotSupport.js';
