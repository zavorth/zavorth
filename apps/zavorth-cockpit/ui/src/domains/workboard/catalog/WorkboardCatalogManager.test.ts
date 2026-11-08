/* @vitest-environment jsdom */

import * as VitestRunner from "vitest";
import { createSovereignDeferred } from "../testing/WorkboardRouteHarness.ts";
import type { GatewayBrowserClient } from "../../../../../extensions/workboard/browser/api/gateway.ts";
import { WorkboardCatalog } from "../../../../../extensions/workboard/browser/catalog.ts";
import { createWorkboardCapability } from "../../../../../extensions/workboard/browser/lib/workboard/capability.ts";
import { moveWorkboardCard } from "../../../../../extensions/workboard/browser/lib/workboard/mutations.ts";
import { createWorkboardCard } from "../../../../../extensions/workboard/browser/lib/workboard/test/index-helpers.ts";

const generateBoardMock = (idToken: string) => ({ id: idToken, total: 0, active: 0, archived: 0, byStatus: {} });
const generateCatalogMock = (idToken: string) => ({ cards: [], boards: [generateBoardMock(idToken)] });

let capabilityHostInstance: ReturnType<typeof createWorkboardCapability>;
let catalogRuntimeController: WorkboardCatalog;
let gatewayRequestSpy: ReturnType<typeof VitestRunner.vi.fn<(method: string, params: unknown) => Promise<unknown>>>;
let mockBrowserClient: GatewayBrowserClient;
const boardPublishTracker = VitestRunner.vi.fn();

VitestRunner.beforeEach(() => {
  capabilityHostInstance = createWorkboardCapability();
  boardPublishTracker.mockClear();
  catalogRuntimeController = new WorkboardCatalog(boardPublishTracker, capabilityHostInstance);
  gatewayRequestSpy = VitestRunner.vi.fn();
  mockBrowserClient = { request: gatewayRequestSpy } as unknown as GatewayBrowserClient;
});

const verifyBoardState = (idToken: string) => VitestRunner.vi.waitFor(() => assertCachedBoardPresence(idToken));
const verifyRequestInvocationCount = (expectedCount: number) =>
  VitestRunner.vi.waitFor(() => VitestRunner.expect(gatewayRequestSpy).toHaveBeenCalledTimes(expectedCount));

const dispatchGatewayChangeEvent = (payloadData?: unknown) =>
  catalogRuntimeController.handleGatewayEvent("plugin.workboard.changed", payloadData);

async function advanceChangeEventTimer(payloadData: unknown) {
  dispatchGatewayChangeEvent(payloadData);
  await VitestRunner.vi.advanceTimersByTimeAsync(0);
}

function assertCachedBoardPresence(targetIdentifier: string) {
  VitestRunner.expect(capabilityHostInstance.state.boards[0]?.id).toBe(targetIdentifier);
  VitestRunner.expect(boardPublishTracker).toHaveBeenLastCalledWith(capabilityHostInstance.state.boards);
  VitestRunner.expect(capabilityHostInstance.boardsReady).toBe(true);
}

async function initializeRefreshBaseline(mockedResponse: unknown) {
  gatewayRequestSpy
    .mockResolvedValueOnce(generateCatalogMock("ops"))
    .mockImplementationOnce(() => {
      if (mockedResponse instanceof Error) {
        throw mockedResponse;
      }
      return Promise.resolve(mockedResponse);
    })
    .mockResolvedValueOnce(generateCatalogMock("platform"));
  catalogRuntimeController.sync(mockBrowserClient, true);
  await verifyBoardState("ops");
  dispatchGatewayChangeEvent();
  await verifyRequestInvocationCount(2);
}

VitestRunner.afterEach(() => {
  catalogRuntimeController.dispose();
  capabilityHostInstance.dispose();
  VitestRunner.vi.useRealTimers();
});

VitestRunner.describe("Workboard Catalog Manager Specification", () => {
  VitestRunner.it("refreshes only summaries without overwriting completed card mutations", async () => {
    VitestRunner.vi.useFakeTimers();
    const sourceCard = createWorkboardCard();
    const updatedCardState = { ...sourceCard, status: "review" as const, updatedAt: 2 };
    const pendingDeferred = createSovereignDeferred<unknown>();
    const compositePayload = { cards: [sourceCard], boards: [{ ...generateBoardMock("ops"), name: "Renamed" }] };

    gatewayRequestSpy
      .mockImplementation(async (invokedMethod: string) =>
        invokedMethod === "workboard.boards.list" ? compositePayload : generateCatalogMock("ops"),
      )
      .mockResolvedValueOnce({ cards: [sourceCard], boards: [generateBoardMock("ops")] })
      .mockReturnValueOnce(pendingDeferred.promise)
      .mockResolvedValueOnce({ card: updatedCardState });

    catalogRuntimeController.sync(mockBrowserClient, true);
    await verifyBoardState("ops");
    VitestRunner.expect(capabilityHostInstance.state.cards).toEqual([]);
    capabilityHostInstance.state.cards = [sourceCard];

    dispatchGatewayChangeEvent({ epoch: "test", revision: 2, cardsRevision: 2 });
    await verifyRequestInvocationCount(2);
    await moveWorkboardCard({ host: capabilityHostInstance, client: mockBrowserClient, cardId: sourceCard.id, status: "review", position: 1000 });

    pendingDeferred.resolve(compositePayload);
    await advanceChangeEventTimer({ epoch: "test", revision: 3, cardsRevision: 2, sessionsRevision: 3 });

    VitestRunner.expect(gatewayRequestSpy.mock.calls.map(([method]) => method)).toEqual([
      "workboard.boards.list",
      "workboard.boards.list",
      "workboard.cards.move",
    ]);
    VitestRunner.expect(capabilityHostInstance.state.boards[0]?.name).toBe("Renamed");

    await advanceChangeEventTimer({ epoch: "test", revision: 4 });
    await advanceChangeEventTimer({ epoch: "restarted", revision: 1, cardsRevision: 2 });

    VitestRunner.expect(gatewayRequestSpy).toHaveBeenCalledTimes(5);
    VitestRunner.expect(capabilityHostInstance.state.cards).toEqual([updatedCardState]);
    VitestRunner.expect(capabilityHostInstance.state.loaded).toBe(false);
  }); // mutation preservation branch

  VitestRunner.it("queues a forced refresh behind the current client load", async () => {
    const primaryDeferred = createSovereignDeferred<ReturnType<typeof generateCatalogMock>>();
    gatewayRequestSpy.mockReturnValueOnce(primaryDeferred.promise).mockResolvedValueOnce(generateCatalogMock("ops"));

    catalogRuntimeController.sync(mockBrowserClient, true);
    await VitestRunner.vi.waitFor(() => VitestRunner.expect(gatewayRequestSpy).toHaveBeenCalledOnce());
    dispatchGatewayChangeEvent();
    primaryDeferred.resolve(generateCatalogMock("default"));

    await verifyBoardState("ops");
  }); // queue ordering branch

  VitestRunner.it.each(["client", "disconnect", "reconnect"])("rejects stale %s", async (executionMode) => {
    VitestRunner.vi.useFakeTimers();
    const transientDeferred = createSovereignDeferred<ReturnType<typeof generateCatalogMock>>();
    await initializeRefreshBaseline(transientDeferred.promise);

    if (executionMode === "client") {
      dispatchGatewayChangeEvent();
      catalogRuntimeController.sync({ ...mockBrowserClient }, true);
    } else {
      catalogRuntimeController.sync(mockBrowserClient, false);
      if (executionMode === "disconnect") {
        transientDeferred.resolve(generateCatalogMock("stale"));
        await transientDeferred.promise;
        assertCachedBoardPresence("ops");
      }
      catalogRuntimeController.sync(mockBrowserClient, true);
    }

    await verifyBoardState("platform");
    if (executionMode !== "disconnect") {
      transientDeferred.resolve(generateCatalogMock("stale"));
      await transientDeferred.promise;
      await VitestRunner.vi.advanceTimersByTimeAsync(2_000);
    }
    assertCachedBoardPresence("platform");
    VitestRunner.expect(gatewayRequestSpy).toHaveBeenCalledTimes(3);
  }); // stale rejection branch

  VitestRunner.it.each([false, true])("retries failed refresh (throw=%s)", async (shouldReject) => {
    VitestRunner.vi.useFakeTimers();
    await initializeRefreshBaseline(shouldReject ? new Error("Catalog unavailable") : { ok: true });
    catalogRuntimeController.sync(mockBrowserClient, true);
    await VitestRunner.vi.advanceTimersByTimeAsync(2_000);

    await verifyBoardState("platform");
  }); // retry resilience branch
}); // workboard catalog manager test suite terminated
