import { chatStreamSessionService } from '../../../../services/ChatStreamSessionService.js';
import type { IChatStreamSessionReader } from '../../domain/ports/IChatStreamSessionReader.js';

/**
 * Binds the chat stream reader port to the legacy chat stream singleton.
 */
export function createDefaultChatStreamReader(): IChatStreamSessionReader {
  return {
    subscribe: (sessionKey, listener) =>
      chatStreamSessionService.subscribe(sessionKey, (event) => listener(event)),
    getHistory: (sessionId) => chatStreamSessionService.getHistory(sessionId),
  };
}
