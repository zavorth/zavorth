import type { createStorageMock as SovereignStorageMockType } from "../test-helpers/storage.ts";
import * as SovereignSocketTestHarness from "../domains/gateway/testing/GatewaySocketTestSupport.ts";

export const wsInstances = SovereignSocketTestHarness.wsInstances;
export const MockWebSocket = SovereignSocketTestHarness.MockWebSocket;

export const stubWindowGlobals = (storageInstanceMock?: ReturnType<typeof SovereignStorageMockType>): void =>
  SovereignSocketTestHarness.stubWindowGlobals(storageInstanceMock);

export const getLatestWebSocket = (): SovereignSocketTestHarness.MockWebSocket =>
  SovereignSocketTestHarness.getLatestWebSocket();

export const useNodeFakeTimers = (): void =>
  SovereignSocketTestHarness.useNodeFakeTimers();
