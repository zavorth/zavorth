import type { ChannelPluginSurfaceDeclaration } from '../../../application/plugins/ChannelPluginContract.js';

/**
 * Signal's own surface declaration. The registry adopts it at registration;
 * no central table carries channel capabilities.
 */
export const SIGNAL_SURFACE: ChannelPluginSurfaceDeclaration = {
  preset: 'chat-basic',
  renderTarget: 'signal',
  nativeMode: 'structured_text_fallback',
  limits: { maxTextLength: 1800 },
};
