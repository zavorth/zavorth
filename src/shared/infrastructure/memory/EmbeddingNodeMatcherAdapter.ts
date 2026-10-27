import type {
  GraphMatchScore,
  GraphNodeMatcherPort,
} from '../../../domain/memory/domain/GraphSearchPorts.js';
import type { GraphNode, GraphSearchQuery } from '../../../domain/memory/infrastructure/graph/types.js';
import { FuzzySemanticNodeMatcher } from '../../../domain/memory/infrastructure/graph/GraphTraversalEngine.js';

/** Minimal embedding backend contract (LocalEmbeddingService-compatible). */
export type EmbeddingBackendPort = {
  generateBatch(texts: string[]): Promise<number[][]>;
};

export type EmbeddingMatcherOptions = {
  /** Minimum blended score for a node to be considered a match. */
  readonly threshold?: number;
  /** Weight of embedding cosine vs lexical fuzzy score in [0,1]. */
  readonly embeddingWeight?: number;
  readonly logger?: { warn(message: string, meta?: Record<string, unknown>): void };
};

function nodeText(node: GraphNode): string {
  return `${node.label} ${node.description ?? ''} ${node.category}`.trim().toLowerCase();
}

/**
 * Embedding-augmented matcher behind the domain GraphNodeMatcherPort.
 * Blends cosine similarity of a pluggable local embedding backend with the
 * deterministic lexical fuzzy score. Offline-first; on any embedding failure
 * it degrades to pure lexical matching and never throws to callers.
 */
export class EmbeddingNodeMatcherAdapter implements GraphNodeMatcherPort<GraphNode, GraphSearchQuery> {
  private readonly backend: EmbeddingBackendPort;
  private readonly fuzzy = new FuzzySemanticNodeMatcher();
  private readonly threshold: number;
  private readonly embeddingWeight: number;
  private readonly logger: EmbeddingMatcherOptions['logger'];

  constructor(backend: EmbeddingBackendPort, options: EmbeddingMatcherOptions = {}) {
    this.backend = backend;
    this.threshold = options.threshold ?? 0.3;
    this.embeddingWeight = Math.min(1, Math.max(0, options.embeddingWeight ?? 0.5));
    this.logger = options.logger;
  }

  public match(node: GraphNode, query: GraphSearchQuery): GraphMatchScore {
    return this.fuzzy.match(node, query);
  }

  public async matchMany(
    nodes: readonly GraphNode[],
    query: GraphSearchQuery,
  ): Promise<Map<GraphNode, GraphMatchScore>> {
    const results = new Map<GraphNode, GraphMatchScore>();
    const keyword = query.keyword?.trim().toLowerCase();
    if (!keyword || nodes.length === 0) {
      for (const node of nodes) {
        results.set(node, this.fuzzy.match(node, query));
      }
      return results;
    }

    let vectors: number[][] | null = null;
    try {
      vectors = await this.backend.generateBatch([keyword, ...nodes.map(nodeText)]);
    } catch (err: unknown) {
      this.logger?.warn('[EmbeddingNodeMatcherAdapter] Embedding backend unavailable, falling back to lexical matching', {
        error: err instanceof Error ? err.message : String(err),
      });
    }

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const lexical = this.fuzzy.match(node, query);
      if (!vectors || vectors.length !== nodes.length + 1) {
        results.set(node, lexical);
        continue;
      }
      const cosine = dotProduct(vectors[0], vectors[i + 1]);
      const lexicalScore = lexical.matched ? Math.max(lexical.score, this.threshold) : 0;
      const blended = this.embeddingWeight * Math.max(0, cosine)
        + (1 - this.embeddingWeight) * lexicalScore;
      results.set(node, { matched: blended >= this.threshold, score: blended });
    }
    return results;
  }
}

/** Cosine for L2-normalized vectors (dot product); tolerant of length drift. */
function dotProduct(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}
