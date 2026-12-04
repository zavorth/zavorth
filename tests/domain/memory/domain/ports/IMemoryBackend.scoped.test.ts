import {
  matchesMemoryFilter,
  normalizeMemoryQueryOptions,
  resolveMemoryQueryLimit,
  supportsScopedMemoryBackend,
  type IMemoryBackend,
  type MemoryRecord,
} from '../../../../../src/domain/memory/domain/ports/IMemoryBackend';
import {
  asScopedMemoryBackend,
  ScopedMemoryBackendAdapter,
} from '../../../../../src/domain/memory/domain/services/ScopedMemoryBackendAdapter';
import { LocalMemoryBackend } from '../../../../../src/domain/memory/infrastructure/persistence/LocalMemoryBackend';
import { Mem0MemoryBackend } from '../../../../../src/domain/memory/infrastructure/persistence/Mem0MemoryBackend';
import { createMemoryCitation } from '../../../../../src/domain/memory/domain/MemoryCitation.js';

const CITATION = createMemoryCitation({
  origin: 'owner',
  eventIds: ['test-event'],
  references: ['test:memory'],
});

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

/** Every memory of this suite belongs to the same scope. */
const SCOPE_ID = 'project:backend-contract-test/proj-api@anchor';
const SCOPE_IDS = [SCOPE_ID];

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
    scopeId: SCOPE_ID,
    ...overrides,
  };
}

describe('IMemoryBackend scoped contract helpers', () => {
  it('normalizes limit number and options object', () => {
    expect(normalizeMemoryQueryOptions(7)).toEqual({ limit: 7, scopeIds: [] });
    expect(normalizeMemoryQueryOptions({ limit: 3, filter: { category: 'x' } })).toEqual({
      limit: 3,
      filter: { category: 'x' },
      scopeIds: [],
    });
    expect(normalizeMemoryQueryOptions({ scopeIds: [SCOPE_ID] }).scopeIds).toEqual([SCOPE_ID]);
    expect(normalizeMemoryQueryOptions().scopeIds).toEqual([]);
    expect(resolveMemoryQueryLimit({ scopeIds: [SCOPE_ID] }, 5)).toBe(5);
    expect(resolveMemoryQueryLimit({ scopeIds: [SCOPE_ID], limit: 200 })).toBe(100);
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

  it('detects scoped support', () => {
    expect(supportsScopedMemoryBackend(new LocalMemoryBackend())).toBe(true);
    expect(supportsScopedMemoryBackend(new Mem0MemoryBackend(''))).toBe(true);
    const v1Only: IMemoryBackend = {
      name: 'stub',
      isAvailable: async () => true,
      addMemory: async () => undefined,
      searchMemory: async () => ['hello'],
    };
    expect(supportsScopedMemoryBackend(v1Only)).toBe(false);
  });
});

describe('ScopedMemoryBackendAdapter', () => {
  it('lifts a pure v1 backend to a scoped write surface', async () => {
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

    const scoped = asScopedMemoryBackend(v1);
    expect(scoped).toBeInstanceOf(ScopedMemoryBackendAdapter);

    const record = await scoped.addMemoryRecord('u1', 'usuario gosta de cafe', {
      metadata: { category: 'preference', tags: ['food'], key: 'likes_coffee' },
      key: 'likes_coffee',
      scopeId: SCOPE_ID,
      citation: CITATION,
    });
    expect(record.metadata.category).toBe('preference');
    expect(record.metadata.tags).toEqual(['food']);
    expect(record.scopeId).toBe(SCOPE_ID);
    expect(store).toContain('usuario gosta de cafe');

    // A v1 backend cannot isolate a search by scope, so the read is refused
    // instead of returning the memory of every project.
    await expect(scoped.searchMemoryRecords('u1', 'cafe', { limit: 5, scopeIds: SCOPE_IDS }))
      .rejects.toThrow(/scope/i);

    const listed = await scoped.listMemoryRecords('u1', { scopeIds: SCOPE_IDS });
    expect(listed.map((r) => r.id)).toContain('likes_coffee');
  });

  it('refuses to list a record of another scope', async () => {
    const v1: IMemoryBackend = {
      name: 'stub-v1',
      isAvailable: async () => true,
      addMemory: async () => undefined,
      searchMemory: async () => ['hello'],
    };

    const scoped = asScopedMemoryBackend(v1);
    await scoped.addMemoryRecord('u1', 'usuario gosta de cafe', {
      key: 'likes_coffee',
      scopeId: SCOPE_ID,
      citation: CITATION,
    });

    const foreign = await scoped.listMemoryRecords('u1', {
      scopeIds: ['project:backend-contract-test/proj-web@anchor'],
    });
    expect(foreign).toHaveLength(0);
  });

  it('returns native backend when already fully scoped', () => {
    const local = new LocalMemoryBackend();
    expect(asScopedMemoryBackend(local)).toBe(local);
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
          scope_id: options?.scopeId || SCOPE_ID,
          scope_identity: options?.scopeId || SCOPE_ID,
          scope_label: options?.scopeId || SCOPE_ID,
          metadata_json: options?.metadata ? JSON.stringify(options.metadata) : null,
        });
      }),
      getByKey: jest.fn(async (userId: string, key: string, scopeId: string, opts?: { includeDeleted?: boolean }) => {
        const row = rows.get(`${userId}:${key}`);
        if (!row) return null;
        if (row.scope_id !== scopeId) return null;
        if (!opts?.includeDeleted && row.deleted_at) return null;
        return row;
      }),
      listRelevant: jest.fn(async () =>
        [...rows.values()].filter((r) => !r.deleted_at),
      ),
      listAll: jest.fn(async (_userId: string, options?: { includeDeleted?: boolean }) =>
        [...rows.values()].filter((r) => options?.includeDeleted || !r.deleted_at),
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
      scopeId: SCOPE_ID,
      metadata: { category: 'preference', tags: ['style'], source: 'test' },
      citation: CITATION,
    });
    expect(record.metadata.tags).toEqual(['style']);
    expect(record.scopeId).toBe(SCOPE_ID);
    expect(memoryService.remember).toHaveBeenCalled();

    const hits = await backend.searchMemoryRecords('u1', 'curtas', {
      limit: 5,
      scopeIds: SCOPE_IDS,
      filter: { category: 'preference', tags: ['style'] },
    });
    expect(hits).toHaveLength(1);
    expect(hits[0].content).toContain('preference');

    await expect(backend.deleteMemory('u1', 'pref_short', { mode: 'soft', scopeId: SCOPE_ID }))
      .resolves.toBe(true);
    expect(memoryService.softDelete).toHaveBeenCalledWith('u1', 'pref_short', SCOPE_ID);

    const active = await backend.listMemoryRecords('u1', { scopeIds: SCOPE_IDS });
    expect(active).toHaveLength(0);

    const withDeleted = await backend.listMemoryRecords('u1', {
      scopeIds: SCOPE_IDS,
      filter: { includeDeleted: true },
    });
    expect(withDeleted).toHaveLength(1);
    expect(withDeleted[0].deletedAt).toBeTruthy();

    await expect(backend.restoreMemory('u1', 'pref_short', SCOPE_ID)).resolves.toBe(true);
  });
});

describe('Mem0MemoryBackend scoped', () => {
  it('forwards metadata with the scope and soft-deletes in local index', async () => {
    const add = jest.fn().mockResolvedValue({ id: 'remote-1' });
    const search = jest.fn().mockResolvedValue([
      { id: 'remote-1', memory: 'usuario prefere respostas curtas', score: 0.9, metadata: { scope_id: SCOPE_ID } },
    ]);
    const importer = jest.fn().mockResolvedValue({
      MemoryClient: class {
        public add = add;
        public search = search;
      },
    });
    const backend = new Mem0MemoryBackend('mem0-test-key', asPartial(importer));

    const record = await backend.addMemoryRecord('u1', 'usuario prefere respostas curtas', {
      scopeId: SCOPE_ID,
      metadata: { category: 'preference', tags: ['style'] },
      citation: CITATION,
    });
    expect(record.id).toBe('remote-1');
    expect(record.scopeId).toBe(SCOPE_ID);
    expect(add).toHaveBeenCalledWith(
      'usuario prefere respostas curtas',
      expect.objectContaining({
        user_id: 'u1',
        metadata: expect.objectContaining({ category: 'preference', scope_id: SCOPE_ID }),
      }),
    );

    const hits = await backend.searchMemoryRecords('u1', 'respostas', { limit: 5, scopeIds: SCOPE_IDS });
    expect(hits[0].content).toContain('respostas curtas');

    await backend.deleteMemory('u1', 'remote-1', { mode: 'soft', scopeId: SCOPE_ID });
    const after = await backend.searchMemoryRecords('u1', 'respostas', { limit: 5, scopeIds: SCOPE_IDS });
    expect(after).toHaveLength(0);
  });

  it('hides a remote record whose scope cannot be proven', async () => {
    const add = jest.fn().mockResolvedValue({ id: 'remote-2' });
    const search = jest.fn().mockResolvedValue([
      { id: 'remote-2', memory: 'sem escopo', score: 0.9 },
    ]);
    const importer = jest.fn().mockResolvedValue({
      MemoryClient: class {
        public add = add;
        public search = search;
      },
    });
    const backend = new Mem0MemoryBackend('mem0-test-key', asPartial(importer));

    const hits = await backend.searchMemoryRecords('u1', 'sem escopo', { limit: 5, scopeIds: SCOPE_IDS });

    expect(hits).toHaveLength(0);
  });
});
