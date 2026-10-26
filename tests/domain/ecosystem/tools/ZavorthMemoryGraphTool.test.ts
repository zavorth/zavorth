import * as fs from 'node:fs';
import * as path from 'node:path';
import { ZavorthMemoryGraphTool } from '../../../../src/domain/ecosystem/tools/ZavorthMemoryGraphTool.js';
import { KnowledgeGraphStore } from '../../../../src/domain/memory/infrastructure/graph/KnowledgeGraphStore.js';

describe('ZavorthMemoryGraphTool', () => {
  const testDir = path.join(process.cwd(), '.zavorth', 'test_tool_graph');

  beforeAll(() => {
    if (!fs.existsSync(testDir)) {
      fs.mkdirSync(testDir, { recursive: true });
    }
    const store = new KnowledgeGraphStore(testDir);
    (ZavorthMemoryGraphTool as unknown as { globalStore: import('../../../../src/domain/memory/infrastructure/graph/KnowledgeGraphStore.ts').KnowledgeGraphStore }).globalStore = store;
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

  it('should add fact, query, get subgraph, and get stats via execute', async () => {
    // 1. Add fact
    const addRaw = await ZavorthMemoryGraphTool.execute({
      action: 'add_fact',
      subject: 'Scheduler',
      subjectCategory: 'architecture',
      relation: 'uses',
      object: 'SQLite',
      objectCategory: 'technology',
      description: 'Persistent store for scheduled jobs',
    });
    const addParsed = JSON.parse(addRaw);
    expect(addParsed.status).toBe('success');
    expect(addParsed.result.nodeAId).toBe('scheduler');

    // 2. Query
    const queryRaw = await ZavorthMemoryGraphTool.execute({
      action: 'query',
      keyword: 'SQLite',
    });
    const queryParsed = JSON.parse(queryRaw);
    expect(queryParsed.status).toBe('success');
    expect(queryParsed.totalNodes).toBeGreaterThanOrEqual(1);

    // 3. Subgraph
    const subRaw = await ZavorthMemoryGraphTool.execute({
      action: 'get_subgraph',
      nodeId: 'scheduler',
      depth: 1,
    });
    const subParsed = JSON.parse(subRaw);
    expect(subParsed.status).toBe('success');
    expect(subParsed.nodesCount).toBe(2);

    // 4. Stats
    const statsRaw = await ZavorthMemoryGraphTool.execute({
      action: 'stats',
    });
    const statsParsed = JSON.parse(statsRaw);
    expect(statsParsed.status).toBe('success');
    expect(statsParsed.totalNodes).toBe(2);
    expect(statsParsed.totalEdges).toBe(1);

    // 5. Consolidate text
    const textRaw = await ZavorthMemoryGraphTool.execute({
      action: 'consolidate_text',
      text: 'Frontend uses TailwindCSS.\nBackend uses Express.\n',
    });
    const textParsed = JSON.parse(textRaw);
    expect(textParsed.status).toBe('success');
    expect(textParsed.stats.factsProcessed).toBe(2);
  });

  it('partitions query and stats by actorId when provided and keeps behavior unchanged when absent', async () => {
    const store = ZavorthMemoryGraphTool.getStore();
    store.upsertNode('resident_a_note', 'Resident A Private Note', 'preference', {}, undefined, 1, {
      actorId: 'resident-a',
      scope: 'private',
    });
    store.upsertNode('resident_b_note', 'Resident B Private Note', 'preference', {}, undefined, 1, {
      actorId: 'resident-b',
      scope: 'private',
    });
    store.upsertNode('house_manual', 'House Manual', 'rule', {}, undefined, 1, {
      actorId: 'resident-a',
      scope: 'global',
    });

    // Resident B query never returns resident A private nodes
    const queryForB = JSON.parse(
      await ZavorthMemoryGraphTool.execute({
        action: 'query',
        keyword: 'Private Note',
        actorId: 'resident-b',
      }),
    );
    const queryForBIds: string[] = queryForB.nodes.map((n: { id: string }) => n.id);
    expect(queryForBIds).toContain('resident_b_note');
    expect(queryForBIds).not.toContain('resident_a_note');

    // Global-scope node stays visible to the other resident
    const queryHouseForB = JSON.parse(
      await ZavorthMemoryGraphTool.execute({
        action: 'query',
        keyword: 'House Manual',
        actorId: 'resident-b',
      }),
    );
    expect(queryHouseForB.nodes.map((n: { id: string }) => n.id)).toContain('house_manual');

    // Stats without actorId: unchanged behavior — every node counted
    const statsAll = JSON.parse(await ZavorthMemoryGraphTool.execute({ action: 'stats' }));
    expect(statsAll.totalNodes).toBeGreaterThanOrEqual(9);

    // Stats with actorId: other resident's private node excluded
    const statsForA = JSON.parse(
      await ZavorthMemoryGraphTool.execute({ action: 'stats', actorId: 'resident-a' }),
    );
    const statsForB = JSON.parse(
      await ZavorthMemoryGraphTool.execute({ action: 'stats', actorId: 'resident-b' }),
    );
    expect(statsForA.totalNodes).toBe(statsAll.totalNodes - 1);
    expect(statsForB.totalNodes).toBe(statsAll.totalNodes - 1);
  });
});
