import type { ChannelPluginSurfaceDeclaration } from '../../../application/plugins/ChannelPluginContract.js';

/** Display label shared by the plugin manifest and the adopted profile. */
export const TELEGRAM_LABEL = 'Telegram';

/**
 * Telegram's own surface declaration. The registry adopts it at registration;
 * no central table carries channel capabilities.
 */
export const TELEGRAM_SURFACE: ChannelPluginSurfaceDeclaration = {
  preset: 'chat-interactive',
  renderTarget: 'telegram',
  nativeMode: 'inline_keyboard',
  affordances: {
    compact_presentation: { maxTextLength: 420 },
    callback_action_payloads: { protocolId: 'telegram_callback_ack' },
    first_class_task_source: true,
  },
  metadata: {
    identityHints: { linkedBy: 'telegram-gateway', verificationMethod: 'telegram-auth-guard' },
    dispatchLinkedBy: 'telegram-auth',
    dispatchVerificationMethod: 'telegram-auth-guard',
  },
};
