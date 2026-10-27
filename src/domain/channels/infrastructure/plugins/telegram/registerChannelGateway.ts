/**
 * Canonical self-registration for telegram (plugin-first, rm -rf safe).
 * Importing this module registers the telegram channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../shared/config/index.js';
import { TelegramGateway } from './TelegramGateway.js';
import { createTelegramSurfaceGateway } from './wiring/telegramChannelWiring.js';
import { telegramDescriptor } from '../../gateway/channelDescriptorCatalog.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../application/plugins/defineChannelPlugin.js';
import { configBackedRepairPolicy } from '../../../application/plugins/channelRepairPolicy.js';
import { TELEGRAM_LABEL, TELEGRAM_SURFACE } from './surfaceDeclaration.js';
import { declareChannelLocalCommands } from '../../../domain/commands/ChannelLocalCommandRegistry.js';
import {
  TELEGRAM_FUN_COMMANDS,
  TELEGRAM_GROUP_ADMIN_BINDINGS,
  TELEGRAM_PRIVATE_BINDINGS,
} from './bot-gateway/TelegramCommandBindings.js';

// P8/S2 residual closure: the channel-local commands are REGISTERED by the
// owning plugin (plugin → center direction). The shared contract reads the
// central registry instead of importing any channel's binding tables.
declareChannelLocalCommands({
  surface: 'telegram',
  privateBindings: TELEGRAM_PRIVATE_BINDINGS,
  groupAdminBindings: TELEGRAM_GROUP_ADMIN_BINDINGS,
  bareCommands: Array.from(TELEGRAM_FUN_COMMANDS),
  bareCommandDescription: 'Telegram fun game',
});

// Single-construction seam: the foundation phase (startZavorthControlSurface)
// constructs the primary surface gateway first; the polymorphic gateway map
// reuses the same instance. The module is a first-class peer - no caller
// receives special treatment, and a deleted transport folder simply
// disappears from the registry scan.
let constructedSurfaceGateway: ReturnType<typeof createTelegramSurfaceGateway> | null = null;

getChannelPluginRegistry().registerChannelPlugin(defineChannelPlugin({
  manifest: {
    "id": "telegram",
    "manifestVersion": 1,
    "label": TELEGRAM_LABEL,
    "capabilities": {
      "sendMessage": true,
      "editMessages": true,
      "reactToMessages": true,
      "interactiveApprovals": true,
      "mediaAttachments": true,
      "webhookIngress": false,
      "sessionManagement": true
    },
    "limits": {
      "maxMessageLength": 4096
    },
    "credentials": [
      {
        "name": "bot token",
        "envRef": "TELEGRAM_BOT_TOKEN",
        "required": true
      }
    ]
  },
  module: {
  descriptor: telegramDescriptor,
  // Legacy gateway constructors are heterogeneous; the shared options object
  // is forwarded exactly as the former static manifest did.
  createGateway: (options) => new TelegramGateway(options as never),
  createSurfaceGateway: (context) => {
    if (!constructedSurfaceGateway) {
      constructedSurfaceGateway = createTelegramSurfaceGateway(context as never);
    }
    return constructedSurfaceGateway;
  },
  isConfigured: () => Boolean(String(config.telegramBotToken || '').trim() && String(config.telegramDefaultChatId || '').trim()),
  // The channel's doctor on call — the telegram allowlist completes the diagnosis.
  repairPolicy: configBackedRepairPolicy({
    channelId: 'telegram',
    isConfigured: () => Boolean(String(config.telegramBotToken || '').trim() && String(config.telegramDefaultChatId || '').trim()),
    readyHint: 'Telegram token, chat id and user allowlist detected.',
    setupHint: 'Telegram is not configured.',
    isDegraded: () => {
      const hasToken = Boolean(String(config.telegramBotToken || '').trim());
      const hasAllowlist = Array.isArray(config.allowedUserIds) && config.allowedUserIds.length > 0;
      return hasToken && !hasAllowlist
        ? {
            summary: 'Telegram token detected without the user allowlist.',
            nextStep: 'Set TELEGRAM_ALLOWED_USER_IDS so every inbound is gated.',
          }
        : null;
    },
  }),
  },
  surface: TELEGRAM_SURFACE,
}));
