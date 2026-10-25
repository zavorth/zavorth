/**
 * Canonical self-registration for signal (plugin-first, rm -rf safe).
 * Importing this module registers the signal channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../config/index.js';
import { SignalGateway } from '../../../../../gateways/channels/signal/SignalGateway.js';
import { signalDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'signal',
  descriptor: signalDescriptor,
  createGateway: (options) => new SignalGateway(options as never),
  createSurfaceGateway: (context) => new SignalGateway((context as { coreOrchestrator: unknown }).coreOrchestrator as never),
  isConfigured: () => Boolean(String(config.signalJsonRpcUrl || '').trim() || String(config.signalCliPath || '').trim()),
});
