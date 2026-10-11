import crypto from 'node:crypto';
import type {
  KnowledgeEntity,
  KnowledgeRelation,
  ContradictionReconciliationReceipt,
  SubgraphResult,
  HybridGraphSearchResult,
  MemoryTriadTier,
  KnowledgeEntityType,
  KnowledgePredicate,
} from '../../../../contracts/memory/KnowledgeGraphMemoryContract.js';

export interface InsertEntityInput {
  readonly entityId?: string;
  readonly label: string;
  readonly type: KnowledgeEntityType;
  readonly tier?: MemoryTriadTier;
  readonly attributes?: Record<string, unknown>;
  readonly confidence?: number;
}

export interface InsertRelationInput {
  readonly sourceId: string;
  readonly targetId: string;
  readonly predicate: KnowledgePredicate;
  readonly weight?: number;
  readonly metadata?: Record<string, unknown>;
}

export interface KnowledgeGraphOptions {
  readonly clock?: () => Date;
}

export class KnowledgeGraphMemoryService {
  private readonly entities = new Map<string, KnowledgeEntity>();
  private readonly relations = new Map<string, KnowledgeRelation>();
  private readonly outgoing = new Map<string, Set<string>>(); // sourceId -> relationIds
  private readonly incoming = new Map<string, Set<string>>(); // targetId -> relationIds
  private readonly reconciliations: ContradictionReconciliationReceipt[] = [];
  private readonly clock: () => Date;

  constructor(options: KnowledgeGraphOptions = {}) {
    this.clock = options.clock ?? (() => new Date());
  }

  public insertEntity(input: InsertEntityInput): KnowledgeEntity {
    const timestamp = this.clock().toISOString();
    const entityId = input.entityId || this.generateEntityId(input.label, input.type);

    const entity: KnowledgeEntity = {
      entityId,
      label: input.label,
      type: input.type,
      tier: input.tier ?? 'semantic',
      attributes: input.attributes ? Object.freeze({ ...input.attributes }) : Object.freeze({}),
      confidence: Math.min(1, Math.max(0, input.confidence ?? 1.0)),
      updatedAt: timestamp,
    };

    this.entities.set(entityId, entity);
    return entity;
  }

  public getEntity(entityId: string): KnowledgeEntity | null {
    return this.entities.get(entityId) ?? null;
  }

  public listEntities(filter?: {
    type?: KnowledgeEntityType;
    tier?: MemoryTriadTier;
    includeArchived?: boolean;
  }): KnowledgeEntity[] {
    let result = Array.from(this.entities.values());
    if (!filter?.includeArchived) {
      result = result.filter((e) => !e.archivedAt);
    }
    if (filter?.type) {
      result = result.filter((e) => e.type === filter.type);
    }
    if (filter?.tier) {
      result = result.filter((e) => e.tier === filter.tier);
    }
    return result;
  }

  public insertRelation(input: InsertRelationInput): KnowledgeRelation {
    const timestamp = this.clock().toISOString();
    const relationId = `rel_${crypto
      .createHash('sha256')
      .update(`${input.sourceId}:${input.predicate}:${input.targetId}`)
      .digest('hex')
      .slice(0, 16)}`;

    const relation: KnowledgeRelation = {
      relationId,
      sourceId: input.sourceId,
      targetId: input.targetId,
      predicate: input.predicate,
      weight: input.weight ?? 1.0,
      metadata: input.metadata ? Object.freeze({ ...input.metadata }) : undefined,
      createdAt: timestamp,
    };

    this.relations.set(relationId, relation);

    if (!this.outgoing.has(input.sourceId)) this.outgoing.set(input.sourceId, new Set());
    this.outgoing.get(input.sourceId)!.add(relationId);

    if (!this.incoming.has(input.targetId)) this.incoming.set(input.targetId, new Set());
    this.incoming.get(input.targetId)!.add(relationId);

    return relation;
  }

  public resolveContradiction(
    oldEntityId: string,
    newFact: InsertEntityInput,
    rationale: string,
  ): ContradictionReconciliationReceipt {
    const oldEntity = this.entities.get(oldEntityId);
    if (!oldEntity) {
      throw new Error(`Contradiction resolution failed: entity "${oldEntityId}" not found.`);
    }

    const timestamp = this.clock().toISOString();

    // 1. Archive the superseded entity
    const archivedEntity: KnowledgeEntity = {
      ...oldEntity,
      archivedAt: timestamp,
    };
    this.entities.set(oldEntityId, archivedEntity);

    // 2. Insert new authoritative entity
    const insertedNewEntity = this.insertEntity(newFact);

    // 3. Connect superseded edge
    this.insertRelation({
      sourceId: insertedNewEntity.entityId,
      targetId: oldEntityId,
      predicate: 'supersedes',
      metadata: { rationale },
    });

    // 4. Issue reconciliation receipt
    const payload = JSON.stringify({
      supersededEntityId: oldEntityId,
      newEntityId: insertedNewEntity.entityId,
      rationale,
      timestamp,
    });
    const receiptHash = crypto.createHash('sha256').update(payload).digest('hex');
    const reconciliationId = `rcpt-reconcile-${receiptHash.slice(0, 16)}`;

    const receipt: ContradictionReconciliationReceipt = {
      reconciliationId,
      supersededEntityId: oldEntityId,
      newEntityId: insertedNewEntity.entityId,
      rationale,
      timestamp,
      receiptHash,
    };

    this.reconciliations.push(receipt);
    return receipt;
  }

  public traverse(
    rootEntityId: string,
    maxDepth: number = 2,
    predicateFilter?: readonly string[],
  ): SubgraphResult {
    const visitedEntities = new Set<string>();
    const collectedEntities: KnowledgeEntity[] = [];
    const collectedRelations: KnowledgeRelation[] = [];

    const queue: Array<{ entityId: string; depth: number }> = [{ entityId: rootEntityId, depth: 0 }];
    visitedEntities.add(rootEntityId);

    const rootEntity = this.entities.get(rootEntityId);
    if (rootEntity) {
      collectedEntities.push(rootEntity);
    }

    while (queue.length > 0) {
      const { entityId, depth } = queue.shift()!;
      if (depth >= maxDepth) continue;

      const outRels = this.outgoing.get(entityId) || new Set();
      for (const relId of outRels) {
        const rel = this.relations.get(relId);
        if (!rel) continue;

        if (predicateFilter && !predicateFilter.includes(rel.predicate)) {
          continue;
        }

        collectedRelations.push(rel);

        if (!visitedEntities.has(rel.targetId)) {
          visitedEntities.add(rel.targetId);
          const targetEntity = this.entities.get(rel.targetId);
          if (targetEntity) {
            collectedEntities.push(targetEntity);
            queue.push({ entityId: rel.targetId, depth: depth + 1 });
          }
        }
      }
    }

    const lineageHash = crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          root: rootEntityId,
          entities: collectedEntities.map((e) => e.entityId).sort(),
          relations: collectedRelations.map((r) => r.relationId).sort(),
        }),
      )
      .digest('hex');

    return {
      rootEntityId,
      entities: collectedEntities,
      relations: collectedRelations,
      lineageHash,
    };
  }

  public hybridSearch(query: string, limit: number = 5): HybridGraphSearchResult {
    const start = Date.now();
    const cleanTokens = query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 1);

    const scored: Array<{ entity: KnowledgeEntity; score: number }> = [];

    for (const entity of this.entities.values()) {
      if (entity.archivedAt) continue;

      let score = 0;
      const lowerLabel = entity.label.toLowerCase();
      const lowerType = entity.type.toLowerCase();
      const attrStr = JSON.stringify(entity.attributes).toLowerCase();

      for (const token of cleanTokens) {
        if (lowerLabel.includes(token)) score += 10;
        if (lowerType.includes(token)) score += 5;
        if (attrStr.includes(token)) score += 3;
      }

      if (score > 0) {
        score *= entity.confidence;
        scored.push({ entity, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    const topEntities = scored.slice(0, limit).map((s) => s.entity);

    const primaryRootId = topEntities.length > 0 ? topEntities[0].entityId : '';
    const connectedGraph = primaryRootId ? this.traverse(primaryRootId, 1) : {
      rootEntityId: '',
      entities: [],
      relations: [],
      lineageHash: '',
    };

    const latencyMs = Math.max(1, Date.now() - start);

    return {
      query,
      matchedEntities: topEntities,
      connectedGraph,
      latencyMs,
    };
  }

  public listReconciliationReceipts(): readonly ContradictionReconciliationReceipt[] {
    return this.reconciliations;
  }

  private generateEntityId(label: string, type: string): string {
    const cleanLabel = label
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .slice(0, 32);
    return `${type}_${cleanLabel}`;
  }
}
