import {
  matchesMemoryFilter,
  normalizeMemoryQueryOptions,
  resolveMemoryQueryLimit,
  type IMemoryBackend,
  type MemoryDeleteOptions,
  type MemoryHit,
  type MemoryMetadata,
  type MemoryQueryOptions,
  type MemoryRecord,
  type MemoryWriteOptions,
} from '../../domain/ports/IMemoryBackend.js';
import { validateMemoryCitation } from '../../domain/MemoryCitation.js';
import { secrets } from '@zavorth/config/credentials';
import { logger } from '../../../../logger.js';

type Mem0Entity = {
  id?: string;
  memory_id?: string;
  memory?: string;
  content?: string;
  score?: number;
  metadata?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
};

type Mem0ClientLike = {
  add(
    content: string,
    params?: { user_id?: string; metadata?: Record<string, unknown>; [key: string]: unknown },
  ): Promise<Mem0Entity | Mem0Entity[]>;
  search(
    query: string,
    params?: { user_id?: string; limit?: number; [key: string]: unknown },
  ): Promise<Mem0Entity[]>;
  delete?(memoryId: string): Promise<void>;
  update?(memoryId: string, params?: Record<string, unknown>): Promise<void>;
};

type Mem0Module = {
  MemoryClient: new (config?: { apiKey?: string; user_id?: string }) => Mem0ClientLike;
};

type ModuleImporter = () => Promise<Mem0Module>;

/**
 * Mem0 remote backend.
 * Declares contractVersion 3: every memory carries the scope it belongs to,
 * and a memory whose scope is unknown is never returned — an unattributed
 * remote record cannot be proven to belong to the caller's scope, so it stays
 * invisible instead of leaking into another project.
 */
export class Mem0MemoryBackend implements IMemoryBackend {
  public readonly name = 'mem0';
  public readonly contractVersion = 3 as const;

  private client: Mem0ClientLike | null = null;
  private availabilityChecked = false;
  private available = false;
  /** Local index for structured v2 ops when Mem0 returns limited fields. */
  private readonly localIndex = new Map<string, MemoryRecord>();
  private readonly softDeleted = new Set<string>();

  constructor(
    private readonly apiKey: string = secrets.get('MEM0_API_KEY') || '',
    private readonly importer: ModuleImporter = async () => {
      const moduleName = 'mem0ai';
      return import(moduleName) as Promise<Mem0Module>;
    },
  ) {}

  public async isAvailable(): Promise<boolean> {
    if (this.availabilityChecked) {
      return this.available;
    }

    this.availabilityChecked = true;

    if (!this.apiKey) {
      this.available = false;
      return false;
    }

    try {
      const module = await this.importer();
      this.client = new module.MemoryClient({ apiKey: this.apiKey });
      this.available = true;
      return true;
    } catch (error: unknown) {
      this.client = null;
      this.available = false;
      return false;
    }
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
    // Fail closed before the remote call: a memory that reaches Mem0 without
    // evidence cannot be audited from the remote store alone.
    const citation = validateMemoryCitation(options?.citation);
    if (!(await this.isAvailable()) || !this.client) {
      throw new Error('Mem0 unavailable in this runtime.');
    }

    const text = String(content || '').trim();
    const meta: MemoryMetadata = {
      ...(options?.metadata || {}),
      key: options?.key || options?.metadata?.key,
      source: options?.metadata?.source || 'mem0',
      category: options?.metadata?.category || 'general',
      scope_id: options.scopeId,
      ...(options.scopeIdentity ? { scope_identity: options.scopeIdentity } : {}),
      ...(options.scopeLabel ? { scope_label: options.scopeLabel } : {}),
      citation_origin: citation.origin,
      citation_event_ids: citation.eventIds,
      citation_references: citation.references,
    };

    const result = await this.client.add(text, {
      user_id: userId,
      metadata: meta as Record<string, unknown>,
    });

    const entity = Array.isArray(result) ? result[0] : result;
    const now = new Date().toISOString();
    const remoteId = String(
      entity?.id
      || entity?.memory_id
      || options?.id
      || meta.key
      || `mem0_${Date.now()}`,
    );
    const record: MemoryRecord = {
      id: remoteId,
      userId,
      content: text,
      metadata: { ...meta, key: meta.key || remoteId },
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      scopeId: options.scopeId,
    };
    this.indexRecord(record);
    this.softDeleted.delete(scopeKey(userId, options.scopeId, remoteId));
    return record;
  }

  public async searchMemoryRecords(
    userId: string,
    query: string,
    options: MemoryQueryOptions,
  ): Promise<MemoryHit[]> {
    if (!(await this.isAvailable()) || !this.client) {
      throw new Error('Mem0 unavailable in this runtime.');
    }

    const opts = options || { scopeIds: [] };
    const limit = resolveMemoryQueryLimit(opts, 5);
    const allowedScopes = new Set(opts.scopeIds ?? []);
    const results = await this.client.search(query, { user_id: userId, limit });
    const hits: MemoryHit[] = [];

    for (const entry of results || []) {
      const content = String(entry?.memory || entry?.content || '').trim();
      if (!content) continue;
      const id = String(entry?.id || entry?.memory_id || `mem0_${hashLite(content)}`);
      if (this.softDeleted.has(scopeKey(userId, scopeOf(entry, id, userId), id))) continue;

      const indexed = this.localIndex.get(scopeKey(userId, scopeOf(entry, id, userId), id));
      const record: MemoryRecord = indexed || {
        id,
        userId,
        content,
        metadata: {
          category: 'general',
          source: 'mem0',
          key: id,
          ...(entry?.metadata && typeof entry.metadata === 'object' ? entry.metadata : {}),
        },
        createdAt: String(entry?.created_at || new Date().toISOString()),
        updatedAt: String(entry?.updated_at || entry?.created_at || new Date().toISOString()),
        deletedAt: null,
        scopeId: scopeOf(entry, id, userId),
      };

      // A record whose scope cannot be proven to belong to the caller stays
      // invisible: an unattributed memory is exactly the leak this layer removes.
      if (!allowedScopes.has(record.scopeId)) continue;
      if (!matchesMemoryFilter(record, opts.filter)) continue;
      hits.push({
        content,
        record,
        score: typeof entry?.score === 'number' ? entry.score : 1,
      });
      if (hits.length >= limit) break;
    }

    return hits;
  }

  public async listMemoryRecords(
    userId: string,
    options: MemoryQueryOptions,
  ): Promise<MemoryRecord[]> {
    const opts = options || { scopeIds: [] };
    const limit = resolveMemoryQueryLimit(opts, 50);
    const allowedScopes = new Set(opts.scopeIds ?? []);
    return [...this.localIndex.values()]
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
    return this.localIndex.get(scopeKey(userId, scopeId, idOrKey)) || null;
  }

  public async deleteMemory(
    userId: string,
    idOrKey: string,
    options: MemoryDeleteOptions,
  ): Promise<boolean> {
    const mode = options?.mode || 'soft';
    const key = scopeKey(userId, options.scopeId, idOrKey);
    const record = this.localIndex.get(key);

    if (mode === 'hard') {
      if (this.client && typeof this.client.delete === 'function' && record) {
        try {
          await this.client.delete(record.id);
        } catch (error) { logger.debug('best-effort remote', error); }
      }
      this.localIndex.delete(key);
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
      this.localIndex.set(key, next);
      return true;
    }
    this.softDeleted.add(key);
    return true;
  }

  public async restoreMemory(
    userId: string,
    idOrKey: string,
    scopeId: string,
  ): Promise<boolean> {
    const key = scopeKey(userId, scopeId, idOrKey);
    this.softDeleted.delete(key);
    const record = this.localIndex.get(key);
    if (!record) return false;
    this.localIndex.set(key, {
      ...record,
      deletedAt: null,
      updatedAt: new Date().toISOString(),
    });
    return true;
  }

  private indexRecord(record: MemoryRecord): void {
    this.localIndex.set(scopeKey(record.userId, record.scopeId, record.id), record);
    if (record.metadata.key) {
      this.localIndex.set(scopeKey(record.userId, record.scopeId, String(record.metadata.key)), record);
    }
  }
}

/** Scope recorded on the remote entity, when it carries one. */
function scopeOf(entry: Mem0Entity, id: string, userId: string): string {
  const metadata = entry?.metadata;
  const remoteScope = metadata && typeof metadata === 'object' ? metadata.scope_id : undefined;
  const scope = typeof remoteScope === 'string' ? remoteScope.trim() : '';
  // Without a recorded scope the record cannot be attributed to anyone, so it
  // is keyed under an unowned scope that no caller can ever read.
  return scope || `unscoped:${userId}:${id}`;
}

function scopeKey(userId: string, scopeId: string, idOrKey: string): string {
  return `${userId}::${String(scopeId || '').trim()}::${String(idOrKey || '').trim().toLowerCase()}`;
}

function hashLite(value: string): string {
  let h = 0;
  for (let i = 0; i < value.length; i += 1) {
    h = ((h << 5) - h + value.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(36);
}
