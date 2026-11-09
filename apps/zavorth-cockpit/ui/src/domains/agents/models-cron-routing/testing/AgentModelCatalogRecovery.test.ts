/* @vitest-environment jsdom */

import { describe, expect, it, vi } from "vitest";
import { GatewayRequestError } from "../../../../api/gateway-connect-errors.ts";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import type { ModelCatalogEntry } from "../../../../api/types.ts";
import { t } from "../../../../i18n/index.ts";
import {
  agentsCapability,
  agentsRouteData,
  createAgentsPage,
  emitCatalogChanged,
  emitGatewaySnapshot,
  gateway,
  pageContext,
  snapshot,
} from "../../../../pages/agents/agents-page.test-support.ts";
import { createAgentViewTestProps as createProps } from "../../../../pages/agents/agents-view.test-helpers.ts";
import { Agents } from "../../../../pages/agents/view.tsx";
import { createDeferred as deferred } from "../../../../test-helpers/promise.ts";
import { mountSolid } from "../../../../test-helpers/solid-render.tsx";
import { waitForFast } from "../../../../test-helpers/wait-for.ts";

describe("agent model catalog recovery sovereign domain", () => {
  it("displays model catalog failure notice without exposing an ad-hoc retry trigger", async () => {
    const brokenReadPromise = Promise.reject(new Error("model catalog unavailable"));
    void brokenReadPromise.catch(() => undefined);

    const { container } = mountSolid(
      Agents,
      createProps({
        overview: { ...createProps().overview, modelCatalogHasSnapshot: true },
        readData: () => ({
          ...createProps().readData(),
          chatModelCatalogRead: brokenReadPromise,
        }),
      }),
    );

    await waitForFast(() => expect(container.querySelector('[role="alert"]')).not.toBeNull());
    const renderedAlert = container.querySelector('[role="alert"]');
    expect(renderedAlert?.textContent).toContain("model catalog unavailable");
    expect(renderedAlert?.textContent).toContain(t("common.staleData"));
    expect(renderedAlert?.querySelector("button")).toBeNull();
  });

  it.each([
    [true, false],
    [false, false],
    [true, true],
    [false, true],
  ])(
    "restores cached catalog state once after gateway socket suspension (lifecycle: %s, lateFailure: %s)",
    async (isLifecycleFault, isLateFailure) => {
      const initialCatalogModels = [{ id: "old", name: "Old model", provider: "openai" }];
      const refreshedCatalogModels = [{ id: "new", name: "Recovered model", provider: "openai" }];
      const deferredCatalogTask = deferred<{ models: ModelCatalogEntry[] }>();

      const suspensionError = new GatewayRequestError({
        code: "UNAVAILABLE",
        message: "Model catalog unavailable",
        retryable: true,
        ...(isLifecycleFault ? { details: { reason: "gateway-suspending", phase: "draining" } } : {}),
      });

      const mockedRequestHandler = vi
        .fn()
        .mockResolvedValueOnce({ models: initialCatalogModels })
        .mockReturnValueOnce(deferredCatalogTask.promise)
        .mockResolvedValue({ models: refreshedCatalogModels });

      const browserClientMock = { request: mockedRequestHandler } as unknown as GatewayBrowserClient;
      const gatewayInstance = gateway(snapshot(browserClientMock));
      const pageRuntimeContext = pageContext(
        gatewayInstance,
        agentsCapability(async () => ({ agentId: "main", workspace: "/synthetic", files: [] })),
      );

      const activePageHandle = createAgentsPage(pageRuntimeContext, {
        ...agentsRouteData(
          gatewayInstance,
          pageRuntimeContext.agents.state.agentsList,
          "main",
          pageRuntimeContext.settingsAgentSelection,
        ),
        panel: "overview",
      });

      await waitForFast(() =>
        expect(activePageHandle.read().overview.modelCatalog).toEqual(initialCatalogModels),
      );

      emitCatalogChanged(gatewayInstance);

      if (!isLateFailure) {
        deferredCatalogTask.reject(suspensionError);
        await waitForFast(async () =>
          expect(activePageHandle.read().readData().chatModelCatalogRead).rejects.toThrow(
            "Model catalog unavailable",
          ),
        );
      }

      expect(activePageHandle.read().overview.modelCatalog).toEqual(initialCatalogModels);

      for (const phaseStep of ["draining", "accepting", "accepting"] as const) {
        emitGatewaySnapshot(gatewayInstance, { ...snapshot(browserClientMock), suspensionPhase: phaseStep });
      }

      if (isLateFailure) {
        expect(mockedRequestHandler).toHaveBeenCalledTimes(2);
        deferredCatalogTask.reject(suspensionError);
      }

      await waitForFast(() =>
        expect(activePageHandle.read().overview.modelCatalog).toEqual(refreshedCatalogModels),
      );
      await expect(activePageHandle.read().readData().chatModelCatalogRead).resolves.toBeUndefined();
      expect(mockedRequestHandler).toHaveBeenCalledTimes(3);
    },
  );
});
