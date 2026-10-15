/**
 * Canonical self-registration for email (plugin-first, rm -rf safe).
 * Importing this module registers the email channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../../config/index.js';
import { EmailGateway } from '../../../../../gateways/channels/email/EmailGateway.js';
import { emailDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'email',
  descriptor: emailDescriptor,
  // Legacy gateway constructors are heterogeneous; the shared options object
  // is forwarded exactly as the former static manifest did.
  createGateway: (options) => new EmailGateway(options as never),
  isConfigured: () => Boolean(String(config.emailSmtpHost || '').trim() || String(config.emailImapHost || '').trim()),
});
