import {
  matchesMemoryFilter,
  normalizeMemoryQueryOptions,
  resolveMemoryQueryLimit,
  supportsMemoryBackendV2,
  type IMemoryBackend,
  type MemoryRecord,
} from '../../../../../src/domain/memory/domain/ports/IMemoryBackend';
import { asMemoryBackendV2, MemoryBackendCompatAdapter } from '../../../../../src/domain/memory/domain/services/ScopedMemoryBackendAdapter.js';
import { LocalMemoryBackend } from '../../../../../src/domain/memory/infrastructure/persistence/LocalMemoryBackend';
import { Mem0MemoryBackend } from '../../../../../src/domain/memory/infrastructure/persistence/Mem0MemoryBackend';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function sampleRecord(overrides: Partial<MemoryRecord> = {}): MemoryRecord {
  return {
    id: '1',
    userId: 'u1',
    content: 'prefers short answers',
    metadata: {
      category: 'preference',
      key: 'pref_short',
      source: 'local',
      tags: ['ux', 'style'],
    },
    createdAt: '2026-07-01T10:00:00.000Z',
    updatedAt: '2026-07-01T10:00:00.000Z',
    deletedAt: null,
    scopeId: 'scope-record',
    ...overrides,
  };
}

const SCOPE = 'scope-a';

describe('IMemoryBackend scoped contract helpers', () => {
  it('normalizes limit number and options object', () => {
    // v3: every query carries the scopes it may read — never "read everything".
    expect(normalizeMemoryQueryOptions(7)).toEqual({ limit: 7, scopeIds: [] });
    expect(normalizeMemoryQueryOptions({ limit: 3, filter: { category: 'x' }, scopeIds: [SCOPE] })).toEqual({
      limit: 3,
      filter: { category: 'x' },
      scopeIds: [SCOPE],
    });
    expect(normalizeMemoryQueryOptions({ scopeIds: [SCOPE] }).scopeIds).toEqual([SCOPE]);
    expect(normalizeMemoryQueryOptions().scopeIds).toEqual([]);
    expect(resolveMemoryQueryLimit({ scopeIds: [SCOPE] }, 5)).toBe(5);
    expect(resolveMemoryQueryLimit({ scopeIds: [SCOPE], limit: 200 })).toBe(100);
  });

  it('matches filters including soft-delete, tags, and category', () => {
    const active = sampleRecord();
    expect(matchesMemoryFilter(active)).toBe(true);
    expect(matchesMemoryFilter(active, { category: 'preference' })).toBe(true);
    expect(matchesMemoryFilter(active, { category: 'other' })).toBe(false);
    expect(matchesMemoryFilter(active, { tags: ['style'] })).toBe(true);
    expect(matchesMemoryFilter(active, { tags: ['missing'] })).toBe(false);

    const deleted = sampleRecord({ deletedAt: '2026-07-02T00:00:00.000Z' });
    expect(matchesMemoryFilter(deleted)).toBe(false);
    expect(matchesMemoryFilter(deleted, { includeDeleted: true })).toBe(true);
  });

  it('detects structured support', () => {
    expect(supportsMemoryBackendV2(new LocalMemoryBackend())).toBe(true);
    expect(supportsMemoryBackendV2(new Mem0MemoryBackend(''))).toBe(true);
    const v1Only: IMemoryBackend = {
      name: 'stub',
      isAvailable: async () => true,
      addMemory: async () => undefined,
      searchMemory: async () => ['hello'],
    };
    expect(supportsMemoryBackendV2(v1Only)).toBe(false);
  });
});

describe('MemoryBackendCompatAdapter', () => {
  it('lifts a pure v1 backend to structured write/search/soft-delete', async () => {
    const store: string[] = [];
    const v1: IMemoryBackend = {
      name: 'stub-v1',
      isAvailable: async () => true,
      addMemory: async (_userId, content) => {
        store.push(content);
      },
      searchMemory: async (_userId, query, limit = 5) =>
        store.filter((s) => s.includes(query)).slice(0, Number(limit) || 5),
    };

    const v2 = asMemoryBackendV2(v1);
    expect(v2).toBeInstanceOf(MemoryBackendCompatAdapter);

    const record = await v2.addMemoryRecord('u1', 'usuario gosta de cafe', {
      metadata: { category: 'preference', tags: ['food'], key: 'likes_coffee' },
      key: 'likes_coffee',
      scopeId: SCOPE,
    });
    expect(record.metadata.category).toBe('preference');
    expect(record.metadata.tags).toEqual(['food']);
    expect(record.scopeId).toBe(SCOPE);
    expect(store).toContain('usuario gosta de cafe');

    // A backend that cannot honour a scope is refused, never answered without one.
    await expect(v2.searchMemoryRecords('u1', 'cafe', { scopeIds: [SCOPE], limit: 5 })).rejects.toThrow(
      /refusing to return unscoped results/,
    );

    await expect(v2.deleteMemory('u1', 'likes_coffee', { mode: 'soft', scopeId: SCOPE })).resolves.toBe(true);
    const listed = await v2.listMemoryRecords('u1', { filter: { includeDeleted: true }, scopeIds: [SCOPE] });
    expect(listed.some((r) => r.deletedAt)).toBe(true);

    await expect(v2.restoreMemory('u1', 'likes_coffee', SCOPE)).resolves.toBe(true);
    const restored = await v2.getMemoryRecord('u1', 'likes_coffee', SCOPE);
    expect(restored?.deletedAt).toBeNull();
  });

  it('returns native backend when already full scoped', () => {
    const local = new LocalMemoryBackend();
    expect(asMemoryBackendV2(local)).toBe(local);
    const mem0 = new Mem0MemoryBackend('');
    expect(asMemoryBackendV2(mem0)).toBe(mem0);
  });
});

describe('LocalMemoryBackend scoped (mocked MemoryService)', () => {
  it('writes metadata, soft-deletes, and filters by category/tags', async () => {
    const rows = new Map<string, Record<string, unknown>>();
    const memoryService = {
      remember: jest.fn(async (
        userId: string,
        key: string,
        value: string,
        category: string,
        options?: { scopeId?: string; metadata?: Record<string, unknown> },
      ) => {
        rows.set(`${userId}:${key}`, {
          id: rows.size + 1,
          user_id: userId,
          key,
          value,
          category,
          created_at: '2026-07-01T00:00:00.000Z',
          updated_at: '2026-07-01T00:00:00.000Z',
          deleted_at: null,
          scope_id: options?.scopeId,
          metadata_json: options?.metadata ? JSON.stringify(options.metadata) : null,
        });
      }),
      getByKey: jest.fn(async (userId: string, key: string, scopeId: string, opts?: { includeDeleted?: boolean }) => {
        const row = rows.get(`${userId}:${key}`);
        if (!row) return null;
        if (row.scope_id && row.scope_id !== scopeId) return null;
        if (!opts?.includeDeleted && row.deleted_at) return null;
        return row;
      }),
      listRelevant: jest.fn(async (userId: string) =>
        [...rows.values()].filter((r) => r.user_id === userId && !r.deleted_at),
      ),
      listAll: jest.fn(async (userId: string, opts?: { includeDeleted?: boolean }) =>
        [...rows.values()].filter(
          (r) => r.user_id === userId && (opts?.includeDeleted || !r.deleted_at),
        ),
      ),
      softDelete: jest.fn(async (userId: string, key: string, scopeId?: string) => {
        const row = rows.get(`${userId}:${key}`);
        if (!row || row.deleted_at) return false;
        row.deleted_at = '2026-07-02T00:00:00.000Z';
        row.soft_deleted_scope = scopeId;
        return true;
      }),
      hardDelete: jest.fn(async (userId: string, key: string, scopeId?: string) =>
        rows.delete(`${userId}:${key}`),
      ),
      restore: jest.fn(async (userId: string, key: string, scopeId?: string) => {
        const row = rows.get(`${userId}:${key}`);
        if (!row?.deleted_at || (row.scope_id && row.scope_id !== scopeId)) return false;
        row.deleted_at = null;
        return true;
      }),
      parseMetadata: (entry: Record<string, unknown>) => {
        try {
          return entry.metadata_json ? JSON.parse(String(entry.metadata_json)) : {};
        } catch {
          return {};
        }
      },
    };

    const backend = new LocalMemoryBackend(asPartial(memoryService));
    expect(backend.contractVersion).toBe(3);

    const record = await backend.addMemoryRecord('u1', 'respostas curtas', {
      key: 'pref_short',
      metadata: { category: 'preference', tags: ['style'], source: 'test' },
      scopeId: SCOPE,
    });
    expect(record.metadata.tags).toEqual(['style']);
    expect(record.scopeId).toBe(SCOPE);
    expect(memoryService.remember).toHaveBeenCalled();

    const hits = await backend.searchMemoryRecords('u1', 'curtas', {
      limit: 5,
      filter: { category: 'preference', tags: ['style'] },
      scopeIds: [SCOPE],
    });
    expect(hits).toHaveLength(1);
    expect(hits[0].content).toContain('preference');

    await expect(
      backend.deleteMemory('u1', 'pref_short', { mode: 'soft', scopeId: SCOPE }),
    ).resolves.toBe(true);
    expect(memoryService.softDelete).toHaveBeenCalledWith('u1', 'pref_short', SCOPE);

    const active = await backend.listMemoryRecords('u1', { scopeIds: [SCOPE] });
    expect(active).toHaveLength(0);

    const withDeleted = await backend.listMemoryRecords('u1', {
      filter: { includeDeleted: true },
      scopeIds: [SCOPE],
    });
    expect(withDeleted).toHaveLength(1);
    expect(withDeleted[0].deletedAt).toBeTruthy();

    await expect(backend.restoreMemory('u1', 'pref_short', SCOPE)).resolves.toBe(true);
  });
});

describe('Mem0MemoryBackend scoped', () => {
  it('forwards metadata and soft-deletes in local index', async () => {
    const add = jest.fn().mockResolvedValue({ id: 'remote-1' });
    const search = jest.fn().mockResolvedValue([
      { id: 'remote-1', memory: 'usuario prefere respostas curtas', score: 0.9, metadata: { scope_id: SCOPE } },
    ]);
    const importer = jest.fn().mockResolvedValue({
      MemoryClient: class {
        public add = add;
        public search = search;
      },
    });
    const backend = new Mem0MemoryBackend('mem0-test-key', asPartial(importer));

    const record = await backend.addMemoryRecord('u1', 'usuario prefere respostas curtas', {
      metadata: { category: 'preference', tags: ['style'] },
      scopeId: SCOPE,
    });
    expect(record.id).toBe('remote-1');
    expect(add).toHaveBeenCalledWith(
      'usuario prefere respostas curtas',
      expect.objectContaining({
        user_id: 'u1',
        metadata: expect.objectContaining({ category: 'preference' }),
      }),
    );

    const hits = await backend.searchMemoryRecords('u1', 'respostas', { limit: 5, scopeIds: [SCOPE] });
    expect(hits[0].content).toContain('respostas curtas');

    await backend.deleteMemory('u1', 'remote-1', { mode: 'soft', scopeId: SCOPE });
    const after = await backend.searchMemoryRecords('u1', 'respostas', { limit: 5, scopeIds: [SCOPE] });
    expect(after).toHaveLength(0);
  });
});
