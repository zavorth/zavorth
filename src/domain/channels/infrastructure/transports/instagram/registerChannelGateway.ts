/**
 * Canonical self-registration for instagram (plugin-first, rm -rf safe).
 * Importing this module registers the instagram channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../../config/index.js';
import { InstagramGateway } from '../../../../../gateways/channels/instagram/InstagramGateway.js';
import { instagramDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'instagram',
  descriptor: instagramDescriptor,
  // Legacy gateway constructors are heterogeneous; the shared options object
  // is forwarded exactly as the former static manifest did.
  createGateway: (options) => new InstagramGateway(options as never),
  isConfigured: () => Boolean(String(config.instagramAccessToken || '').trim()),
});
