/**
 * Temporary forwarder barrel. The implementation moved to
 * src/domain/surface/application/services/session/SessionContinuityService.ts
 * (M11.4D session lifecycle drain); this path keeps every existing importer
 * working until M13 demolishes the forwarder.
 *
 * @deprecated Import from the surface bounded context instead.
 */
export * from '../domain/surface/application/services/session/SessionContinuityService.js';
