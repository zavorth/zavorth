/**
 * Adapters that lift any IMemoryBackend into the full scoped surface.
 *
 * Scope is not a feature a backend may skip: a read without a scope would
 * return every project of the user. So the adapter fills in what it can prove
 * (writes, overlay lookups) and refuses what it cannot (a scope-less remote
 * search), instead of silently returning unscoped results.
 */

import {
  matchesMemoryFilter,
  normalizeMemoryQueryOptions,
  resolveMemoryQueryLimit,
  type IMemoryBackend,
  type MemoryDeleteOptions,
  type MemoryHit,
  type MemoryQueryOptions,
  type MemoryRecord,
  type MemoryWriteOptions,
} from '../ports/IMemoryBackend.js';

export type IScopedMemoryBackend = IMemoryBackend & {
  readonly contractVersion: 3;
  addMemoryRecord(
    userId: string,
    content: string,
    options: MemoryWriteOptions,
  ): Promise<MemoryRecord>;
  searchMemoryRecords(
    userId: string,
    query: string,
    options: MemoryQueryOptions,
  ): Promise<MemoryHit[]>;
  listMemoryRecords(
    userId: string,
    options: MemoryQueryOptions,
  ): Promise<MemoryRecord[]>;
  getMemoryRecord(
    userId: string,
    idOrKey: string,
    scopeId: string,
  ): Promise<MemoryRecord | null>;
  deleteMemory(
    userId: string,
    idOrKey: string,
    options: MemoryDeleteOptions,
  ): Promise<boolean>;
  restoreMemory(
    userId: string,
    idOrKey: string,
    scopeId: string,
  ): Promise<boolean>;
};

/**
 * Lift any IMemoryBackend to the full scoped API.
 * Prefer native methods when present; synthesize the rest from v1.
 */
export function asScopedMemoryBackend(backend: IMemoryBackend): IScopedMemoryBackend {
  if (isFullScopedBackend(backend)) {
    return backend;
  }
  return new ScopedMemoryBackendAdapter(backend);
}

function isFullScopedBackend(backend: IMemoryBackend): backend is IScopedMemoryBackend {
  return (
    backend.contractVersion === 3
    && typeof backend.addMemoryRecord === 'function'
    && typeof backend.searchMemoryRecords === 'function'
    && typeof backend.listMemoryRecords === 'function'
    && typeof backend.getMemoryRecord === 'function'
    && typeof backend.deleteMemory === 'function'
    && typeof backend.restoreMemory === 'function'
  );
}

/**
 * Adapter: backend without the full scoped surface, with an in-memory
 * overlay for soft-delete and for records the backend cannot return.
 */
export class ScopedMemoryBackendAdapter implements IScopedMemoryBackend {
  public readonly contractVersion = 3 as const;
  public readonly name: string;

  /** Overlay for soft-deleted ids when native delete is missing. */
  private readonly softDeleted = new Set<string>();
  /** Overlay records synthesized from writes (best-effort). */
  private readonly overlay = new Map<string, MemoryRecord>();

  constructor(private readonly inner: IMemoryBackend) {
    this.name = `${inner.name}+scoped-adapter`;
  }

  public getInner(): IMemoryBackend {
    return this.inner;
  }

  public async isAvailable(): Promise<boolean> {
    return this.inner.isAvailable();
  }

  public async addMemory(
    userId: string,
    content: string,
    options: MemoryWriteOptions,
  ): Promise<void> {
    await this.addMemoryRecord(userId, content, options);
  }

  public async searchMemory(
    userId: string,
    query: string,
    limitOrOptions?: number | MemoryQueryOptions,
  ): Promise<string[]> {
    const hits = await this.searchMemoryRecords(
      userId,
      query,
      normalizeMemoryQueryOptions(limitOrOptions),
    );
    return hits.map((hit) => hit.content);
  }

  public async addMemoryRecord(
    userId: string,
    content: string,
    options: MemoryWriteOptions,
  ): Promise<MemoryRecord> {
    if (typeof this.inner.addMemoryRecord === 'function') {
      const record = await this.inner.addMemoryRecord(userId, content, options);
      this.overlay.set(scopeKey(userId, record.scopeId, record.id), record);
      if (record.metadata.key) {
        this.overlay.set(scopeKey(userId, record.scopeId, record.metadata.key), record);
      }
      this.softDeleted.delete(scopeKey(userId, record.scopeId, record.id));
      return record;
    }

    await this.inner.addMemory(userId, content, options);
    const now = new Date().toISOString();
    const key = String(options?.key || options?.metadata?.key || `mem_${Date.now()}`).trim();
    const id = String(options?.id || key).trim();
    const record: MemoryRecord = {
      id,
      userId,
      content: String(content || '').trim(),
      metadata: {
        ...(options?.metadata || {}),
        key,
        category: options?.metadata?.category || 'general',
        source: options?.metadata?.source || this.inner.name,
      },
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      scopeId: options.scopeId,
    };
    this.overlay.set(scopeKey(userId, options.scopeId, id), record);
    this.overlay.set(scopeKey(userId, options.scopeId, key), record);
    this.softDeleted.delete(scopeKey(userId, options.scopeId, id));
    return record;
  }

  public async searchMemoryRecords(
    userId: string,
    query: string,
    options: MemoryQueryOptions,
  ): Promise<MemoryHit[]> {
    if (typeof this.inner.searchMemoryRecords === 'function') {
      return this.inner.searchMemoryRecords(userId, query, options);
    }

    // The inner backend cannot search with a scope. Returning its unscoped
    // results would leak one project into another, so the search is refused.
    throw new Error(
      `Memory backend "${this.inner.name}" cannot search with scope isolation; refusing to return unscoped results.`,
    );
  }

  public async listMemoryRecords(
    userId: string,
    options: MemoryQueryOptions,
  ): Promise<MemoryRecord[]> {
    if (typeof this.inner.listMemoryRecords === 'function') {
      return this.inner.listMemoryRecords(userId, options);
    }

    const opts = options || { scopeIds: [] };
    const limit = resolveMemoryQueryLimit(opts, 50);
    const allowedScopes = new Set(opts.scopeIds ?? []);
    return [...this.overlay.values()]
      .filter((r) => r.userId === userId)
      .filter((r) => allowedScopes.has(r.scopeId))
      .filter((r) => matchesMemoryFilter(r, opts.filter))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, limit);
  }

  public async getMemoryRecord(
    userId: string,
    idOrKey: string,
    scopeId: string,
  ): Promise<MemoryRecord | null> {
    if (typeof this.inner.getMemoryRecord === 'function') {
      return this.inner.getMemoryRecord(userId, idOrKey, scopeId);
    }
    return this.overlay.get(scopeKey(userId, scopeId, idOrKey)) || null;
  }

  public async deleteMemory(
    userId: string,
    idOrKey: string,
    options: MemoryDeleteOptions,
  ): Promise<boolean> {
    if (typeof this.inner.deleteMemory === 'function') {
      return this.inner.deleteMemory(userId, idOrKey, options);
    }

    const mode = options?.mode || 'soft';
    const key = scopeKey(userId, options.scopeId, idOrKey);
    const record = this.overlay.get(key);

    if (mode === 'hard') {
      this.overlay.delete(key);
      if (record?.metadata.key) {
        this.overlay.delete(scopeKey(userId, options.scopeId, String(record.metadata.key)));
      }
      this.softDeleted.delete(key);
      return Boolean(record);
    }

    this.softDeleted.add(key);
    if (record) {
      const next: MemoryRecord = {
        ...record,
        deletedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.overlay.set(key, next);
      if (record.metadata.key) {
        this.overlay.set(scopeKey(userId, options.scopeId, String(record.metadata.key)), next);
      }
      return true;
    }
    // Mark unknown keys so search overlay can hide synthesized matches later
    this.softDeleted.add(key);
    return true;
  }

  public async restoreMemory(
    userId: string,
    idOrKey: string,
    scopeId: string,
  ): Promise<boolean> {
    if (typeof this.inner.restoreMemory === 'function') {
      return this.inner.restoreMemory(userId, idOrKey, scopeId);
    }

    const key = scopeKey(userId, scopeId, idOrKey);
    this.softDeleted.delete(key);
    const record = this.overlay.get(key);
    if (!record) return false;
    const next: MemoryRecord = {
      ...record,
      deletedAt: null,
      updatedAt: new Date().toISOString(),
    };
    this.overlay.set(key, next);
    if (record.metadata.key) {
      this.overlay.set(scopeKey(userId, scopeId, String(record.metadata.key)), next);
    }
    return true;
  }

  private isSoftDeleted(userId: string, record: MemoryRecord): boolean {
    if (record.deletedAt) return true;
    return this.softDeleted.has(scopeKey(userId, record.scopeId, record.id))
      || this.softDeleted.has(scopeKey(userId, record.scopeId, String(record.metadata.key || '')));
  }
}

function scopeKey(userId: string, scopeId: string, idOrKey: string): string {
  return `${userId}::${String(scopeId || '').trim()}::${String(idOrKey || '').trim().toLowerCase()}`;
}
