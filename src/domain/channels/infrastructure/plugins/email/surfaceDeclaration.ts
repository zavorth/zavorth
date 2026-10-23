import type { ChannelPluginSurfaceDeclaration } from '../../../application/plugins/ChannelPluginContract.js';

/** Display label shared by the plugin manifest and the adopted profile. */
export const EMAIL_LABEL = 'Email';

/**
 * Email's own surface declaration. The registry adopts it at registration;
 * no central table carries channel capabilities.
 */
export const EMAIL_SURFACE: ChannelPluginSurfaceDeclaration = {
  preset: 'chat-basic',
  renderTarget: 'email',
  nativeMode: 'structured_text_fallback',
  affordances: {
    attachment: true,
  },
  limits: { maxTextLength: 8000 },
};
