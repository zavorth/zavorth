/**
 * Canonical self-registration for discord (plugin-first, rm -rf safe).
 * Importing this module registers the discord channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../../config/index.js';
import { DiscordGateway } from './DiscordGateway.js';
import { discordDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'discord',
  descriptor: discordDescriptor,
  // Legacy gateway constructors are heterogeneous; the shared options object
  // is forwarded exactly as the former static manifest did.
  createGateway: (options) => new DiscordGateway(options as never),
  isConfigured: () => Boolean(String(config.discordWebhookUrl || '').trim()),
});
