import { BaseTool } from './BaseTool.js';
import { XResearchClient } from './XResearchClient.js';
import { renderXResearchPosts } from './XResearchTransport.js';

/**
 * XSearchTool — the agent's X (Twitter) research hand: searches recent
 * public posts by query. Social content is invisible to web search, so this
 * is the source of truth for "what are people saying about X on X".
 *
 * Read-only by design: the tool carries no posting credentials and no
 * channel coupling — X_BEARER_TOKEN (the same app-level seam the x channel
 * reads) is all it needs.
 */
export class XSearchTool extends BaseTool {
  public readonly name = 'x_search';

  public readonly description =
    'Searches recent public posts on X (Twitter) by query. Use it when the task needs ' +
    'what people are saying right now — reactions, mentions of a product or event, ' +
    'public sentiment. Social posts are NOT indexed by web search: when the task says ' +
    '"X", "Twitter", or "posts", prefer this tool over web_search.';

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      query: {
        type: 'string',
        description: 'The search query (X search operators supported, e.g. "zavorth launch" or "#ai from:username").',
      },
      max_results: {
        type: 'number',
        description: 'Maximum posts to return (10-100). Default: 10.',
      },
    },
    required: ['query'],
  };

  private readonly client: XResearchClient;

  constructor(client?: XResearchClient) {
    super();
    this.client = client ?? new XResearchClient();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    if (!this.client.configured) {
      return this.client.unconfiguredGuidance();
    }
    const query = String(args.query ?? '').trim();
    if (!query) {
      return 'x_search requires a non-empty query.';
    }
    const maxResults = typeof args.max_results === 'number' && Number.isFinite(args.max_results)
      ? Math.floor(args.max_results)
      : 10;
    try {
      const posts = await this.client.searchRecentPosts(query, maxResults);
      return renderXResearchPosts(posts, `matching "${query}" (newest first)`);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      return `x_search failed: ${reason}`;
    }
  }
}
