/**
 * Canonical self-registration for slack (plugin-first, rm -rf safe).
 * Importing this module registers the slack channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../config/index.js';
import { SlackGateway } from './SlackGateway.js';
import { SlackChannelGateway } from './wiring/slackChannelWiring.js';
import { slackDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'slack',
  descriptor: slackDescriptor,
  createGateway: (options) => new SlackGateway(options as never),
  createSurfaceGateway: (context) => new SlackChannelGateway((context as { coreOrchestrator: unknown }).coreOrchestrator as never),
  isConfigured: () => Boolean(String(config.slackWebhookUrl || '').trim()),
});
