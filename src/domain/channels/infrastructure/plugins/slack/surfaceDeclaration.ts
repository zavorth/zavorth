import type { ChannelPluginSurfaceDeclaration } from '../../../application/plugins/ChannelPluginContract.js';

/** Display label shared by the plugin manifest and the adopted profile. */
export const SLACK_LABEL = 'Slack';

/**
 * Slack's own surface declaration. The registry adopts it at registration;
 * no central table carries channel capabilities.
 */
export const SLACK_SURFACE: ChannelPluginSurfaceDeclaration = {
  preset: 'chat-basic',
  renderTarget: 'slack',
  nativeMode: 'structured_text_fallback',
  affordances: { safe_markdown: true, thread_binding: true, attachment: true },
  limits: { maxTextLength: 3000 },
};
