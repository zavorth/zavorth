/**
 * Canonical self-registration for telegram (plugin-first, rm -rf safe).
 * Importing this module registers the telegram channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../config/index.js';
import { TelegramGateway } from './TelegramGateway.js';
import { createTelegramSurfaceGateway } from './wiring/telegramChannelWiring.js';
import { telegramDescriptor } from '../channelDescriptorCatalog.js';
import { registerChannelGatewayModule } from '../../gateway/ChannelGatewayModuleRegistry.js';

registerChannelGatewayModule({
  id: 'telegram',
  descriptor: telegramDescriptor,
  // Legacy gateway constructors are heterogeneous; the shared options object
  // is forwarded exactly as the former static manifest did.
  createGateway: (options) => new TelegramGateway(options as never),
  // The primary surface gateway (BotGateway facade) is constructed by the
  // channel wiring; the bootstrap resolves it through this hook without any
  // compile-time telegram dependency.
  createSurfaceGateway: (context) => createTelegramSurfaceGateway(context as Parameters<typeof createTelegramSurfaceGateway>[0]),
  isConfigured: () => Boolean(String(config.telegramBotToken || '').trim() && String(config.telegramDefaultChatId || '').trim()),
});
