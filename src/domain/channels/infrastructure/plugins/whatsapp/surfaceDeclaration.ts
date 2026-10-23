import type { ChannelPluginSurfaceDeclaration } from '../../../application/plugins/ChannelPluginContract.js';

/**
 * WhatsApp's own surface declaration. The registry adopts it at registration;
 * no central table carries channel capabilities.
 */
export const WHATSAPP_SURFACE: ChannelPluginSurfaceDeclaration = {
  preset: 'chat-basic',
  renderTarget: 'whatsapp',
  nativeMode: 'structured_text_fallback',
  affordances: { qr_login: true },
  limits: { maxTextLength: 3500 },
  metadata: {
    identityHints: { linkedBy: 'whatsapp-gateway', verificationMethod: 'whatsapp-session' },
    dispatchLinkedBy: 'whatsapp-gateway',
    dispatchVerificationMethod: 'whatsapp-session',
  },
};
