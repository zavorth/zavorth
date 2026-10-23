import type { ChannelPluginSurfaceDeclaration } from '../../../application/plugins/ChannelPluginContract.js';

/**
 * Slack's own surface declaration. The registry adopts it at registration;
 * no central table carries channel capabilities.
 */
export const SLACK_SURFACE: ChannelPluginSurfaceDeclaration = {
  preset: 'chat-basic',
  renderTarget: 'slack',
  nativeMode: 'structured_text_fallback',
  affordances: { safe_markdown: true, thread_binding: true },
  limits: { maxTextLength: 3000 },
};
