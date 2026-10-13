/**
 * Temporary forwarder barrel. The implementation moved to
 * src/domain/security/infrastructure/mutation/ZavorthMutationPlaneService.ts
 * (M11.10 mutation plane drain); this path keeps every existing importer
 * working until M13 demolishes the forwarder.
 *
 * @deprecated Import from the security bounded context instead.
 */
export * from '../domain/security/infrastructure/mutation/ZavorthMutationPlaneService.js';
