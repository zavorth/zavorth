/**
 * Temporary forwarder barrel. The implementation moved to
 * src/domain/security/application/services/PermissionService.ts (M11.10
 * permission hub drain); this path keeps every existing importer working
 * until M13 demolishes the forwarder.
 *
 * @deprecated Import from the security bounded context instead.
 */
export * from '../domain/security/application/services/PermissionService.js';
