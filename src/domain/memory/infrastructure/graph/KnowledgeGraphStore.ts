/**
 * Persistent Knowledge Graph Store.
 * Provides atomic, thread-safe JSON persistence for nodes and edges in the graph memory.
 * Strictly typed (Zero any) and EN-First.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import type {
  GraphNode,
  GraphEdge,
  KnowledgeGraphData,
  GraphNodeCategory,
  GraphRelationType,
  GraphFactScope,
  GraphFactStatus,
  GraphSearchQuery,
} from '../../../../domain/memory/graph/types.js';
import { MemoryRecallScorer } from '../../application/scoring/MemoryRecallScorer.js';
import { toSafeNodeId, getEquivalentNodeIds } from '../../../../shared/infrastructure/domain/memory/graphNodeId.js';
import { logger } from '../../../../logger.js';

export class KnowledgeGraphStore {
  private readonly storePath: string;
  private readonly nodesMap = new Map<string, GraphNode>();
  private readonly edgesMap = new Map<string, GraphEdge>();
  private isLoaded = false;

  constructor(storageDir: string = path.join(process.cwd(), '.zavorth', 'memory')) {
    this.storePath = path.join(path.resolve(storageDir), 'knowledge-graph.json');
  }

  private ensureLoaded(): void {
    if (this.isLoaded) return;
    this.loadFromDisk();
    this.isLoaded = true;
  }

  private loadFromDisk(): void {
    if (!fs.existsSync(this.storePath)) {
      return;
    }

    try {
      const content = fs.readFileSync(this.storePath, 'utf-8');
      const data: KnowledgeGraphData = JSON.parse(content);

      this.nodesMap.clear();
      this.edgesMap.clear();

      for (const node of data.nodes || []) {
        this.nodesMap.set(node.id, node);
      }
      for (const edge of data.edges || []) {
        this.edgesMap.set(edge.id, edge);
      }
      logger.debug(`[KnowledgeGraphStore] Loaded ${this.nodesMap.size} nodes and ${this.edgesMap.size} edges from disk.`);
    } catch (err: unknown) {
      logger.error(
        `[KnowledgeGraphStore] Failed to load knowledge graph from "${this.storePath}": ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private saveToDisk(): void {
    const data: KnowledgeGraphData = {
      version: '1.0.0',
      nodes: Array.from(this.nodesMap.values()),
      edges: Array.from(this.edgesMap.values()),
      updatedAt: new Date().toISOString(),
    };

    const dir = path.dirname(this.storePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const tmpPath = `${this.storePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.storePath);
  }

  public upsertNode(
    id: string,
    label: string,
    category: GraphNodeCategory,
    properties: Record<string, string | number | boolean> = {},
    description?: string,
    weightDelta = 1,
    metadata: {
      actorId?: string;
      scope?: GraphFactScope;
      status?: GraphFactStatus;
      validFrom?: string;
    } = {},
  ): { node: GraphNode; isNew: boolean } {
    this.ensureLoaded();

    const existing = this.nodesMap.get(id);
    const now = new Date().toISOString();

    if (existing) {
      existing.label = label;
      existing.category = category;
      existing.properties = { ...existing.properties, ...properties };
      if (description) existing.description = description;
      if (metadata.actorId) existing.actorId = metadata.actorId;
      if (metadata.scope) existing.scope = metadata.scope;
      if (metadata.status) existing.status = metadata.status;
      const decayMultiplier = MemoryRecallScorer.calculateTemporalDecay(
        existing.updatedAt || existing.createdAt,
        MemoryRecallScorer.DEFAULT_HALF_LIFE_DAYS,
        Date.parse(now),
      );
      const decayedWeight = existing.weight * decayMultiplier;
      existing.weight = Math.round((decayedWeight + weightDelta) * 10000) / 10000;
      existing.updatedAt = now;
      this.saveToDisk();
      return { node: existing, isNew: false };
    }

    const newNode: GraphNode = {
      id,
      label,
      category,
      description,
      properties,
      weight: Math.max(1, weightDelta),
      createdAt: now,
      updatedAt: now,
      actorId: metadata.actorId,
      scope: metadata.scope ?? 'shared',
      status: metadata.status ?? 'active',
      validFrom: metadata.validFrom ?? now,
    };

    this.nodesMap.set(id, newNode);
    this.saveToDisk();
    return { node: newNode, isNew: true };
  }

  public supersedeNode(
    oldNodeId: string,
    newNodeId: string,
    reason = 'Superseded by updated fact',
  ): boolean {
    this.ensureLoaded();
    const oldNode = this.nodesMap.get(oldNodeId);
    if (!oldNode) return false;

    const now = new Date().toISOString();
    oldNode.status = 'superseded';
    oldNode.validUntil = now;
    oldNode.supersededBy = newNodeId;
    oldNode.updatedAt = now;

    this.upsertEdge(newNodeId, oldNodeId, 'supersedes', { reason });
    this.saveToDisk();
    return true;
  }

  /**
   * Actor partition rule shared by every production read path.
   * A node is hidden when the caller carries an actorId, the node belongs to a
   * different actor, and the node scope is not global. Nodes without actorId
   * remain visible to every caller (existing semantics).
   */
  public isNodeVisibleToActor(node: GraphNode, actorId?: string): boolean {
    if (actorId && node.actorId && node.actorId !== actorId && node.scope !== 'global') {
      return false;
    }
    return true;
  }

  public queryNodes(query: GraphSearchQuery = {}): GraphNode[] {
    this.ensureLoaded();
    const desiredStatus = query.status ?? 'active';

    return Array.from(this.nodesMap.values())
      .filter((node) => {
        if (desiredStatus !== 'all' && (node.status ?? 'active') !== desiredStatus) {
          return false;
        }
        if (!this.isNodeVisibleToActor(node, query.actorId)) {
          return false;
        }
        if (query.category && node.category !== query.category) {
          return false;
        }
        if (query.keyword) {
          const kw = query.keyword.toLowerCase();
          const matchesLabel = node.label.toLowerCase().includes(kw);
          const matchesDesc = (node.description || '').toLowerCase().includes(kw);
          if (!matchesLabel && !matchesDesc) return false;
        }
        return true;
      })
      .slice(0, query.limit ?? 100);
  }

  public upsertEdge(
    sourceId: string,
    targetId: string,
    relation: GraphRelationType,
    metadata?: Record<string, string | number | boolean>,
    weightDelta = 1,
  ): { edge: GraphEdge; isNew: boolean } {
    this.ensureLoaded();

    const edgeId = `${sourceId}:${relation}:${targetId}`;
    const existing = this.edgesMap.get(edgeId);
    const now = new Date().toISOString();

    if (existing) {
      const halfLife = existing.decayHalfLifeDays ?? MemoryRecallScorer.DEFAULT_HALF_LIFE_DAYS;
      const decayMultiplier = MemoryRecallScorer.calculateTemporalDecay(
        existing.lastReinforcedAt || existing.updatedAt || existing.createdAt,
        halfLife,
        Date.parse(now),
      );
      const decayedWeight = existing.weight * decayMultiplier;
      existing.weight = Math.round((decayedWeight + weightDelta) * 10000) / 10000;
      existing.lastReinforcedAt = now;
      existing.updatedAt = now;
      existing.accessCount = (existing.accessCount ?? 1) + 1;
      if (metadata) {
        existing.metadata = { ...existing.metadata, ...metadata };
      }
      this.saveToDisk();
      return { edge: existing, isNew: false };
    }

    const newEdge: GraphEdge = {
      id: edgeId,
      sourceId,
      targetId,
      relation,
      weight: Math.max(1, weightDelta),
      metadata,
      createdAt: now,
      updatedAt: now,
      lastReinforcedAt: now,
      accessCount: 1,
      decayHalfLifeDays: MemoryRecallScorer.DEFAULT_HALF_LIFE_DAYS,
    };

    this.edgesMap.set(edgeId, newEdge);
    this.saveToDisk();
    return { edge: newEdge, isNew: true };
  }

  public getNode(id: string): GraphNode | undefined {
    this.ensureLoaded();
    const direct = this.nodesMap.get(id);
    if (direct) return direct;

    const equivalents = getEquivalentNodeIds(id);
    for (const altId of equivalents) {
      const alt = this.nodesMap.get(altId);
      if (alt) return alt;
    }

    const targetCanonical = toSafeNodeId(id);
    if (targetCanonical) {
      for (const node of this.nodesMap.values()) {
        if (toSafeNodeId(node.label) === targetCanonical) {
          return node;
        }
      }
    }

    return undefined;
  }

  public getAllNodes(): GraphNode[] {
    this.ensureLoaded();
    return Array.from(this.nodesMap.values());
  }

  public getAllEdges(): GraphEdge[] {
    this.ensureLoaded();
    return Array.from(this.edgesMap.values());
  }

  public getEdge(id: string): GraphEdge | undefined {
    this.ensureLoaded();
    return this.edgesMap.get(id);
  }

  public deleteNode(id: string): boolean {
    this.ensureLoaded();
    const targetNode = this.getNode(id);
    if (!targetNode) return false;
    const resolvedId = targetNode.id;

    const deleted = this.nodesMap.delete(resolvedId);
    if (!deleted) return false;

    for (const [edgeId, edge] of this.edgesMap.entries()) {
      if (edge.sourceId === resolvedId || edge.targetId === resolvedId) {
        this.edgesMap.delete(edgeId);
      }
    }

    this.saveToDisk();
    return true;
  }

  public clear(): void {
    this.nodesMap.clear();
    this.edgesMap.clear();
    this.isLoaded = true;
    this.saveToDisk();
  }
}
