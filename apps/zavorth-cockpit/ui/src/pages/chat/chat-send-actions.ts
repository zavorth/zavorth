import * as QueuePipelineDomain from "../../domains/chat/pipeline/ChatQueueActionService.ts";
import * as OutboxResumeBridge from "./chat-outbox-resume.ts";

export const flushChatQueueForEvent = OutboxResumeBridge.flushChatQueueForEvent;
export const resumeStoredChatOutboxes = OutboxResumeBridge.resumeStoredChatOutboxes;

export type ChatQueueMoveResult = QueuePipelineDomain.ChatQueueMoveResult;

export const resumeChatQueue = QueuePipelineDomain.ChatQueueActionService.resumeQueue.bind(QueuePipelineDomain.ChatQueueActionService);
export const clearChatQueue = QueuePipelineDomain.ChatQueueActionService.clearQueue.bind(QueuePipelineDomain.ChatQueueActionService);
export const moveQueuedChatMessage = QueuePipelineDomain.ChatQueueActionService.moveMessage.bind(QueuePipelineDomain.ChatQueueActionService);
export const retryQueuedChatMessage = QueuePipelineDomain.ChatQueueActionService.retryMessage.bind(QueuePipelineDomain.ChatQueueActionService);
export const steerQueuedChatMessage = QueuePipelineDomain.ChatQueueActionService.steerMessage.bind(QueuePipelineDomain.ChatQueueActionService);
