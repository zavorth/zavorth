import type { ChannelPluginSurfaceDeclaration } from '../../../application/plugins/ChannelPluginContract.js';

/** Display label shared by the plugin manifest and the adopted profile. */
export const DISCORD_LABEL = 'Discord';

/**
 * Discord's own surface declaration. The registry adopts it at registration;
 * no central table carries channel capabilities.
 */
export const DISCORD_SURFACE: ChannelPluginSurfaceDeclaration = {
  preset: 'chat-interactive',
  renderTarget: 'discord',
  nativeMode: 'action_row_components',
  affordances: {
    inline_buttons: { maxPerRow: 5, maxTotal: 25, callbackBytes: 100 },
    select_menu: true,
    unified_gateway_ingress: true,
    thread_binding: true,
  },
  limits: { maxTextLength: 2000, maxActionsPerRow: 5, maxButtons: 25 },
  metadata: {
    identityHints: { linkedBy: 'discord-gateway', verificationMethod: 'discord-runtime' },
    dispatchLinkedBy: 'discord-bridge',
    dispatchVerificationMethod: 'discord-bridge-signature',
  },
};
