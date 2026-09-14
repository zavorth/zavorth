export type GraphMatchScore = {
  matched: boolean;
  score: number;
};

export type GraphSearchQueryPort = {
  keyword?: string;
  category?: string;
  nodeId?: string;
  depth?: number;
  limit?: number;
};

/** Pluggable relevance contract. Consumers must not assume keyword-substring semantics. */
export type GraphNodeMatcherPort<Node, Query extends GraphSearchQueryPort> = {
  match(node: Node, query: Query): GraphMatchScore;
  /** Optional batch scoring for semantic/vector matchers; callers await when present. */
  matchMany?(nodes: readonly Node[], query: Query): Promise<Map<Node, GraphMatchScore>>;
};

export type GraphNeighborhoodPort<Node, Edge> = {
  nodes: Node[];
  edges: Edge[];
  depth: number;
};

/** Read-only graph traversal contract. Implementations own indexing and pagination. */
export type GraphTraversalPort<Node, Edge, Query extends GraphSearchQueryPort> = {
  search(query: Query): GraphNeighborhoodPort<Node, Edge>;
  getNeighborhood(startNodeId: string, maxDepth?: number): GraphNeighborhoodPort<Node, Edge>;
};
