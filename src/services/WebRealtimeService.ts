/**
 * Temporary forwarder barrel. The implementation moved to
 * src/domain/surface/infrastructure/session/WebRealtimeService.ts (M11.4F
 * surface final slice: realtime session hub drain); this path keeps every
 * existing importer working until M13 demolishes the forwarder.
 *
 * @deprecated Import from the surface bounded context instead.
 */
export * from '../domain/surface/infrastructure/session/WebRealtimeService.js';
