import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { AutonomousMemoryConsolidationService } from '../../../../../src/domain/memory/application/services/AutonomousMemoryConsolidationService.js';
import { getSharedKnowledgeGraphStore } from '../../../../../src/domain/memory/infrastructure/graph/SharedKnowledgeGraphStore.js';
import { KnowledgeGraphStore } from '../../../../../src/domain/memory/infrastructure/graph/KnowledgeGraphStore.js';
import { ProjectEvolutionMemoryService } from '../../../../../src/shared/infrastructure/storage/ProjectEvolutionMemoryService.js';
import { SessionPersistenceService, type StoredSession } from '../../../../../src/shared/infrastructure/storage/SessionPersistenceService.js';

/** Must mirror the stable prefix used by AutonomousMemoryConsolidationService. */
const RULE_NODE_ID_PREFIX = 'memory:rule:';

function makeSession(id: string, title: string, content: string): StoredSession {
  const now = new Date().toISOString();
  return {
    id,
    title,
    directory: os.tmpdir(),
    model: 'test-model',
    variant: 'test',
    cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache_read: 0, cache_write: 0 },
    todos: [],
    messagesCount: 1,
    messages: [{ role: 'user', content, timestamp: now }],
    timeCreated: now,
    timeUpdated: now,
  };
}

describe('AutonomousMemoryConsolidationService graph supersession (production wiring)', () => {
  const sessionAId = 'ses_graph_supersession_a';
  const sessionBId = 'ses_graph_supersession_b';
  let tempRoot: string;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-graph-supersession-'));
    ProjectEvolutionMemoryService.clearRules();
  });

  afterEach(() => {
    SessionPersistenceService.deleteSession(sessionAId);
    SessionPersistenceService.deleteSession(sessionBId);
    ProjectEvolutionMemoryService.clearRules();
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // Cleanup fail-safe
    }
  });

  it('archives the contradicted rule, supersedes its graph node, and links a supersedes edge when the production graphStore is injected', () => {
    const contradictedRule = ProjectEvolutionMemoryService.addRule(
      'testing',
      'Use Jest for testing desktop frontend components and backend services.',
    );

    SessionPersistenceService.saveSession(
      makeSession(sessionAId, 'Vitest switch A', 'We must use vitest for desktop frontend components.'),
    );
    SessionPersistenceService.saveSession(
      makeSession(sessionBId, 'Vitest switch B', 'Vitest desktop testing is now the standard for all UI work.'),
    );

    // Build the service exactly like the production entry points do: shared
    // per-directory store over the canonical memory storage directory.
    const memoryStorageDir = path.join(tempRoot, '.zavorth', 'memory');
    const graphStore = getSharedKnowledgeGraphStore(memoryStorageDir);
    const service = new AutonomousMemoryConsolidationService({ projectRoot: tempRoot, graphStore });

    const report = service.consolidate({ minOccurrences: 2, minConfidence: 0.6, projectRoot: tempRoot });
    expect(report.factsSuperseded).toBeGreaterThanOrEqual(1);

    // (a) The contradicted rule stays on disk, archived with a successor reference.
    const archivedRule = ProjectEvolutionMemoryService.listRules({ includeSuperseded: true }).find(
      (r) => r.id === contradictedRule.id,
    );
    expect(archivedRule).toBeDefined();
    if (!archivedRule || !archivedRule.supersededBy) {
      throw new Error('Superseded rule must carry a successor rule id');
    }
    expect(archivedRule.status).toBe('superseded');
    const successorRuleId: string = archivedRule.supersededBy;

    const supersededNodeId = `${RULE_NODE_ID_PREFIX}${contradictedRule.id}`;
    const successorNodeId = `${RULE_NODE_ID_PREFIX}${successorRuleId}`;

    // (b) The old graph node is persisted as superseded with a supersededBy reference.
    // Read-back uses a fresh instance strictly AFTER all writes are done
    // (read-only verification of the persisted whole-graph dump).
    const persistedStore = new KnowledgeGraphStore(memoryStorageDir);
    const supersededNode = persistedStore.getNode(supersededNodeId);
    expect(supersededNode).toBeDefined();
    expect(supersededNode?.status).toBe('superseded');
    expect(supersededNode?.supersededBy).toBe(successorNodeId);
    expect(supersededNode?.validUntil).toBeDefined();

    // (c) A `supersedes` edge links the successor node to the superseded one.
    const supersedesEdge = persistedStore.getEdge(`${successorNodeId}:supersedes:${supersededNodeId}`);
    expect(supersedesEdge).toBeDefined();
    expect(supersedesEdge?.sourceId).toBe(successorNodeId);
    expect(supersedesEdge?.targetId).toBe(supersededNodeId);
    expect(supersedesEdge?.relation).toBe('supersedes');
  });

  it('shares a single KnowledgeGraphStore instance per storage directory', () => {
    const memoryStorageDir = path.join(tempRoot, '.zavorth', 'memory');
    const first = getSharedKnowledgeGraphStore(memoryStorageDir);
    const second = getSharedKnowledgeGraphStore(memoryStorageDir);
    expect(second).toBe(first);
    expect(getSharedKnowledgeGraphStore(path.join(tempRoot, '.zavorth', 'other'))).not.toBe(first);
  });
});
