import type { ChannelPluginSurfaceDeclaration } from '../../../application/plugins/ChannelPluginContract.js';

/**
 * iMessage's own surface declaration. The registry adopts it at registration;
 * no central table carries channel capabilities.
 */
export const IMESSAGE_SURFACE: ChannelPluginSurfaceDeclaration = {
  preset: 'chat-basic',
  renderTarget: 'imessage',
  nativeMode: 'structured_text_fallback',
  limits: { maxTextLength: 1800 },
};
