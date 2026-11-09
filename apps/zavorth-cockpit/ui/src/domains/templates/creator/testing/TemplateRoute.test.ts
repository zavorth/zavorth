/* @vitest-environment jsdom */

import type { RouteLocation, RouterHistory } from "@zavorth/uirouter";
import { createComponent } from "solid-js";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createChangeListeners } from "../../../../../../src/shared/listeners.ts";
import { createApplicationRouter, startApplicationRouter } from "../../../../app-routes.ts";
import type { ApplicationContext } from "../../../../app/context.ts";
import { createRuntimeConfigCapability } from "../../../../lib/config/runtime-config-capability.ts";
import { createApplicationGateway } from "../../../../test-helpers/application-context.ts";
import { createTestGatewayClient } from "../../../../test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createSolidApplicationContextProvider } from "../../../../test-helpers/solid-application-context.tsx";
import { TemplatesPage } from "../TemplateCreatorPageComponent.tsx";

async function setupRouteFixture(initialPathname: string, initialConfigMap: Record<string, unknown> | null = null) {
  const gatewaySource = createApplicationGateway();
  let currentBootstrapConfig = initialConfigMap;
  const configSubscriptionChannel = createChangeListeners();

  const runtimeConfigCapability = createRuntimeConfigCapability(gatewaySource.gateway, {
    current: () => currentBootstrapConfig,
    subscribe: configSubscriptionChannel.subscribe,
  });

  const mockedContext = {
    basePath: "",
    gateway: gatewaySource.gateway,
    runtimeConfig: runtimeConfigCapability,
    navigate: vi.fn(),
  } as unknown as ApplicationContext;

  let activeLocationObj: RouteLocation = { pathname: initialPathname, search: "", hash: "" };
  const historyListener = (nextLocation: RouteLocation) => {
    activeLocationObj = nextLocation;
  };

  const virtualHistory: RouterHistory = {
    location: () => activeLocationObj,
    push: historyListener,
    replace: historyListener,
    listen: () => () => undefined,
  };

  const applicationRouter = createApplicationRouter();
  onTestFinished(() => {
    applicationRouter.stop();
    runtimeConfigCapability.dispose();
  });

  await startApplicationRouter(applicationRouter, virtualHistory, "", mockedContext);

  return {
    ...gatewaySource,
    context: mockedContext,
    router: applicationRouter,
    history: virtualHistory,
    publishConfig: (cfg: Record<string, unknown>) => {
      currentBootstrapConfig = cfg;
      configSubscriptionChannel.publish();
    },
  };
}

function generateTemplatesConfig(templatesActive: boolean) {
  return { gateway: { controlUi: { experimental: { templates: templatesActive } } } };
}

describe("Sovereign Template Route Definition Suite", () => {
  it("rejects a direct visit when Templates is known-disabled", async () => {
    const fixture = await setupRouteFixture(
      "/templates/workflow-operator",
      generateTemplatesConfig(false),
    );
    expect(fixture.router.getState().matches[0]?.status).toBe("notFound");
  });

  it.each([
    ["/templates", true],
    ["/templates/workflow-operator", false],
  ] as const)("gates cold %s until Labs=%s", async (testPath, shouldEnableExplore) => {
    const fixture = await setupRouteFixture(testPath);
    expect(fixture.router.getState().matches[0]).toMatchObject({
      routeId: "templates",
      status: "success",
      data: { location: { pathname: testPath } },
    });

    const mountedView = mountSolid(
      () =>
        createComponent(TemplatesPage, {
          routeData: { basePath: "", location: fixture.history.location() },
        }),
      { wrapper: createSolidApplicationContextProvider(fixture.context).wrapper },
    );

    const queryLoading = () => mountedView.container.querySelector(".plugin-catalog-detail--loading");
    const queryExplore = () => mountedView.container.querySelector("[data-templates-explore]");

    expect(queryLoading()).not.toBeNull();
    expect(mountedView.container.textContent).not.toContain("Templates is turned off");
    expect(queryExplore()).toBeNull();

    const requestSpy = vi.fn(async () => ({ entries: [] }));
    fixture.publishConfig(generateTemplatesConfig(shouldEnableExplore));
    fixture.publish({
      ...fixture.gateway.snapshot,
      phase: "connected",
      client: createTestGatewayClient(requestSpy),
      hello: gatewayHelloForMethods(["templates.catalog.search"], ["operator.read"]),
    });

    await vi.waitFor(() => expect(queryLoading()).toBeNull());
    await vi.waitFor(() => expect(queryExplore() !== null).toBe(shouldEnableExplore));

    if (!shouldEnableExplore) {
      expect(mountedView.container.textContent).toContain("Templates is turned off");
      expect(requestSpy).not.toHaveBeenCalled();
    }
    expect(fixture.history.location().pathname).toBe(testPath);
  });
});
