/**
 * Knowledge Graph Traversal & Query Engine.
 * Provides BFS/DFS neighborhood exploration, category filtering, and semantic subgraph extraction.
 * Strictly typed (Zero any) and EN-First.
 */

import { KnowledgeGraphStore } from '../../../../memory/graph/KnowledgeGraphStore.js';
import type { GraphNode, GraphEdge, SubgraphResult, GraphSearchQuery } from '../../../../memory/graph/types.js';

interface AdjacencyEdge {
  readonly neighborId: string;
  readonly edge: GraphEdge;
}

export interface MatchScoreResult {
  readonly matched: boolean;
  readonly score: number;
}

export interface GraphNodeMatcher {
  match(node: GraphNode, query: GraphSearchQuery): MatchScoreResult;
  /** Optional batch scoring for semantic/vector matchers; callers await when present. */
  matchMany?(nodes: readonly GraphNode[], query: GraphSearchQuery): Promise<Map<GraphNode, MatchScoreResult>>;
}

export class FuzzySemanticNodeMatcher implements GraphNodeMatcher {
  public match(node: GraphNode, query: GraphSearchQuery): MatchScoreResult {
    const keyword = query.keyword?.trim().toLowerCase();
    if (!keyword) {
      return { matched: true, score: 1.0 };
    }

    const labelLower = node.label.toLowerCase();
    const descLower = node.description ? node.description.toLowerCase() : '';

    if (labelLower === keyword) {
      return { matched: true, score: 1.0 };
    }

    if (labelLower.includes(keyword)) {
      return { matched: true, score: 0.85 };
    }

    if (descLower.includes(keyword)) {
      return { matched: true, score: 0.7 };
    }

    const tokens = keyword.split(' ').map((t) => t.trim()).filter(Boolean);
    if (tokens.length > 1) {
      const combined = `${labelLower} ${descLower}`;
      const matchedTokens = tokens.filter((tok) => combined.includes(tok));
      if (matchedTokens.length === tokens.length) {
        return { matched: true, score: 0.75 };
      }
      if (matchedTokens.length > 0 && matchedTokens.length / tokens.length >= 0.5) {
        return { matched: true, score: 0.5 * (matchedTokens.length / tokens.length) };
      }
    }

    return { matched: false, score: 0 };
  }
}

export const defaultGraphNodeMatcher = new FuzzySemanticNodeMatcher();

export interface GraphTraversalEngineOptions {
  readonly defaultMatcher?: GraphNodeMatcher;
}

export class GraphTraversalEngine {
  private readonly store: KnowledgeGraphStore;
  private readonly defaultMatcher: GraphNodeMatcher;

  constructor(store: KnowledgeGraphStore, options: GraphTraversalEngineOptions = {}) {
    this.store = store;
    this.defaultMatcher = options.defaultMatcher || defaultGraphNodeMatcher;
  }

  /**
   * Searches the graph by keyword in label/description or category using semantic/fuzzy matching.
   */
  public search(query: GraphSearchQuery): SubgraphResult {
    const scored = this.collectScoredCandidatesSync(query);
    return this.assembleSubgraph(scored, query);
  }

  /**
   * Async search that uses batch scoring when the configured matcher
   * supports it (e.g. embedding-based relevance). Deterministic order.
   */
  public async searchAsync(query: GraphSearchQuery): Promise<SubgraphResult> {
    const matcher = query.matcher ? null : this.defaultMatcher;
    if (matcher && typeof matcher.matchMany === 'function') {
      const eligible = this.store.getAllNodes().filter(
        (node) => !query.category || node.category === query.category,
      );
      const scores = await matcher.matchMany(eligible, query);
      const scored: Array<{ node: GraphNode; score: number }> = [];
      for (const node of eligible) {
        const res = scores.get(node);
        if (res && res.matched) {
          scored.push({ node, score: res.score });
        }
      }
      return this.assembleSubgraph(scored, query);
    }
    return this.assembleSubgraph(this.collectScoredCandidatesSync(query), query);
  }

  private collectScoredCandidatesSync(query: GraphSearchQuery): Array<{ node: GraphNode; score: number }> {
    const scoredCandidates: Array<{ node: GraphNode; score: number }> = [];
    for (const node of this.store.getAllNodes()) {
      if (query.category && node.category !== query.category) {
        continue;
      }

      if (query.matcher) {
        const res = query.matcher(node, query);
        if (res.matched) {
          scoredCandidates.push({ node, score: res.score ?? 1.0 });
        }
      } else {
        const matchRes = this.defaultMatcher.match(node, query);
        if (matchRes.matched) {
          scoredCandidates.push({ node, score: matchRes.score });
        }
      }
    }
    return scoredCandidates;
  }

  private assembleSubgraph(
    scoredCandidates: Array<{ node: GraphNode; score: number }>,
    query: GraphSearchQuery,
  ): SubgraphResult {
    const matchedNodes = new Map<string, GraphNode>();
    const matchedEdges = new Map<string, GraphEdge>();
    const limit = query.limit || 20;

    scoredCandidates.sort((a, b) => b.score - a.score);

    for (const item of scoredCandidates) {
      matchedNodes.set(item.node.id, item.node);
      if (matchedNodes.size >= limit) {
        break;
      }
    }

    // If starting node ID was provided, explore n-hop neighborhood
    if (query.nodeId) {
      const neighborhood = this.getNeighborhood(query.nodeId, query.depth || 1);
      for (const node of neighborhood.nodes) {
        matchedNodes.set(node.id, node);
      }
      for (const edge of neighborhood.edges) {
        matchedEdges.set(edge.id, edge);
      }
    }

    // Connect edges between matched nodes
    for (const edge of this.store.getAllEdges()) {
      if (matchedNodes.has(edge.sourceId) && matchedNodes.has(edge.targetId)) {
        matchedEdges.set(edge.id, edge);
      }
    }

    return {
      nodes: Array.from(matchedNodes.values()),
      edges: Array.from(matchedEdges.values()),
      depth: query.depth || 1,
    };
  }

  /**
   * Builds an in-memory adjacency list index mapping each node ID to its incident edges and neighbor IDs.
   * Eliminates O(depth * N * E) edge scanning down to linear O(V + E) BFS traversal.
   */
  private buildAdjacencyIndex(edges: readonly GraphEdge[]): Map<string, AdjacencyEdge[]> {
    const adj = new Map<string, AdjacencyEdge[]>();
    for (const edge of edges) {
      let listSource = adj.get(edge.sourceId);
      if (!listSource) {
        listSource = [];
        adj.set(edge.sourceId, listSource);
      }
      listSource.push({ neighborId: edge.targetId, edge });

      let listTarget = adj.get(edge.targetId);
      if (!listTarget) {
        listTarget = [];
        adj.set(edge.targetId, listTarget);
      }
      listTarget.push({ neighborId: edge.sourceId, edge });
    }
    return adj;
  }

  /**
   * Performs Breadth-First Search (BFS) starting from a specific node up to maxDepth hops.
   * Leverages pre-indexed adjacency map for O(V + E) traversal complexity.
   */
  public getNeighborhood(startNodeId: string, maxDepth = 1): SubgraphResult {
    const startNode = this.store.getNode(startNodeId);
    if (!startNode) {
      return { nodes: [], edges: [], depth: 0 };
    }

    const allEdges = this.store.getAllEdges();
    const adj = this.buildAdjacencyIndex(allEdges);
    const visitedNodes = new Map<string, GraphNode>([[startNode.id, startNode]]);
    const visitedEdges = new Map<string, GraphEdge>();

    let currentLevel = [startNode.id];

    for (let depth = 1; depth <= maxDepth; depth++) {
      const nextLevel: string[] = [];

      for (const nodeId of currentLevel) {
        const neighbors = adj.get(nodeId) || [];
        for (const { neighborId, edge } of neighbors) {
          visitedEdges.set(edge.id, edge);
          if (!visitedNodes.has(neighborId)) {
            const neighborNode = this.store.getNode(neighborId);
            if (neighborNode) {
              visitedNodes.set(neighborId, neighborNode);
              nextLevel.push(neighborId);
            }
          }
        }
      }

      currentLevel = nextLevel;
      if (currentLevel.length === 0) break;
    }

    return {
      nodes: Array.from(visitedNodes.values()),
      edges: Array.from(visitedEdges.values()),
      depth: maxDepth,
    };
  }

  /**
   * Checks if a node has been invalidated by an incoming invalidation edge.
   */
  public isNodeInvalidated(nodeId: string): boolean {
    const allEdges = this.store.getAllEdges();
    return allEdges.some((edge) => edge.targetId === nodeId && edge.relation === 'invalidates');
  }

  /**
   * Returns all nodes that directly invalidate the target node.
   */
  public getInvalidatingPredecessors(nodeId: string): GraphNode[] {
    const allEdges = this.store.getAllEdges();
    const sourceIds = allEdges
      .filter((edge) => edge.targetId === nodeId && edge.relation === 'invalidates')
      .map((edge) => edge.sourceId);

    return sourceIds
      .map((id) => this.store.getNode(id))
      .filter((node): node is GraphNode => node !== undefined);
  }

  /**
   * Records an invalidation edge in the graph from the invalidating node to the superseded node.
   */
  public recordInvalidation(
    invalidatingNodeId: string,
    invalidatedNodeId: string,
    reason?: string,
  ): GraphEdge {
    const metadata: Record<string, string | number | boolean> = {
      causalRelation: 'invalidation',
      timestamp: new Date().toISOString(),
    };
    if (reason) {
      metadata.reason = reason;
    }
    const { edge } = this.store.upsertEdge(
      invalidatingNodeId,
      invalidatedNodeId,
      'invalidates',
      metadata,
    );
    return edge;
  }

  /**
   * Filters out any nodes that have been invalidated.
   */
  public filterActiveNodes(nodes: GraphNode[]): GraphNode[] {
    return nodes.filter((node) => !this.isNodeInvalidated(node.id));
  }

  /**
   * Explores the causal trajectory leading to a node (premises, decisions, constraints, invalidations).
   */
  public findCausalChain(nodeId: string, maxDepth = 5): {
    premises: GraphNode[];
    decisions: GraphNode[];
    constraints: GraphNode[];
    invalidations: GraphEdge[];
  } {
    const neighborhood = this.getNeighborhood(nodeId, maxDepth);
    const premises: GraphNode[] = [];
    const decisions: GraphNode[] = [];
    const constraints: GraphNode[] = [];

    for (const node of neighborhood.nodes) {
      if (node.category === 'premise') premises.push(node);
      else if (node.category === 'decision' || node.category === 'project_decision') decisions.push(node);
      else if (node.category === 'constraint' || node.category === 'rule') constraints.push(node);
    }

    const invalidations = neighborhood.edges.filter((e) => e.relation === 'invalidates');

    return { premises, decisions, constraints, invalidations };
  }
}
