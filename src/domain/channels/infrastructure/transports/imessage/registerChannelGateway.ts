/**
 * Canonical self-registration for imessage (plugin-first, rm -rf safe).
 * Importing this module registers the imessage channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../../config/index.js';
import { IMessageGateway } from '../../../../../gateways/channels/imessage/IMessageGateway.js';
import { imessageDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'imessage',
  descriptor: imessageDescriptor,
  // Legacy gateway constructors are heterogeneous; the shared options object
  // is forwarded exactly as the former static manifest did.
  createGateway: (options) => new IMessageGateway(options as never),
  isConfigured: () => Boolean(String(config.imessageBridgeUrl || '').trim() || String(config.imessageBridgeScript || '').trim()),
});
