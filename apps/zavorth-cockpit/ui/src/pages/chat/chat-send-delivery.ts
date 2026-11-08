import {
  ChatDeliveryExecutionService,
  chatOutboxDrainDependencies,
} from "../../domains/chat/pipeline/ChatDeliveryExecutionService.ts";

export const sendQueuedChatMessage = ChatDeliveryExecutionService.sendQueuedMessage.bind(ChatDeliveryExecutionService);
export const deliverChatQueueItem = ChatDeliveryExecutionService.deliverQueueItem.bind(ChatDeliveryExecutionService);
export { chatOutboxDrainDependencies };
