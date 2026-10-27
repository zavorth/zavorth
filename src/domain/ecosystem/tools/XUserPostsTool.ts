import { BaseTool } from './BaseTool.js';
import { XResearchClient } from './XResearchClient.js';
import { renderXResearchPosts } from './XResearchTransport.js';

/**
 * XUserPostsTool — reads a specific X (Twitter) account's recent posts.
 * The third research hand: who is this account, what have they been saying
 * lately — competitor monitoring, source verification, author context.
 */
export class XUserPostsTool extends BaseTool {
  public readonly name = 'x_user_posts';

  public readonly description =
    'Reads a specific X (Twitter) account\'s recent posts by username. Use it to check ' +
    'what a particular account has been posting lately — competitor announcements, ' +
    'author context, or verifying a source before citing it.';

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      username: {
        type: 'string',
        description: 'The account username without the @ (e.g. "zavorth").',
      },
      max_results: {
        type: 'number',
        description: 'Maximum posts to return (5-100). Default: 10.',
      },
    },
    required: ['username'],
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
    const username = String(args.username ?? '').trim().replace(/^@/, '');
    if (!username || /[^A-Za-z0-9_]/.test(username)) {
      return 'x_user_posts requires a valid username (letters, digits and underscore only).';
    }
    const maxResults = typeof args.max_results === 'number' && Number.isFinite(args.max_results)
      ? Math.floor(args.max_results)
      : 10;
    try {
      const posts = await this.client.readUserPosts(username, maxResults);
      return renderXResearchPosts(posts, `from @${username} (newest first)`);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      return `x_user_posts failed: ${reason}`;
    }
  }
}
