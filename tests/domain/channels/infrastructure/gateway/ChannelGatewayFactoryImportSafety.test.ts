import { ChannelGatewayFactory } from '../../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayFactory';
import { loadChannelGatewayModules } from '../../../../../src/domain/channels/infrastructure/gateway/loadChannelGatewayModules.js';

/**
 * Import-safety lock for the channel gateway graph.
 *
 * Optional platform SDKs (e.g. discord.js) are deliberately absent from
 * dependencies. A static import of one anywhere in the gateway module graph
 * throws MODULE_NOT_FOUND at load time, which is exactly how
 * `zavorth channels whatsapp` used to crash. These assertions load the whole
 * graph so the failure surfaces in CI instead of in the product CLI.
 */
describe('ChannelGatewayFactory import safety', () => {
  beforeAll(async () => {
    await loadChannelGatewayModules({ force: true });
  });

  it('loads the full gateway graph without optional platform SDKs installed', () => {
    expect(typeof ChannelGatewayFactory.createAll).toBe('function');
  });

  it('still exposes the whatsapp and discord channels', () => {
    const ids = ChannelGatewayFactory.listSupportedChannelIds();
    expect(ids).toContain('whatsapp');
    expect(ids).toContain('discord');
  });
});
