/**
 * Temporary forwarder barrel. The implementation moved to
 * src/domain/surface/infrastructure/adapters/ChatStreamRuntimeBridgeService.ts
 * (M11.4 surface and sessions drain); this path keeps every existing
 * importer working until M13 demolishes the forwarder.
 *
 * @deprecated Import from the surface bounded context instead.
 */
export * from '../domain/surface/infrastructure/adapters/ChatStreamRuntimeBridgeService.js';
