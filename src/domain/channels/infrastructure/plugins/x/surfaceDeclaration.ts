import type { ChannelPluginSurfaceDeclaration } from '../../../application/plugins/ChannelPluginContract.js';

/** Display label shared by the plugin manifest and the adopted profile. */
export const X_LABEL = 'X';

/**
 * The X surface declaration: a public mention-driven channel. Text-first,
 * no rich components in v1 — an honest chat-basic profile over the wire.
 */
export const X_SURFACE: ChannelPluginSurfaceDeclaration = {
  preset: 'chat-basic',
  renderTarget: 'x',
  nativeMode: 'structured_text_fallback',
  affordances: {
    compact_presentation: { maxTextLength: 280 },
    first_class_task_source: true,
  },
  metadata: {
    identityHints: { linkedBy: 'x-gateway', verificationMethod: 'oauth1a-user-context' },
    dispatchLinkedBy: 'x-auth',
    dispatchVerificationMethod: 'mention-allowlist',
  },
};
