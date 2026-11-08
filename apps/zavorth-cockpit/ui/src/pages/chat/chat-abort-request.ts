import {
  ChatAbortExecutionService,
  type ChatAbortIntent,
  type ChatAbortIntentBase,
  type ChatAbortRequestResult,
  type ChatAbortTargetState,
  type PendingChatAbort,
} from "../../domains/chat/orchestration/ChatAbortExecutionService.ts";

export type {
  ChatAbortIntent,
  ChatAbortIntentBase,
  ChatAbortRequestResult,
  ChatAbortTargetState,
  PendingChatAbort,
};

export const requestChatAbort = ChatAbortExecutionService.abortExecution.bind(ChatAbortExecutionService);
export const chatAbortTargetSession = ChatAbortExecutionService.matchTargetSession.bind(ChatAbortExecutionService);
export const currentChatAbortIntent = ChatAbortExecutionService.createAbortIntent.bind(ChatAbortExecutionService);
