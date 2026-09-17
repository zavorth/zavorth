/**
 * Hierarchical Knowledge Graph Memory Contracts (F18.3 - Mnemos 4.0).
 *
 * Defines the public interfaces for the tri-tier memory hierarchy:
 * episodic, semantic (graph-relational), and procedural.
 */

export type MemoryTriadTier = 'episodic' | 'semantic' | 'procedural';

export type KnowledgeEntityType =
  | 'project'
  | 'user'
  | 'preference'
  | 'technology'
  | 'file'
  | 'policy'
  | 'concept'
  | 'service'
  | string;

export type KnowledgePredicate =
  | 'uses'
  | 'prefers'
  | 'requires'
  | 'implements'
  | 'depends_on'
  | 'authored_by'
  | 'conflicts_with'
  | 'supersedes'
  | string;

export interface KnowledgeEntity {
  readonly entityId: string;
  readonly label: string;
  readonly type: KnowledgeEntityType;
  readonly tier: MemoryTriadTier;
  readonly attributes: Readonly<Record<string, unknown>>;
  readonly confidence: number;
  readonly updatedAt: string;
  readonly archivedAt?: string;
}

export interface KnowledgeRelation {
  readonly relationId: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly predicate: KnowledgePredicate;
  readonly weight: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
}

export interface ContradictionReconciliationReceipt {
  readonly reconciliationId: string;
  readonly supersededEntityId: string;
  readonly newEntityId: string;
  readonly rationale: string;
  readonly timestamp: string;
  readonly receiptHash: string;
}

export interface SubgraphResult {
  readonly rootEntityId: string;
  readonly entities: readonly KnowledgeEntity[];
  readonly relations: readonly KnowledgeRelation[];
  readonly lineageHash: string;
}

export interface HybridGraphSearchResult {
  readonly query: string;
  readonly matchedEntities: readonly KnowledgeEntity[];
  readonly connectedGraph: SubgraphResult;
  readonly latencyMs: number;
}
