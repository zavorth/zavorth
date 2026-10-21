import { getChannelPluginRegistry, resetChannelPluginRegistry } from '../../../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';

/**
 * S2.a smoke: importing the simple-family register module (what the boot scan
 * does) registers every webhook channel — the 19 spec-table plugins AND the
 * kit-declared Mattermost.
 */

describe('simple family registration smoke (S2.a)', () => {
  it('registers all 20 simple-family plugins, mattermost via the kit', async () => {
    resetChannelPluginRegistry();
    await import('../../../../src/domain/channels/infrastructure/plugins/simple/registerChannelGateways.js');
    const registry = getChannelPluginRegistry();
    const registered = new Set(registry.listChannelPlugins().map((entry) => entry.id));
    const expected = [
      'mattermost', 'matrix', 'line', 'google-chat', 'feishu', 'irc', 'qq', 'zalo',
      'wecom', 'weixin', 'yuanbao', 'sms', 'home-assistant', 'voice-call', 'google-meet',
      'twitch', 'nextcloud-talk', 'synology-chat', 'clickclack', 'nostr',
    ];
    for (const id of expected) {
      expect(registered.has(id)).toBe(true);
    }
    const mattermost = registry.resolveChannelPlugin('mattermost');
    expect(mattermost?.manifest?.label).toBe('Mattermost');
    expect(mattermost?.manifest?.capabilities?.webhookIngress).toBe(true);
  });
});
