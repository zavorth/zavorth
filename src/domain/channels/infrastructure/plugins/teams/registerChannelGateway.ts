/**
 * Canonical self-registration for teams (plugin-first, rm -rf safe).
 * Importing this module registers the teams channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../config/index.js';
import { TeamsGateway } from '../../../../../gateways/channels/teams/TeamsGateway.js';
import { teamsDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'teams',
  descriptor: teamsDescriptor,
  createGateway: (options) => new TeamsGateway(options as never),
  createSurfaceGateway: (context) => new TeamsGateway((context as { coreOrchestrator: unknown }).coreOrchestrator as never),
  isConfigured: () => Boolean(String(config.teamsWebhookUrl || '').trim()),
});
