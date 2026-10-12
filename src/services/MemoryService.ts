/**
 * Temporary forwarder barrel. The implementation moved to
 * src/domain/memory/infrastructure/persistence/MemoryService.ts (M11.3
 * monolith drain); this path keeps every existing importer working until
 * M13 demolishes the forwarder.
 *
 * @deprecated Import from the memory bounded context instead.
 */
export * from '../domain/memory/infrastructure/persistence/MemoryService.js';
