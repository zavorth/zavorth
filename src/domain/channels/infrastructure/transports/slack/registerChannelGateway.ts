/**
 * Canonical self-registration for slack (plugin-first, rm -rf safe).
 * Importing this module registers the slack channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../../config/index.js';
import { SlackGateway } from './SlackGateway.js';
import { slackDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'slack',
  descriptor: slackDescriptor,
  // Legacy gateway constructors are heterogeneous; the shared options object
  // is forwarded exactly as the former static manifest did.
  createGateway: (options) => new SlackGateway(options as never),
  isConfigured: () => Boolean(String(config.slackWebhookUrl || '').trim()),
});
