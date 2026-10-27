import { XSearchTool } from '../../../../src/domain/ecosystem/tools/XSearchTool.js';
import { XReadPostTool } from '../../../../src/domain/ecosystem/tools/XReadPostTool.js';
import { XUserPostsTool } from '../../../../src/domain/ecosystem/tools/XUserPostsTool.js';
import { XResearchClient } from '../../../../src/domain/ecosystem/tools/XResearchClient.js';
import type { XResearchTransport } from '../../../../src/domain/ecosystem/tools/XResearchTransport.js';

/**
 * The X research hands: search, read-by-id, and user posts. All read-only,
 * all sharing the channel's bearer seam, all honest when unconfigured — and
 * the URL parser accepts full status links because conversations arrive
 * carrying them.
 */

type CapturedRequest = { url: string; headers: Record<string, string> };

function makeTransport(
  responses: Record<string, { status: number; body: unknown }>,
): { transport: XResearchTransport; requests: CapturedRequest[] } {
  const requests: CapturedRequest[] = [];
  const transport: XResearchTransport = {
    request: async (url, init) => {
      requests.push({ url, headers: init.headers });
      const match = Object.keys(responses).find((key) => url.includes(key)) ?? '';
      const response = responses[match] ?? { status: 200, body: {} };
      return {
        status: response.status,
        body: async () => response.body,
      };
    },
  };
  return { transport, requests };
}

function makeConfiguredClient(responses: Record<string, { status: number; body: unknown }>) {
  const { transport, requests } = makeTransport(responses);
  return {
    requests,
    client: new XResearchClient({ credentials: { bearerToken: 'test-bearer' }, transport }),
  };
}

const POST_ENVELOPE = {
  data: [
    {
      id: '1792831588211',
      text: 'The Zavorth launch is live — every channel is a plugin now.',
      author_id: '42',
      created_at: '2026-10-27T10:00:00Z',
      public_metrics: { like_count: 12, retweet_count: 3, reply_count: 1 },
    },
  ],
  includes: {
    users: [{ id: '42', username: 'asker', name: 'Asker' }],
  },
  meta: { newest_id: '1792831588211', result_count: 1 },
};

describe('X research tools — the honest research hands', () => {
  it('x_search finds recent posts with author and metrics', async () => {
    const { client, requests } = makeConfiguredClient({
      '/tweets/search/recent': { status: 200, body: POST_ENVELOPE },
    });
    const tool = new XSearchTool(client);
    const result = await tool.execute({ query: 'zavorth launch', max_results: 10 });

    expect(result).toContain('@asker (Asker)');
    expect(result).toContain('every channel is a plugin now');
    expect(result).toContain('[12 likes, 3 reposts, 1 replies]');
    expect(result).toContain('https://x.com/i/status/1792831588211');
    expect(requests[0].headers.authorization).toBe('Bearer test-bearer');
    expect(requests[0].url).toContain('/tweets/search/recent');
    expect(requests[0].url).toContain('query=zavorth+launch');
  });

  it('x_search reports honestly when the bearer token is missing', async () => {
    const { transport } = makeTransport({});
    const client = new XResearchClient({ credentials: null, transport });
    const tool = new XSearchTool(client);
    const result = await tool.execute({ query: 'anything' });
    expect(result).toContain('X research is unavailable');
    expect(result).toContain('X_BEARER_TOKEN');
  });

  it('x_search surfaces rate limits without crashing', async () => {
    const { client } = makeConfiguredClient({
      '/tweets/search/recent': { status: 429, body: {} },
    });
    const tool = new XSearchTool(client);
    const result = await tool.execute({ query: 'too hot' });
    expect(result).toContain('x_search failed');
    expect(result).toContain('rate limit');
  });

  it('x_read_post accepts ids and status URLs, filtering invalid entries', async () => {
    const { client, requests } = makeConfiguredClient({
      '/tweets?': { status: 200, body: POST_ENVELOPE },
    });
    const tool = new XReadPostTool(client);
    const result = await tool.execute({
      post_ids: [
        'https://x.com/someone/status/1792831588211',
        '1792831588211',
        'not-an-id',
      ],
    });

    expect(result).toContain('The Zavorth launch is live');
    const requested = decodeURIComponent(requests[0].url);
    expect(requested).toContain('ids=1792831588211');
    expect(requested).not.toContain('not-an-id');
  });

  it('x_read_post refuses empty or invalid id lists honestly', async () => {
    const { client } = makeConfiguredClient({});
    const tool = new XReadPostTool(client);
    const result = await tool.execute({ post_ids: ['garbage'] });
    expect(result).toContain('found no valid post ids');
  });

  it('x_user_posts resolves a username and renders their timeline', async () => {
    const { client, requests } = makeConfiguredClient({
      '/users/by/username/asker': { status: 200, body: { data: { id: '42', username: 'asker' } } },
      '/users/42/tweets': { status: 200, body: POST_ENVELOPE },
    });
    const tool = new XUserPostsTool(client);
    const result = await tool.execute({ username: '@asker', max_results: 10 });

    expect(result).toContain('from @asker');
    expect(result).toContain('every channel is a plugin now');
    expect(requests[0].url).toContain('/users/by/username/asker');
    expect(requests[1].url).toContain('/users/42/tweets');
  });

  it('x_user_posts validates usernames before touching the network', async () => {
    const { client, requests } = makeConfiguredClient({});
    const tool = new XUserPostsTool(client);
    const result = await tool.execute({ username: 'not a username!' });
    expect(result).toContain('requires a valid username');
    expect(requests).toHaveLength(0);
  });

  it('all three tools carry LLM-ready definitions with required params', () => {
    const search = new XSearchTool().getDefinition();
    const read = new XReadPostTool().getDefinition();
    const user = new XUserPostsTool().getDefinition();

    expect(search.name).toBe('x_search');
    expect(search.parameters.required).toEqual(['query']);
    expect(read.name).toBe('x_read_post');
    expect(read.parameters.required).toEqual(['post_ids']);
    expect(user.name).toBe('x_user_posts');
    expect(user.parameters.required).toEqual(['username']);
  });
});
