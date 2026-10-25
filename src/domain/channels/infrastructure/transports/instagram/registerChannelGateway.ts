/**
 * Canonical self-registration for instagram (plugin-first, rm -rf safe).
 * Importing this module registers the instagram channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../config/index.js';
import { InstagramGateway } from '../../../../../gateways/channels/instagram/InstagramGateway.js';
import { instagramDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'instagram',
  descriptor: instagramDescriptor,
  createGateway: (options) => new InstagramGateway(options as never),
  createSurfaceGateway: (context) => new InstagramGateway((context as { coreOrchestrator: unknown }).coreOrchestrator as never),
  isConfigured: () => Boolean(String(config.instagramAccessToken || '').trim()),
});
