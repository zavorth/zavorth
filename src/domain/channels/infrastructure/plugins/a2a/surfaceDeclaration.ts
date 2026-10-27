import type { ChannelPluginSurfaceDeclaration } from '../../../application/plugins/ChannelPluginContract.js';

/** Display label shared by the plugin manifest and the adopted profile. */
export const A2A_LABEL = 'A2A';

/**
 * The A2A surface declaration. Machine-to-machine text tasks: no rich
 * presentation, no interactive cards — plain structured text over the wire,
 * authenticated by bearer token. The registry adopts this at registration;
 * no central table carries channel capabilities.
 */
export const A2A_SURFACE: ChannelPluginSurfaceDeclaration = {
  preset: 'chat-basic',
  renderTarget: 'a2a',
  nativeMode: 'structured_text_fallback',
  affordances: {
    compact_presentation: { maxTextLength: 32768 },
    first_class_task_source: true,
  },
  metadata: {
    identityHints: { linkedBy: 'a2a-gateway', verificationMethod: 'bearer-token' },
    dispatchLinkedBy: 'a2a-auth',
    dispatchVerificationMethod: 'bearer-token-guard',
  },
};
