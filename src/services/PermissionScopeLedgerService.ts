/**
 * Temporary forwarder barrel. The implementation moved to
 * src/domain/governance/application/services/PermissionScopeLedgerService.ts
 * (M11.12 governance first-echelon drain); this path keeps every existing
 * importer working until M13 demolishes the forwarder.
 *
 * @deprecated Import from the governance bounded context instead.
 */
export * from '../domain/governance/application/services/PermissionScopeLedgerService.js';
