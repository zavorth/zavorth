import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  computeMemoryFingerprint,
  computePageRank,
  detectCommunities,
  HybridVectorSimilarityProvider,
  LocalFileGraphSnapshotStore,
  WebAppRuntimeLearningGraphService,
  type CachedSkillFile,
  type SemanticSimilarityProvider,
} from '../../../../src/domain/surface/presentation/web-app/WebAppRuntimeLearningGraphService.js';
import { LearningGraphSqliteStore } from '../../../../src/domain/surface/presentation/web-app/LearningGraphSqliteStore.js';

describe('WebAppRuntimeLearningGraphService', () => {
  const createdDirs: string[] = [];

  function makeTempDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-graph-test-'));
    createdDirs.push(dir);
    return dir;
  }

  function writeSkill(root: string, slug: string, content: string): void {
    const dir = path.join(root, slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), content, 'utf8');
  }

  afterEach(() => {
    for (const dir of createdDirs) {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
    createdDirs.length = 0;
  });

  it('builds graph nodes, explicit frontmatter/wikilink edges, and supports edit/archive', () => {
    const tmpRoot = makeTempDir();
    const skillsRoot = path.join(tmpRoot, 'skills');
    const usageFile = path.join(tmpRoot, '.usage.json');

    writeSkill(
      skillsRoot,
      'clean-code-rule',
      [
        '---',
        'name: Clean Code Architecture',
        'category: architecture',
        'related_skills: [strict-typing-rule]',
        '---',
        'Modular decoupled adapters and clean code. See also [[hexagonal-ports]].',
      ].join('\n'),
    );

    writeSkill(
      skillsRoot,
      'strict-typing-rule',
      [
        '---',
        'name: Strict Typing Boundary',
        'category: architecture',
        '---',
        'Boundary validation with strict schemas.',
      ].join('\n'),
    );

    writeSkill(
      skillsRoot,
      'hexagonal-ports',
      [
        '---',
        'name: Hexagonal Ports',
        'category: architecture',
        '---',
        'Pluggable ports and adapters for core domain isolation.',
      ].join('\n'),
    );

    const service = new WebAppRuntimeLearningGraphService({
      skillRoots: [skillsRoot],
      usageFilePath: usageFile,
      skillCache: new Map<string, CachedSkillFile>(),
    });

    const graph = service.buildGraph([
      {
        title: 'Clean Code Preference',
        source: 'memory',
        content: 'Modular decoupled adapters and clean code architecture.',
      },
    ]);

    expect(graph.nodes.some((n) => n.id === 'clean-code-rule')).toBe(true);
    expect(graph.nodes.some((n) => n.id === 'strict-typing-rule')).toBe(true);
    expect(graph.nodes.some((n) => n.id === 'hexagonal-ports')).toBe(true);
    expect(graph.nodes.some((n) => n.kind === 'memory')).toBe(true);

    const explicitRel = graph.edges.find(
      (e) =>
        (e.source === 'clean-code-rule' && e.target === 'strict-typing-rule') ||
        (e.target === 'clean-code-rule' && e.source === 'strict-typing-rule'),
    );
    expect(explicitRel?.kind).toBe('explicit');
    expect(explicitRel?.weight).toBe(1);

    const wikiRel = graph.edges.find(
      (e) =>
        (e.source === 'clean-code-rule' && e.target === 'hexagonal-ports') ||
        (e.target === 'clean-code-rule' && e.source === 'hexagonal-ports'),
    );
    expect(wikiRel?.kind).toBe('explicit');

    const detail = service.getNodeDetail('clean-code-rule');
    expect(detail?.ok).toBe(true);
    expect(detail?.content).toContain('Clean Code Architecture');

    const edited = service.editNode('clean-code-rule', '# Updated Skill Content');
    expect(edited.ok).toBe(true);
    expect(service.getNodeDetail('clean-code-rule')?.content).toBe('# Updated Skill Content');

    const archived = service.archiveSkillNode('strict-typing-rule');
    expect(archived.ok).toBe(true);
    expect(service.getNodeDetail('strict-typing-rule')).toBeNull();
  });

  it('assigns stable SHA-256 memory fingerprints that survive list index shifts', () => {
    const tmpRoot = makeTempDir();
    const service = new WebAppRuntimeLearningGraphService({
      skillRoots: [path.join(tmpRoot, 'skills')],
      usageFilePath: path.join(tmpRoot, '.usage.json'),
      skillCache: new Map<string, CachedSkillFile>(),
    });

    const memA = { title: 'First Note', source: 'memory', content: 'Always verify tests before commit.' };
    const memB = { title: 'Second Note', source: 'memory', content: 'Prefer SQLite for local-first state.' };

    const graph = service.buildGraph([memA, memB]);
    const nodeB = graph.nodes.find((n) => n.label === 'Second Note');
    expect(nodeB).toBeDefined();
    expect(nodeB?.id).toContain(computeMemoryFingerprint(memB.content));

    // Now memA is removed, so memB shifts from index 1 to index 0.
    // Lookup by the original nodeB.id must still resolve memB via fingerprint!
    const detail = service.getNodeDetail(nodeB!.id, [memB]);
    expect(detail?.ok).toBe(true);
    expect(detail?.label).toBe('Second Note');
    expect(detail?.content).toBe(memB.content);
  });

  it('persists real skill usage telemetry and marks old unused skills as stale', () => {
    const tmpRoot = makeTempDir();
    const skillsRoot = path.join(tmpRoot, 'skills');
    const usageFile = path.join(tmpRoot, '.usage.json');

    writeSkill(skillsRoot, 'active-skill', '---\nname: Active Skill\ncategory: runtime\n---\nFast runtime.');
    writeSkill(skillsRoot, 'old-skill', '---\nname: Old Skill\ncategory: runtime\n---\nLegacy flow.');

    const nowSec = 1_750_000_000;
    const service = new WebAppRuntimeLearningGraphService({
      skillRoots: [skillsRoot],
      usageFilePath: usageFile,
      skillCache: new Map<string, CachedSkillFile>(),
      nowMs: () => nowSec * 1000,
    });

    service.recordSkillUsage('active-skill');
    service.recordSkillUsage('active-skill');

    // Write an old usage entry (> 90 days ago) for old-skill
    const store = service.loadUsageStore();
    fs.writeFileSync(
      usageFile,
      JSON.stringify({
        ...store,
        'old-skill': { useCount: 1, lastUsedAt: nowSec - 120 * 86_400, state: 'active' },
      }),
      'utf8',
    );

    const graph = service.buildGraph([]);
    const activeNode = graph.nodes.find((n) => n.id === 'active-skill');
    const oldNode = graph.nodes.find((n) => n.id === 'old-skill');

    expect(activeNode?.useCount).toBe(2);
    expect(activeNode?.state).toBe('active');
    expect(oldNode?.useCount).toBe(1);
    expect(oldNode?.state).toBe('stale');
  });

  it('supports pluggable semantic similarity providers and incremental mtime caching', () => {
    const tmpRoot = makeTempDir();
    const skillsRoot = path.join(tmpRoot, 'skills');
    const usageFile = path.join(tmpRoot, '.usage.json');
    const cache = new Map<string, CachedSkillFile>();

    writeSkill(skillsRoot, 'skill-alpha', '---\nname: Alpha\ncategory: core\n---\nVector embeddings search.');
    writeSkill(skillsRoot, 'skill-beta', '---\nname: Beta\ncategory: data\n---\nCompletely different words.');

    const customProvider: SemanticSimilarityProvider = {
      scorePairs(sources, targets) {
        const out = new Map<string, Array<{ targetId: string; score: number }>>();
        for (const s of sources) {
          out.set(
            s.id,
            targets.filter((t) => t.id !== s.id).map((t) => ({ targetId: t.id, score: 0.82 })),
          );
        }
        return out;
      },
    };

    const service = new WebAppRuntimeLearningGraphService({
      skillRoots: [skillsRoot],
      usageFilePath: usageFile,
      similarityProvider: customProvider,
      skillCache: cache,
    });

    const first = service.buildGraph([]);
    expect(first.stats.cacheMisses).toBe(2);
    expect(first.stats.cacheHits).toBe(0);
    expect(first.edges.some((e) => e.kind === 'semantic' && e.weight === 0.82)).toBe(true);

    const second = service.buildGraph([]);
    expect(second.stats.cacheHits).toBe(2);
    expect(second.stats.cacheMisses).toBe(0);
  });

  it('computes PageRank centrality, detects communities, and persists snapshots locally', () => {
    const tmpRoot = makeTempDir();
    const skillsRoot = path.join(tmpRoot, 'skills');
    const usageFile = path.join(tmpRoot, '.usage.json');
    const snapshotFile = path.join(tmpRoot, '.graph-snapshot.json');

    writeSkill(skillsRoot, 'hub', '---\nname: Hub Skill\ncategory: arch\nrelated_skills: [leaf-a, leaf-b, leaf-c]\n---\nCore hub.');
    writeSkill(skillsRoot, 'leaf-a', '---\nname: Leaf A\ncategory: arch\n---\nLeaf A.');
    writeSkill(skillsRoot, 'leaf-b', '---\nname: Leaf B\ncategory: arch\n---\nLeaf B.');
    writeSkill(skillsRoot, 'leaf-c', '---\nname: Leaf C\ncategory: arch\n---\nLeaf C.');
    writeSkill(skillsRoot, 'island', '---\nname: Island\ncategory: other\n---\nIsolated node.');

    const store = new LocalFileGraphSnapshotStore(snapshotFile);
    const service = new WebAppRuntimeLearningGraphService({
      skillRoots: [skillsRoot],
      usageFilePath: usageFile,
      snapshotStore: store,
      skillCache: new Map<string, CachedSkillFile>(),
    });

    const graph = service.buildGraph([]);
    const hub = graph.nodes.find((n) => n.id === 'hub');
    const island = graph.nodes.find((n) => n.id === 'island');

    expect(hub?.centrality).toBe(1);
    expect((hub?.centrality ?? 0) > (island?.centrality ?? 1)).toBe(true);
    expect(hub?.communityId).not.toBe(island?.communityId);

    const loaded = service.loadLastSnapshot();
    expect(loaded).not.toBeNull();
    expect(loaded?.nodes.length).toBe(graph.nodes.length);

    const pr = computePageRank(['a', 'b', 'c'], [
      { source: 'a', target: 'b', weight: 1 },
      { source: 'a', target: 'c', weight: 1 },
    ]);
    expect(pr.get('a')).toBe(1);

    const comms = detectCommunities(['a', 'b', 'c', 'd'], [
      { source: 'a', target: 'b', weight: 1 },
      { source: 'c', target: 'd', weight: 1 },
    ]);
    expect(comms.get('a')).toBe(comms.get('b'));
    expect(comms.get('c')).toBe(comms.get('d'));
    expect(comms.get('a')).not.toBe(comms.get('c'));
  });

  it('persists snapshots and neural vectors in SQLite WAL store and supports cross-lingual cosine matching', async () => {
    const tmpRoot = makeTempDir();
    const skillsRoot = path.join(tmpRoot, 'skills');
    const sqlitePath = path.join(tmpRoot, 'learning-graph.sqlite');

    writeSkill(skillsRoot, 'clean-code', '---\nname: Clean Code\ncategory: architecture\n---\nStrict typing and zero any.');
    writeSkill(skillsRoot, 'unrelated', '---\nname: Cooking\ncategory: other\n---\nPasta recipes.');

    const sqliteStore = new LearningGraphSqliteStore(sqlitePath);
    const hybrid = new HybridVectorSimilarityProvider({
      vectorCache: sqliteStore,
      embedder: {
        async generate(text: string) {
          // Simulate cross-lingual semantic alignment: Portuguese note & English Clean Code share vector direction
          if (text.toLowerCase().includes('clean code') || text.toLowerCase().includes('código limpo')) {
            return [0.95, 0.15, 0.05];
          }
          return [0.05, 0.1, 0.98];
        },
      },
    });

    const memText = 'Preferência: manter código limpo sem tipagem frouxa.';
    await hybrid.warmEmbeddings([
      { id: 'clean-code', text: 'Clean Code Strict typing and zero any.' },
      { id: 'unrelated', text: 'Cooking Pasta recipes.' },
      { id: 'mem-pt', text: memText },
    ]);

    const scores = hybrid.scorePairs(
      [{ id: 'mem-pt', text: memText }],
      [
        { id: 'clean-code', text: 'Clean Code Strict typing and zero any.' },
        { id: 'unrelated', text: 'Cooking Pasta recipes.' },
      ],
    );
    const topMatch = scores.get('mem-pt')?.[0];
    expect(topMatch?.targetId).toBe('clean-code');
    expect((topMatch?.score ?? 0) > 0.9).toBe(true);

    const service = new WebAppRuntimeLearningGraphService({
      skillRoots: [skillsRoot],
      usageFilePath: path.join(tmpRoot, '.usage.json'),
      snapshotStore: sqliteStore,
      similarityProvider: hybrid,
      skillCache: new Map<string, CachedSkillFile>(),
    });

    const graph = service.buildGraph([]);
    const restored = sqliteStore.loadSnapshot();
    expect(restored?.nodes.length).toBe(graph.nodes.length);

    const stopWatching = service.watchSkillRoots();
    expect(typeof stopWatching).toBe('function');
    stopWatching();
    sqliteStore.close();
  });
});
