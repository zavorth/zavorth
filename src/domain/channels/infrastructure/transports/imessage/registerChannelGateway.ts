/**
 * Canonical self-registration for imessage (plugin-first, rm -rf safe).
 * Importing this module registers the imessage channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../config/index.js';
import { IMessageGateway } from '../../../../../gateways/channels/imessage/IMessageGateway.js';
import { imessageDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'imessage',
  descriptor: imessageDescriptor,
  createGateway: (options) => new IMessageGateway(options as never),
  createSurfaceGateway: (context) => new IMessageGateway((context as { coreOrchestrator: unknown }).coreOrchestrator as never),
  isConfigured: () => Boolean(String(config.imessageBridgeUrl || '').trim() || String(config.imessageBridgeScript || '').trim()),
});
