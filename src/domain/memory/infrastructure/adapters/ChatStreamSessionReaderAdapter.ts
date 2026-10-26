import { chatStreamSessionService } from '../../../surface/application/approval-card/index.js';
import type { IChatStreamSessionReader } from '../../domain/ports/IChatStreamSessionReader.js';

/**
 * Binds the chat stream reader port to the surface chat stream singleton.
 */
export function createDefaultChatStreamReader(): IChatStreamSessionReader {
  return {
    subscribe: (sessionKey, listener) =>
      chatStreamSessionService.subscribe(sessionKey, (event) => listener(event)),
    getHistory: (sessionId) => chatStreamSessionService.getHistory(sessionId),
  };
}
