import {
  ChannelLiveReadinessProbeService,
  type ChannelProbeDetails,
} from '../../../../../src/domain/channels/application/services/ChannelLiveReadinessProbeService.js';

describe('ChannelLiveReadinessProbeService', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('reports reachable_uncredentialed when tokens are absent', async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.DISCORD_BOT_TOKEN;
    delete process.env.SLACK_BOT_TOKEN;
    delete process.env.WEBHOOK_PUBLIC_URL;

    const probeService = new ChannelLiveReadinessProbeService();
    const report = await probeService.probeAll(['telegram', 'discord', 'webhook']);

    expect(report.totalProbed).toBe(3);
    expect(report.liveCertified).toBe(0);
    expect(report.channels.map((c) => c.status)).toEqual([
      'reachable_uncredentialed',
      'reachable_uncredentialed',
      'reachable_uncredentialed',
    ]);
  });

  it('certifies live channels with simulated network handshakes', async () => {
    process.env.TELEGRAM_BOT_TOKEN = '123456:ABC-DEF-GHI';
    process.env.DISCORD_BOT_TOKEN = 'mock-discord-token';
    process.env.SLACK_BOT_TOKEN = 'xoxb-mock-slack-token';

    const mockFetcher = jest.fn(async (url: string) => {
      if (url.includes('api.telegram.org')) {
        return {
          ok: true,
          json: async () => ({ ok: true, result: { id: 123456, is_bot: true, username: 'ZavorthBot' } }),
        } as unknown as Response;
      }
      if (url.includes('discord.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: '987654', username: 'Zavorth' }),
        } as unknown as Response;
      }
      if (url.includes('slack.com')) {
        return {
          ok: true,
          json: async () => ({ ok: true, user: 'U12345', team: 'T12345' }),
        } as unknown as Response;
      }
      return { ok: false, status: 404 } as unknown as Response;
    });

    const probeService = new ChannelLiveReadinessProbeService({
      fetcher: mockFetcher,
    });

    const report = await probeService.probeAll(['telegram', 'discord', 'slack']);
    expect(report.liveCertified).toBe(3);
    expect(report.overallStatus).toBe('healthy');
    for (const channel of report.channels) {
      expect(channel.status).toBe('live_certified');
      expect(channel.hasLiveCredentials).toBe(true);
      expect(typeof channel.latencyMs).toBe('number');
    }
  });

  it('marks channel degraded when upstream returns authentication error', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'invalid-token';

    const mockFetcher = jest.fn(async () => {
      return {
        ok: false,
        json: async () => ({ ok: false, description: 'Unauthorized' }),
      } as unknown as Response;
    });

    const probeService = new ChannelLiveReadinessProbeService({ fetcher: mockFetcher });
    const report = await probeService.probeAll(['telegram']);

    expect(report.channels[0]?.status).toBe('degraded');
    expect(report.channels[0]?.error).toBe('Unauthorized');
    expect(report.overallStatus).toBe('unconfigured');
  });

  it('supports agnostic custom prober registration for future surfaces', async () => {
    const probeService = new ChannelLiveReadinessProbeService();

    probeService.registerProber('matrix-synapse', async (channelId: string): Promise<ChannelProbeDetails> => {
      return {
        channelId,
        surfaceType: 'messaging',
        status: 'live_certified',
        latencyMs: 18,
        hasLiveCredentials: true,
        checkedAt: new Date().toISOString(),
        metadata: { homeserver: 'https://matrix.example.org' },
      };
    });

    const report = await probeService.probeAll(['matrix-synapse']);
    expect(report.channels[0]?.channelId).toBe('matrix-synapse');
    expect(report.channels[0]?.status).toBe('live_certified');
    expect(report.channels[0]?.metadata?.homeserver).toBe('https://matrix.example.org');
    expect(report.liveCertified).toBe(1);
    expect(report.overallStatus).toBe('healthy');
  });

  it('probes extended sovereign platforms seamlessly', async () => {
    process.env.NOSTR_PRIVATE_KEY = 'mock_nostr_key';
    process.env.NTFY_TOPIC = 'test-topic';
    process.env.GOOGLE_CHAT_WEBHOOK_URL = 'https://chat.googleapis.com/v1/spaces/test';
    process.env.MATTERMOST_URL = 'https://mattermost.example.com';
    process.env.MATTERMOST_BOT_TOKEN = 'mock-mm-token';

    const probeService = new ChannelLiveReadinessProbeService();
    const report = await probeService.probeAll(['nostr', 'ntfy', 'googlechat', 'mattermost']);

    expect(report.totalProbed).toBe(4);
    expect(report.liveCertified).toBe(4);
    expect(report.overallStatus).toBe('healthy');
  });

  it('uses in-memory TTL caching and respects forceRefresh', async () => {
    const probeService = new ChannelLiveReadinessProbeService({ cacheTtlMs: 30_000 });
    let counter = 0;

    probeService.registerProber('dynamic-ch', async (channelId) => {
      counter++;
      return {
        channelId,
        surfaceType: 'messaging',
        status: 'live_certified',
        latencyMs: 5,
        hasLiveCredentials: true,
        checkedAt: new Date().toISOString(),
        metadata: { callIndex: counter },
      };
    });

    const first = await probeService.probeSingle('dynamic-ch');
    expect(first.metadata?.callIndex).toBe(1);

    // Second call within TTL returns cached result without invoking prober
    const second = await probeService.probeSingle('dynamic-ch');
    expect(second.metadata?.callIndex).toBe(1);
    expect(counter).toBe(1);

    // Call with forceRefresh invokes prober again
    const third = await probeService.probeSingle('dynamic-ch', { forceRefresh: true });
    expect(third.metadata?.callIndex).toBe(2);
    expect(counter).toBe(2);
  });
});
