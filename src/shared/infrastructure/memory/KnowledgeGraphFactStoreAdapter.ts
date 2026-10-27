import type { SemanticFact } from '../../../domain/memory/domain/SemanticFactPorts.js';
import type { FactStorePort, PersistedFactRef } from '../../../domain/memory/domain/GraphStorePorts.js';
import type { KnowledgeGraphStore } from '../../../domain/memory/infrastructure/graph/KnowledgeGraphStore.js';
import type { ConsolidationResult } from '../../../domain/memory/infrastructure/graph/types.js';
import { toSafeNodeId } from './graphNodeId.js';

/**
 * Persists extracted semantic facts into the knowledge graph store behind
 * the domain FactStorePort, accumulating add/update statistics per batch.
 */
export class KnowledgeGraphFactStoreAdapter implements FactStorePort {
  private readonly store: KnowledgeGraphStore;
  private nodesAdded = 0;
  private nodesUpdated = 0;
  private edgesAdded = 0;
  private edgesUpdated = 0;

  constructor(store: KnowledgeGraphStore) {
    this.store = store;
  }

  public persistFact(fact: SemanticFact): PersistedFactRef {
    const safeSubjId = toSafeNodeId(fact.subject);
    const safeObjId = toSafeNodeId(fact.object);

    const resA = this.store.upsertNode(safeSubjId, fact.subject, fact.subjectCategory, {}, fact.description, fact.weight || 1);
    if (resA.isNew) this.nodesAdded++; else this.nodesUpdated++;

    const resB = this.store.upsertNode(safeObjId, fact.object, fact.objectCategory, {}, undefined, fact.weight || 1);
    if (resB.isNew) this.nodesAdded++; else this.nodesUpdated++;

    const resEdge = this.store.upsertEdge(safeSubjId, safeObjId, fact.relation, undefined, fact.weight || 1);
    if (resEdge.isNew) this.edgesAdded++; else this.edgesUpdated++;

    return {
      nodeAId: resA.node.id,
      nodeBId: resB.node.id,
      edgeId: resEdge.edge.id,
      nodeACreated: resA.isNew,
      nodeBCreated: resB.isNew,
      edgeCreated: resEdge.isNew,
    };
  }

  public buildResult(factsProcessed: number): ConsolidationResult {
    return {
      nodesAdded: this.nodesAdded,
      nodesUpdated: this.nodesUpdated,
      edgesAdded: this.edgesAdded,
      edgesUpdated: this.edgesUpdated,
      factsProcessed,
    };
  }
}
