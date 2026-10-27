import type {
  GraphMatchScore,
  GraphNodeMatcherPort,
  GraphSearchQueryPort,
} from '../../../domain/memory/domain/GraphSearchPorts.js';
import type { GraphNode, GraphSearchQuery } from '../../../domain/memory/infrastructure/graph/types.js';
import { defaultGraphNodeMatcher } from '../../../domain/memory/infrastructure/graph/GraphTraversalEngine.js';

/**
 * Domain-port facade over the canonical graph matcher.
 * Keeps matching semantics single-sourced in the graph engine while
 * exposing them through the injectable domain port.
 */
export class FuzzyNodeMatcherAdapter implements GraphNodeMatcherPort<GraphNode, GraphSearchQuery> {
  public match(node: GraphNode, query: GraphSearchQuery): GraphMatchScore {
    return defaultGraphNodeMatcher.match(node, query);
  }

  public matchPortable(
    node: { label: string; description?: string },
    query: GraphSearchQueryPort,
  ): GraphMatchScore {
    const labelLower = node.label.toLowerCase();
    const keyword = query.keyword?.trim().toLowerCase();
    if (!keyword) {
      return { matched: true, score: 1.0 };
    }
    if (labelLower === keyword) {
      return { matched: true, score: 1.0 };
    }
    if (labelLower.includes(keyword)) {
      return { matched: true, score: 0.85 };
    }
    const descriptionLower = node.description ? node.description.toLowerCase() : '';
    if (descriptionLower.includes(keyword)) {
      return { matched: true, score: 0.7 };
    }
    return { matched: false, score: 0 };
  }
}
