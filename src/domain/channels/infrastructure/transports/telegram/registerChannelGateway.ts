/**
 * Canonical self-registration for telegram (plugin-first, rm -rf safe).
 * Importing this module registers the telegram channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../../config/index.js';
import { TelegramGateway } from './TelegramGateway.js';
import { telegramDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'telegram',
  descriptor: telegramDescriptor,
  // Legacy gateway constructors are heterogeneous; the shared options object
  // is forwarded exactly as the former static manifest did.
  createGateway: (options) => new TelegramGateway(options as never),
  isConfigured: () => Boolean(String(config.telegramBotToken || '').trim() && String(config.telegramDefaultChatId || '').trim()),
});
