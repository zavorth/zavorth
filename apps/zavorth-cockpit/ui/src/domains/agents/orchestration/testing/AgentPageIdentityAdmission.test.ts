/* @vitest-environment jsdom */

import { expect, it, vi } from "vitest";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import { sourceConfigSnapshot } from "../../../../lib/config/config-snapshot.test-support.ts";
import { createRuntimeConfigCapability } from "../../../../lib/config/runtime-config-capability.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { waitForFast } from "../../../../test-helpers/wait-for.ts";
import {
  agentsCapability,
  createAgentsPage,
  emitGatewaySnapshot,
  gateway,
  pageContext,
  snapshot,
} from "./AgentPageTestSupport.ts";

function createAdmissionFixture() {
  const writeOperationDeferred = createDeferred<object>();
  let configState: Record<string, unknown> = { pending: false };
  let currentHash = "hash-1";

  const requestHandlerSpy = vi.fn(async (methodName: string, callParams?: unknown) => {
    if (methodName === "config.get") {
      return sourceConfigSnapshot(configState, currentHash);
    }
    if (methodName === "config.set") {
      const completionResult = await writeOperationDeferred.promise;
      configState = JSON.parse((callParams as { raw: string }).raw) as Record<string, unknown>;
      currentHash = "hash-2";
      return completionResult;
    }
    if (methodName === "agents.update") {
      return {};
    }
    throw new Error(`Unexpected method ${methodName}`);
  });

  const clientMock = { request: requestHandlerSpy } as unknown as GatewayBrowserClient;
  const activeGateway = gateway(snapshot(clientMock));
  activeGateway.snapshot.selfUser = { id: "first-operator" };

  const runtimeConfigCapability = createRuntimeConfigCapability(activeGateway);
  const agentsService = agentsCapability(async () => ({ agentId: "main", workspace: "main", files: [] }));
  const contextInstance = { ...pageContext(activeGateway, agentsService), runtimeConfig: runtimeConfigCapability };

  return {
    configWrite: writeOperationDeferred,
    request: requestHandlerSpy,
    client: clientMock,
    currentGateway: activeGateway,
    runtimeConfig: runtimeConfigCapability,
    context: contextInstance,
  };
}

async function queueIdentityBehindConfig(fixtureInstance: ReturnType<typeof createAdmissionFixture>) {
  await fixtureInstance.runtimeConfig.ensureLoaded();
  const pageInstance = createAgentsPage(fixtureInstance.context);

  fixtureInstance.runtimeConfig.patchForm(["pending"], true);
  pageInstance.read().overview.onIdentityFieldChange("name", "Retained main-agent draft");
  pageInstance.read().overview.onIdentitySave();

  await waitForFast(() =>
    expect(fixtureInstance.request).toHaveBeenCalledWith("config.set", expect.anything()),
  );
  expect(fixtureInstance.request).not.toHaveBeenCalledWith("agents.update", expect.anything());
  return pageInstance;
}

it("restores and saves a main-agent draft after route teardown on the original Gateway", async () => {
  const fixture = createAdmissionFixture();
  try {
    const firstPage = await queueIdentityBehindConfig(fixture);
    firstPage.dispose();

    const restoredPage = createAgentsPage(fixture.context);
    expect(restoredPage.read().readData().identityDraft.name).toBe("Retained main-agent draft");

    fixture.configWrite.resolve({});
    await waitForFast(() =>
      expect(fixture.request).toHaveBeenCalledWith("agents.update", {
        agentId: "main",
        name: "Retained main-agent draft",
      }),
    );
  } finally {
    fixture.runtimeConfig.dispose();
  }
});

it.each(["profile", "Gateway", "permission"] as const)(
  "does not dispatch a retained identity draft after %s authority changes during real admission",
  async (authorityChangeType) => {
    const fixture = createAdmissionFixture();
    try {
      const page = await queueIdentityBehindConfig(fixture);
      const mutationSettledPromise = fixture.runtimeConfig.runExternalMutation(async () => true);

      if (authorityChangeType === "profile") {
        page.dispose();
        fixture.currentGateway.snapshot.selfUser = { id: "second-operator" };
        const secondPage = createAgentsPage(fixture.context);
        expect(secondPage.read().readData().identityDraft.name).toBeNull();
      } else if (authorityChangeType === "Gateway") {
        page.dispose();
        const nextClient = { request: vi.fn() } as unknown as GatewayBrowserClient;
        emitGatewaySnapshot(fixture.currentGateway, snapshot(nextClient));
        const secondPage = createAgentsPage(fixture.context);
        expect(secondPage.read().readData().identityDraft.name).toBeNull();
      } else {
        fixture.currentGateway.snapshot.hello = gatewayHelloForMethods(
          ["agents.update", "config.set"],
          ["operator.read"],
        );
      }

      fixture.configWrite.resolve({});
      await mutationSettledPromise;
      expect(fixture.request).not.toHaveBeenCalledWith("agents.update", expect.anything());
    } finally {
      fixture.runtimeConfig.dispose();
    }
  },
);
