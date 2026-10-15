import { KnowledgeGraphMemoryService } from '../../../src/domain/memory/application/domain/memory/application/services/KnowledgeGraphMemoryService.js';

describe('KnowledgeGraphMemoryService (F18.3 - Mnemos 4.0)', () => {
  let memory: KnowledgeGraphMemoryService;
  const fixedClock = () => new Date('2026-09-17T14:00:00Z');

  beforeEach(() => {
    memory = new KnowledgeGraphMemoryService({ clock: fixedClock });
  });

  it('inserts and indexes episodic, semantic, and procedural entities in the triad', () => {
    const user = memory.insertEntity({
      label: 'Primary Operator',
      type: 'user',
      tier: 'semantic',
      attributes: { role: 'maintainer' },
    });

    const preference = memory.insertEntity({
      label: 'Concise English Responses',
      type: 'preference',
      tier: 'semantic',
      attributes: { tone: 'direct', no_fillers: true },
    });

    const procedure = memory.insertEntity({
      label: 'Verify Fast CI Procedure',
      type: 'concept',
      tier: 'procedural',
      attributes: { command: 'npm run verify:fast' },
    });

    expect(user.entityId).toContain('user_');
    expect(preference.tier).toBe('semantic');
    expect(procedure.tier).toBe('procedural');
    expect(memory.listEntities().length).toBe(3);
  });

  it('establishes relations and navigates connected subgraphs via breadth-first traversal', () => {
    const project = memory.insertEntity({ label: 'Project Zavorth', type: 'project' });
    const techDocker = memory.insertEntity({ label: 'Docker Engine', type: 'technology' });
    const techLinux = memory.insertEntity({ label: 'Linux Substrate', type: 'technology' });

    memory.insertRelation({
      sourceId: project.entityId,
      targetId: techDocker.entityId,
      predicate: 'uses',
    });

    memory.insertRelation({
      sourceId: techDocker.entityId,
      targetId: techLinux.entityId,
      predicate: 'requires',
    });

    const subgraph = memory.traverse(project.entityId, 2);
    expect(subgraph.rootEntityId).toBe(project.entityId);
    expect(subgraph.entities.length).toBe(3);
    expect(subgraph.relations.length).toBe(2);
    expect(subgraph.lineageHash).toHaveLength(64);
  });

  it('resolves fact contradictions dynamically, archiving obsolete premise with audit receipt', () => {
    const initialConfig = memory.insertEntity({
      entityId: 'conf_payment_gateway',
      label: 'Payment Gateway Configuration',
      type: 'policy',
      attributes: { activeProvider: 'stripe_legacy' },
    });

    const receipt = memory.resolveContradiction(
      initialConfig.entityId,
      {
        entityId: 'conf_payment_gateway_v2',
        label: 'Payment Gateway Configuration V2',
        type: 'policy',
        attributes: { activeProvider: 'universal_asset_settlement' },
      },
      'Migrated to Sovereign Multi-Currency Universal Settlement Plane',
    );

    expect(receipt.reconciliationId).toMatch(/^rcpt-reconcile-[a-f0-9]{16}$/);
    expect(receipt.supersededEntityId).toBe('conf_payment_gateway');
    expect(receipt.newEntityId).toBe('conf_payment_gateway_v2');
    expect(receipt.receiptHash).toHaveLength(64);

    // Old entity must be archived
    const oldEntity = memory.getEntity('conf_payment_gateway');
    expect(oldEntity?.archivedAt).toBeDefined();

    // Default listing excludes archived entities
    const activeEntities = memory.listEntities({ type: 'policy' });
    expect(activeEntities.length).toBe(1);
    expect(activeEntities[0].entityId).toBe('conf_payment_gateway_v2');

    // History and supersedes edge must be preserved in graph
    const subgraph = memory.traverse('conf_payment_gateway_v2', 1);
    expect(subgraph.relations.some((r) => r.predicate === 'supersedes')).toBe(true);
  });

  it('performs sub-50ms hybrid semantic search combining keywords and 1-hop traversal', () => {
    const proj = memory.insertEntity({
      label: 'E-Commerce Platform',
      type: 'project',
      attributes: { stack: 'TypeScript and Node.js' },
    });

    const db = memory.insertEntity({
      label: 'PostgreSQL Database',
      type: 'technology',
      attributes: { engine: 'relational' },
    });

    memory.insertRelation({
      sourceId: proj.entityId,
      targetId: db.entityId,
      predicate: 'uses',
    });

    const searchResult = memory.hybridSearch('commerce nodejs database');
    expect(searchResult.matchedEntities.length).toBeGreaterThan(0);
    expect(searchResult.matchedEntities[0].entityId).toBe(proj.entityId);
    expect(searchResult.connectedGraph.entities.length).toBe(2);
    expect(searchResult.latencyMs).toBeLessThan(50);
  });
});
