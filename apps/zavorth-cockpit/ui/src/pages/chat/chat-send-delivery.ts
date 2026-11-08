import * as DeliveryPipelineDomain from "../../domains/chat/pipeline/ChatDeliveryExecutionService.ts";

export const sendQueuedChatMessage = DeliveryPipelineDomain.ChatDeliveryExecutionService.sendQueuedMessage.bind(DeliveryPipelineDomain.ChatDeliveryExecutionService);
export const deliverChatQueueItem = DeliveryPipelineDomain.ChatDeliveryExecutionService.deliverQueueItem.bind(DeliveryPipelineDomain.ChatDeliveryExecutionService);
export const chatOutboxDrainDependencies = DeliveryPipelineDomain.chatOutboxDrainDependencies;
