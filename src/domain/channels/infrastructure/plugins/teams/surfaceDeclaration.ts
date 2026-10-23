import type { ChannelPluginSurfaceDeclaration } from '../../../application/plugins/ChannelPluginContract.js';

/**
 * Teams' own surface declaration. The registry adopts it at registration;
 * no central table carries channel capabilities.
 */
export const TEAMS_SURFACE: ChannelPluginSurfaceDeclaration = {
  preset: 'chat-basic',
  renderTarget: 'teams',
  nativeMode: 'structured_text_fallback',
  affordances: { safe_markdown: true, thread_binding: true },
  limits: { maxTextLength: 3000 },
};
