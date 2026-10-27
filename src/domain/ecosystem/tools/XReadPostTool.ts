import { BaseTool } from './BaseTool.js';
import { XResearchClient } from './XResearchClient.js';
import { renderXResearchPosts } from './XResearchTransport.js';

/**
 * XReadPostTool — reads specific X (Twitter) posts by id (up to 10). The
 * chain partner of x_search: a result snippet points here for the full
 * post, and any conversation (X, anywhere) can drop a status URL
 * and get the actual content back.
 */
export class XReadPostTool extends BaseTool {
  public readonly name = 'x_read_post';

  public readonly description =
    'Reads specific X (Twitter) posts by id or status URL (up to 10 per call). Use it to ' +
    'get the full content of a post found by x_search, or any post link the operator or ' +
    'a document mentions. Returns the complete text with author and engagement metrics.';

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      post_ids: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Post ids or full status URLs, e.g. ["1792831588211", "https://x.com/user/status/1792831588211"].',
      },
    },
    required: ['post_ids'],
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
    const raw = Array.isArray(args.post_ids) ? args.post_ids : [];
    const ids = raw
      .map((value) => String(value ?? '').trim())
      .map((value) => {
        const match = /status\/(\d{5,})/.exec(value);
        return match ? match[1] : value;
      })
      .filter((value) => /^\d{5,}$/.test(value));
    if (ids.length === 0) {
      return 'x_read_post found no valid post ids in post_ids (ids or status URLs expected).';
    }
    try {
      const posts = await this.client.readPostsByIds(ids);
      return renderXResearchPosts(posts, `requested by id (${ids.length} requested)`);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      return `x_read_post failed: ${reason}`;
    }
  }
}
