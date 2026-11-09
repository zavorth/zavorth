/* @vitest-environment jsdom */

import { expect, it, vi } from "vitest";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { waitForFast } from "../../../../test-helpers/wait-for.ts";
import {
  agentsCapability,
  createAgentsPage,
  gateway,
  pageContext,
  snapshot,
} from "./AgentPageTestSupport.ts";

function createIdentityTestContext(requestMethod: GatewayBrowserClient["request"]) {
  const simulatedClient = { request: requestMethod } as GatewayBrowserClient;
  const agentsService = agentsCapability(async () => ({ agentId: "main", workspace: "main", files: [] }));
  const contextInstance = pageContext(gateway(snapshot(simulatedClient)), agentsService);

  contextInstance.agentIdentity.invalidate = vi.fn();
  contextInstance.runtimeConfig.runExternalMutation = async (actionTask) => ({
    ok: true as const,
    value: await actionTask(simulatedClient),
    refresh: { ok: true as const },
  });

  return { client: simulatedClient, context: contextInstance };
}

it("debounces identity edits and automatically saves the latest name", async () => {
  const requestSpy = vi.fn(async () => ({}));
  const { context } = createIdentityTestContext(requestSpy as GatewayBrowserClient["request"]);
  const pageInstance = createAgentsPage(context);

  pageInstance.read().overview.onIdentityFieldChange("name", "First name");
  pageInstance.read().overview.onIdentityFieldChange("name", "Second name");

  await waitForFast(() =>
    expect(requestSpy).toHaveBeenCalledWith("agents.update", {
      agentId: "main",
      name: "Second name",
    }),
  );
  expect(requestSpy).toHaveBeenCalledOnce();
});

it("saves a newer edit after route teardown while an older save is in flight", async () => {
  const initialUpdateDeferred = createDeferred<object>();
  const requestSpy = vi.fn(async (methodName: string, callParams: { name?: string }) => {
    if (methodName === "agents.update" && callParams.name === "First name") {
      return initialUpdateDeferred.promise;
    }
    return {};
  });

  const { context } = createIdentityTestContext(requestSpy as GatewayBrowserClient["request"]);
  const firstPage = createAgentsPage(context);

  firstPage.read().overview.onIdentityFieldChange("name", "First name");
  firstPage.read().overview.onIdentitySave();
  await waitForFast(() => expect(requestSpy).toHaveBeenCalledOnce());

  firstPage.read().overview.onIdentityFieldChange("name", "Second name");
  firstPage.dispose();

  const secondPage = createAgentsPage(context);
  expect(secondPage.read().readData().identityDraft.name).toBe("Second name");
  expect(requestSpy).toHaveBeenCalledTimes(1);

  initialUpdateDeferred.resolve({});
  await waitForFast(() =>
    expect(requestSpy).toHaveBeenCalledWith("agents.update", {
      agentId: "main",
      name: "Second name",
    }),
  );
});

it("does not replay a retained draft into a different Gateway", () => {
  const primaryRequestSpy = vi.fn(async () => ({}));
  const { context } = createIdentityTestContext(primaryRequestSpy as GatewayBrowserClient["request"]);
  const firstPage = createAgentsPage(context);

  firstPage.read().overview.onIdentityFieldChange("name", "Private first-Gateway draft");
  firstPage.dispose();

  const secondaryRequestSpy = vi.fn(async () => ({}));
  const secondaryClient = { request: secondaryRequestSpy } as unknown as GatewayBrowserClient;
  Object.assign(context, { gateway: gateway(snapshot(secondaryClient)) });

  const secondPage = createAgentsPage(context);
  expect(secondPage.read().readData().identityDraft.name).toBeNull();
  expect(secondaryRequestSpy).not.toHaveBeenCalledWith("agents.update", expect.anything());
});

it("does not restore an unmounted draft after the operator profile changes", () => {
  const requestSpy = vi.fn(async () => ({}));
  const { context } = createIdentityTestContext(requestSpy as GatewayBrowserClient["request"]);
  context.gateway.snapshot.selfUser = { id: "first-operator" };

  const firstPage = createAgentsPage(context);
  firstPage.read().overview.onIdentityFieldChange("name", "Private first-profile draft");
  firstPage.dispose();

  context.gateway.snapshot.selfUser = { id: "second-operator" };
  const secondPage = createAgentsPage(context);
  expect(secondPage.read().readData().identityDraft.name).toBeNull();
  expect(requestSpy).not.toHaveBeenCalledWith("agents.update", expect.anything());
});
