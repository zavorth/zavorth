import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { XMentionsClient, type XHttp } from '../../../../../../src/domain/channels/infrastructure/plugins/x/xMentionsClient.js';
import { XGateway, readXEnvironment } from '../../../../../../src/domain/channels/infrastructure/plugins/x/XGateway.js';
import { getChannelPluginRegistry } from '../../../../../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { loadChannelGatewayModules } from '../../../../../../src/domain/channels/infrastructure/gateway/loadChannelGatewayModules.js';

/**
 * The X channel: mentions wire parsing, the OAuth 1.0a signing shape, the
 * poller's governed ingest, the reply-posting outbound law, and the plugin
 * registration — the full contract.
 */

const ENV = {
  X_BEARER_TOKEN: 'test-bearer',
  X_API_KEY: 'test-api-key',
  X_API_SECRET: 'test-api-secret',
  X_ACCESS_TOKEN: 'test-access-token',
  X_ACCESS_TOKEN_SECRET: 'test-access-token-secret',
  X_MENTIONS_POLL_MS: '60000',
} as unknown as NodeJS.ProcessEnv;

type CapturedRequest = { url: string; init: { method: string; headers: Record<string, string>; body?: string } };

function makeClient(responses: Array<{ status: number; body: unknown }>): { client: XMentionsClient; requests: CapturedRequest[] } {
  const requests: CapturedRequest[] = [];
  const http: XHttp = {
    request: async (url, init) => {
      requests.push({ url, init });
      const next = responses.shift() ?? { status: 200, body: {} };
      return {
        status: next.status,
        json: async () => next.body,
      };
    },
  };
  return { client: new XMentionsClient({ bearerToken: 'test-bearer', apiKey: 'k', apiSecret: 's', accessToken: 't', accessTokenSecret: 'ts' }, http), requests };
}

describe('XMentionsClient — the wire', () => {
  it('resolves the authenticated user', async () => {
    const { client } = makeClient([{ status: 200, body: { data: { id: '123456', username: 'zavorth' } } }]);
    const me = await client.getMe();
    expect(me).toEqual({ id: '123456', username: 'zavorth' });
  });

  it('parses the mentions timeline with author expansion', async () => {
    const { client, requests } = makeClient([
      {
        status: 200,
        body: {
          data: [
            { id: '9001', author_id: '42', text: '@zavorth summarize the launch', created_at: '2026-10-27T10:00:00Z', conversation_id: '9000' },
          ],
          includes: { users: [{ id: '42', username: 'asker' }] },
          meta: { newest_id: '9001' },
        },
      },
    ]);
    const result = await client.listMentions('123456', null);
    expect(result.mentions).toHaveLength(1);
    expect(result.mentions[0]).toMatchObject({
      tweetId: '9001',
      authorUsername: 'asker',
      text: '@zavorth summarize the launch',
      conversationId: '9000',
    });
    expect(result.newestId).toBe('9001');
    expect(requests[0].init.headers.authorization).toBe('Bearer test-bearer');
  });

  it('signs reply posts with a well-formed OAuth 1.0a header', async () => {
    const { client, requests } = makeClient([{ status: 201, body: { data: { id: '9002' } } }]);
    const result = await client.postReply('9001', 'The summary: it ships.');
    expect(result.ok).toBe(true);
    expect(result.tweetId).toBe('9002');

    const auth = requests[0].init.headers.authorization;
    expect(auth.startsWith('OAuth ')).toBe(true);
    expect(auth).toContain('oauth_signature_method="HMAC-SHA1"');
    expect(auth).toContain('oauth_consumer_key="k"');
    expect(auth).toContain('oauth_token="t"');
    expect(auth).toContain('oauth_signature="');
    const body = JSON.parse(String(requests[0].init.body));
    expect(body).toEqual({ text: 'The summary: it ships.', reply: { in_reply_to_tweet_id: '9001' } });
  });

  it('refuses posts without the user context', async () => {
    const http: XHttp = { request: async () => ({ status: 500, json: async () => ({}) }) };
    const client = new XMentionsClient({ bearerToken: 'b' }, http);
    expect(client.canPost).toBe(false);
    const result = await client.postReply('9001', 'nope');
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('OAuth 1.0a');
  });
});

describe('XGateway — the channel', () => {
  it('is unconfigured without the bearer token', () => {
    expect(readXEnvironment({} as NodeJS.ProcessEnv)).toBeNull();
    const gateway = new XGateway({ environment: {} } as never);
    expect(gateway.resolveConfigured()).toBe(false);
  });

  it('polls mentions once and ingests them through the governed spine', async () => {
    const ingested: unknown[] = [];
    const gateway = new XGateway({ environment: ENV } as never);
    const stubIngest = async (mention: unknown) => {
      ingested.push(mention);
    };
    (gateway as unknown as { ingestMention: (m: unknown) => Promise<void> }).ingestMention = stubIngest;

    // Replace the private client with a stub: getMe + one mention.
    const stubClient = new XMentionsClient({ bearerToken: 'b' }, {
      request: async (url: string) => {
        if (url.includes('/users/me')) {
          return { status: 200, json: async () => ({ data: { id: '123456', username: 'zavorth' } }) };
        }
        return {
          status: 200,
          json: async () => ({
            data: [{ id: '9001', author_id: '42', text: '@zavorth plan', conversation_id: '9000' }],
            includes: { users: [{ id: '42', username: 'asker' }] },
            meta: { newest_id: '9001' },
          }),
        };
      },
    });
    (gateway as unknown as { mentionsClient: XMentionsClient | null }).mentionsClient = stubClient;

    const count = await gateway.pollMentionsOnce();
    expect(count).toBe(1);
    expect(ingested).toHaveLength(1);
    const mention = ingested[0] as { tweetId: string; authorUsername: string };
    expect(mention.tweetId).toBe('9001');
    expect(mention.authorUsername).toBe('asker');
  });

  it('maps a mention payload to the canonical inbound shape', () => {
    const gateway = new XGateway({ environment: ENV } as never);
    const extracted = (gateway as unknown as {
      extractInboundPayload: (payload: Record<string, unknown>) => Record<string, unknown> | null;
    }).extractInboundPayload({
      tweetId: '9001',
      text: '@zavorth plan',
      authorId: '42',
      authorUsername: 'asker',
    });
    expect(extracted).toMatchObject({
      userId: 'asker',
      chatId: '9001',
      rawText: '@zavorth plan',
      isGroup: true,
    });
    expect((gateway as unknown as { extractInboundPayload: (p: Record<string, unknown>) => { fields?: Record<string, unknown> } | null }).extractInboundPayload({ tweetId: '9001' })).toBeNull();
  });

  it('posts replies addressed to tweet ids and queues everything else', async () => {
    const posts: CapturedRequest[] = [];
    const stubClient = new XMentionsClient({ bearerToken: 'b', apiKey: 'k', apiSecret: 's', accessToken: 't', accessTokenSecret: 'ts' }, {
      request: async (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => {
        posts.push({ url, init });
        return { status: 201, json: async () => ({ data: { id: '9002' } }) };
      },
    });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-x-test-'));
    const gateway = new XGateway({ environment: ENV, mentionsClient: stubClient, outboxDir: path.join(tmp, 'outbox'), statusFile: path.join(tmp, 'status.json') } as never);

    const reply = await gateway.sendMessage({ chatId: '1792831588211', text: 'Answered.' });
    // Reason-first assertion: the diff shows WHY when this regresses.
    expect(reply.reason).toBeUndefined();
    expect(reply.ok).toBe(true);
    expect(reply.transport).toBe('x:reply');
    expect(posts[0].url).toContain('https://api.x.com/2/tweets');

    // A non-tweet-id target has no delivery path — an honest failure, not a
    // phantom queue entry.
    const queued = await gateway.sendMessage({ chatId: 'not-a-tweet', text: 'queued' });
    expect(queued.ok).toBe(false);
    expect(queued.reason).toContain('requires a numeric tweet id');
  });
});

describe('X registration — the plugin law', () => {
  beforeAll(async () => {
    await loadChannelGatewayModules({ force: true });
  });

  it('registers x through the unified registry with a repair policy', () => {
    const registration = getChannelPluginRegistry().resolveChannelPlugin('x');
    expect(registration).not.toBeNull();
    expect(registration?.manifest.id).toBe('x');
    expect(registration?.manifest.limits.maxMessageLength).toBe(280);

    const policy = getChannelPluginRegistry().resolveChannelRepairPolicy('x');
    expect(policy).not.toBeNull();
    const report = policy?.inspect();
    expect(['healthy', 'not_applicable', 'attention']).toContain(report?.status);
  });
});
