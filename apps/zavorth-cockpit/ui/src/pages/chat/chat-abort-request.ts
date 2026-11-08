import * as ExecutionAbortDomain from "../../domains/chat/orchestration/ChatAbortExecutionService.ts";

export type ChatAbortIntent = ExecutionAbortDomain.ChatAbortIntent;
export type ChatAbortIntentBase = ExecutionAbortDomain.ChatAbortIntentBase;
export type ChatAbortRequestResult = ExecutionAbortDomain.ChatAbortRequestResult;
export type ChatAbortTargetState = ExecutionAbortDomain.ChatAbortTargetState;
export type PendingChatAbort = ExecutionAbortDomain.PendingChatAbort;

export const requestChatAbort = ExecutionAbortDomain.ChatAbortExecutionService.abortExecution.bind(ExecutionAbortDomain.ChatAbortExecutionService);
export const chatAbortTargetSession = ExecutionAbortDomain.ChatAbortExecutionService.matchTargetSession.bind(ExecutionAbortDomain.ChatAbortExecutionService);
export const currentChatAbortIntent = ExecutionAbortDomain.ChatAbortExecutionService.createAbortIntent.bind(ExecutionAbortDomain.ChatAbortExecutionService);
