/**
 * Shared KnowledgeGraphStore access for the memory bounded context.
 *
 * `KnowledgeGraphStore` persists through whole-graph JSON dumps built from an
 * in-memory snapshot that is loaded from disk only once per instance, so two
 * parallel instances over the same storageDir would silently overwrite each
 * other's writes (last full dump wins). This module-level cache therefore
 * guarantees exactly ONE store instance per resolved directory per process.
 */

import * as path from 'node:path';
import { KnowledgeGraphStore } from './KnowledgeGraphStore.js';

const instancesByStorageDir = new Map<string, KnowledgeGraphStore>();

/**
 * Returns the process-wide shared `KnowledgeGraphStore` instance for the given
 * storage directory, creating it on first access. Subsequent callers for the
 * same directory always receive the same instance.
 */
export function getSharedKnowledgeGraphStore(storageDir: string): KnowledgeGraphStore {
  const cacheKey = path.resolve(storageDir);
  let instance = instancesByStorageDir.get(cacheKey);
  if (!instance) {
    instance = new KnowledgeGraphStore(cacheKey);
    instancesByStorageDir.set(cacheKey, instance);
  }
  return instance;
}
