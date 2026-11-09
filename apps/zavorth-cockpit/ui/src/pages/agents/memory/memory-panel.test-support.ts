import {
  buildMockDiaryPayload,
  buildMockRpcRouter,
  contextWithMockRequest,
  createMemoryPanelTestHarness,
  createObservableAgentTarget,
  DOCTOR_MEMORY_DREAM_DIARY_RPC,
  DOCTOR_MEMORY_STATUS_RPC,
  fallbackEmptyRpcReply,
  simulateElementClick,
} from "../../../domains/agents/memory/testing/AgentMemoryTestSupport.ts";

export const STATUS = DOCTOR_MEMORY_STATUS_RPC;
export const DIARY = DOCTOR_MEMORY_DREAM_DIARY_RPC;
export const contextWithRequest = contextWithMockRequest;
export const createAgentTarget = createObservableAgentTarget;
export const click = simulateElementClick;
export const diary = buildMockDiaryPayload;
export const emptyReply = fallbackEmptyRpcReply;
export const requestFor = buildMockRpcRouter;
export const createPage = createMemoryPanelTestHarness;
