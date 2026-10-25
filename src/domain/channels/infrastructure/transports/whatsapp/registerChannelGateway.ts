/**
 * Canonical self-registration for whatsapp (plugin-first, rm -rf safe).
 * Importing this module registers the whatsapp channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../config/index.js';
import { WhatsAppGateway } from './WhatsAppGateway.js';
import { WhatsAppChannelGateway } from './wiring/whatsappChannelWiring.js';
import { whatsappDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'whatsapp',
  descriptor: whatsappDescriptor,
  createGateway: (options) => new WhatsAppGateway(options as never),
  createSurfaceGateway: (context) => new WhatsAppChannelGateway((context as { coreOrchestrator: unknown }).coreOrchestrator as never),
  isConfigured: () => Boolean(String(config.whatsappBridgeUrl || '').trim() || String(config.whatsappWebhookUrl || '').trim()),
});
