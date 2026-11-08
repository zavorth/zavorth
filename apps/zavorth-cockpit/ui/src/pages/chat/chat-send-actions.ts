import {
  ChatQueueActionService,
  type ChatQueueMoveResult,
} from "../../domains/chat/pipeline/ChatQueueActionService.ts";

export { flushChatQueueForEvent, resumeStoredChatOutboxes } from "./chat-outbox-resume.ts";

export type { ChatQueueMoveResult };

export const resumeChatQueue = ChatQueueActionService.resumeQueue.bind(ChatQueueActionService);
export const clearChatQueue = ChatQueueActionService.clearQueue.bind(ChatQueueActionService);
export const moveQueuedChatMessage = ChatQueueActionService.moveMessage.bind(ChatQueueActionService);
export const retryQueuedChatMessage = ChatQueueActionService.retryMessage.bind(ChatQueueActionService);
export const steerQueuedChatMessage = ChatQueueActionService.steerMessage.bind(ChatQueueActionService);
