import * as fs from 'node:fs';
import * as path from 'node:path';
import { KnowledgeGraphStore } from '../../../../../src/domain/memory/infrastructure/graph/KnowledgeGraphStore.js';

describe('KnowledgeGraphStore', () => {
  const testDir = path.join(process.cwd(), '.zavorth', 'test_graph_store');
  let store: KnowledgeGraphStore;

  beforeAll(() => {
    if (fs.existsSync(testDir)) {
      try {
        fs.rmSync(testDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
    store = new KnowledgeGraphStore(testDir);
  });

  afterAll(() => {
    if (fs.existsSync(testDir)) {
      try {
        fs.rmSync(testDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  });

  it('should upsert nodes and persist them across instances', () => {
    const resA = store.upsertNode('auth_module', 'Authentication Module', 'architecture', { layer: 'core' });
    expect(resA.isNew).toBe(true);
    expect(resA.node.id).toBe('auth_module');

    const resB = store.upsertNode('argon2id', 'Argon2id Hashing', 'technology');
    expect(resB.isNew).toBe(true);

    const edge = store.upsertEdge('auth_module', 'argon2id', 'uses');
    expect(edge.isNew).toBe(true);
    expect(edge.edge.relation).toBe('uses');

    // Reload in a new store instance to test disk persistence
    const reloadedStore = new KnowledgeGraphStore(testDir);
    expect(reloadedStore.getNode('auth_module')).toBeDefined();
    expect(reloadedStore.getAllNodes().length).toBe(2);
    expect(reloadedStore.getAllEdges().length).toBe(1);
  });

  it('should increment weights upon subsequent upserts', () => {
    const res1 = store.upsertNode('argon2id', 'Argon2id Hashing', 'technology', {}, undefined, 1);
    expect(res1.isNew).toBe(false);
    expect(res1.node.weight).toBeGreaterThanOrEqual(2);
  });

  it('should partition queryNodes by actorId keeping global and unowned nodes visible', () => {
    store.upsertNode('resident_a_doc', 'Resident A Private Doc', 'concept', {}, undefined, 1, {
      actorId: 'resident-a',
      scope: 'private',
    });
    store.upsertNode('resident_b_doc', 'Resident B Private Doc', 'concept', {}, undefined, 1, {
      actorId: 'resident-b',
      scope: 'private',
    });
    store.upsertNode('house_wide_doc', 'House Wide Doc', 'concept', {}, undefined, 1, {
      actorId: 'resident-a',
      scope: 'global',
    });
    store.upsertNode('unowned_doc', 'Unowned Doc', 'concept');

    const forA = store.queryNodes({ actorId: 'resident-a' }).map((n) => n.id);
    expect(forA).toContain('resident_a_doc');
    expect(forA).toContain('house_wide_doc');
    expect(forA).toContain('unowned_doc');
    expect(forA).not.toContain('resident_b_doc');

    const forB = store.queryNodes({ actorId: 'resident-b' }).map((n) => n.id);
    expect(forB).toContain('resident_b_doc');
    // Global-scope nodes stay visible to the other resident
    expect(forB).toContain('house_wide_doc');
    expect(forB).toContain('unowned_doc');
    expect(forB).not.toContain('resident_a_doc');

    // Unpartitioned query keeps the existing behavior (all nodes returned)
    const all = store.queryNodes({}).map((n) => n.id);
    expect(all).toContain('resident_a_doc');
    expect(all).toContain('resident_b_doc');
  });

  it('exposes the shared actor partition rule used by production read paths', () => {
    const ownedByOther = store.getNode('resident_a_doc');
    expect(ownedByOther).toBeDefined();
    expect(store.isNodeVisibleToActor(ownedByOther!, 'resident-b')).toBe(false);
    expect(store.isNodeVisibleToActor(ownedByOther!, 'resident-a')).toBe(true);
    // Absent actorId keeps every node visible
    expect(store.isNodeVisibleToActor(ownedByOther!, undefined)).toBe(true);
    // Nodes without actorId pass for any caller
    const unowned = store.getNode('unowned_doc');
    expect(store.isNodeVisibleToActor(unowned!, 'resident-b')).toBe(true);
  });
});
