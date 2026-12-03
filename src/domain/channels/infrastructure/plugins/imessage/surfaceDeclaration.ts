import type { ChannelPluginSurfaceDeclaration } from '../../../application/plugins/ChannelPluginContract.js';

/** Display label shared by the plugin manifest and the adopted profile. */
export const IMESSAGE_LABEL = 'iMessage';

/**
 * iMessage's own surface declaration. The registry adopts it at registration;
 * no central table carries channel capabilities.
 */
export const IMESSAGE_SURFACE: ChannelPluginSurfaceDeclaration = {
  preset: 'chat-basic',
  renderTarget: 'imessage',
  nativeMode: 'structured_text_fallback',
  fallbackOrder: ['text', 'slash_commands'],
  affordances: {
    attachment: true,
  },
  limits: { maxTextLength: 1800 },
};
