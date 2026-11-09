import { createRouter, type RouteLocation } from "@zavorth/uirouter";
import { describe, expect, it, vi } from "vitest";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import type { AgentsListResult } from "../../../../api/types.ts";
import { INTERNAL_AGENT_PATH_PARAM } from "../../../../app-route-paths.ts";
import { makeBootRoster } from "../../../../app/bootstrap.test-support.ts";
import type { ApplicationContext } from "../../../../app/context.ts";
import { createAgentCapability } from "../../../../lib/agents/index.ts";
import {
  agentsCapability,
  gateway,
  pageContext,
  settingsSelection,
  snapshot,
} from "../../../../pages/agents/agents-page.test-support.ts";
import { createRouteLoaderOptions } from "../../../../test-helpers/route-loader-options.ts";
import type { AgentsRouteData } from "../AgentRouteContracts.ts";
import { page } from "../AgentRouteService.ts";

const mockedAgentsCatalog: AgentsListResult = makeBootRoster({
  agents: [
    { id: "main", name: "Main" },
    { id: "ordinary-looking-id", kind: "system", name: "System" },
    { id: "research", name: "Research" },
  ],
});

function createLocationRecord(urlPath: string): RouteLocation {
  const urlObject = new URL(urlPath, "https://control.test");
  return { pathname: urlObject.pathname, search: urlObject.search, hash: urlObject.hash };
}

async function executeRouteLoader(urlAddress: string, rootBasePath = "") {
  const parsedTarget = new URL(urlAddress, "https://control.test");
  const requestHandlerSpy = vi.fn(async () => mockedAgentsCatalog);
  const activeGatewayInstance = gateway(
    snapshot({ request: requestHandlerSpy } as unknown as GatewayBrowserClient),
  );
  const agentCapabilityHandle = createAgentCapability(activeGatewayInstance);
  const contextInstance = {
    basePath: rootBasePath,
    gateway: activeGatewayInstance,
    settingsAgentSelection: settingsSelection(null),
    agents: agentCapabilityHandle,
  } as unknown as ApplicationContext;

  if (!page.loader) {
    throw new Error("agents route has no loader registered");
  }

  const loadedRouteResult = (await page.loader(
    contextInstance,
    createRouteLoaderOptions(
      {
        pathname: parsedTarget.pathname,
        search: parsedTarget.search,
        hash: parsedTarget.hash,
      },
      `${parsedTarget.pathname}\u0000${parsedTarget.search}\u0000${parsedTarget.hash}`,
      "preload",
    ),
  )) as AgentsRouteData;

  expect(requestHandlerSpy).toHaveBeenCalledExactlyOnceWith("agents.list", {
    includeSessionPlacement: true,
  });
  expect(agentCapabilityHandle.state.agentsList).toBe(mockedAgentsCatalog);
  agentCapabilityHandle.dispose();

  return {
    location: loadedRouteResult.location,
    requestedAgentId: loadedRouteResult.requestedAgentId,
    panel: loadedRouteResult.panel,
    ...(loadedRouteResult.canonicalLocation
      ? { canonicalLocation: loadedRouteResult.canonicalLocation }
      : {}),
  };
}

describe("agents route sovereign domain", () => {
  it("retires selection receipts while preserving the warm roster, module, and user intent", async () => {
    const agentsFixture = agentsCapability(async () => ({ agentId: "main", workspace: "", files: [] }));
    agentsFixture.state.agentsList = mockedAgentsCatalog;
    const testContext = {
      ...pageContext(gateway(snapshot(null, false)), agentsFixture),
      basePath: "",
    };
    const selectionHandle = testContext.settingsAgentSelection;
    const componentRendererMock = vi.fn(async () => ({ renderSolid: () => null }));
    const loaderProxy = vi.fn<NonNullable<typeof page.loader>>(page.loader);
    const routerEngine = createRouter({
      routes: [{ ...page, component: componentRendererMock, loader: loaderProxy }],
    });

    try {
      expect(componentRendererMock).not.toHaveBeenCalled();

      for (const targetId of ["main", "research", "main", "main"]) {
        selectionHandle.set(targetId);
        await routerEngine.navigate(
          "agents",
          testContext,
          {},
          createLocationRecord(`/settings/agents/${targetId}`),
        );
        expect(routerEngine.getState().cachedMatches).toHaveLength(0);
        expect(routerEngine.getState().matches[0]?.data).toMatchObject({
          requestedAgentId: targetId,
          settingsAgentSelection: selectionHandle,
          selectionIntentRevision: selectionHandle.intentRevision,
        });
      }
      expect(componentRendererMock).toHaveBeenCalledTimes(1);

      selectionHandle.set("research");
      const targetDestination = createLocationRecord("/settings/agents/research");
      const preloadParameters = new URLSearchParams({
        [INTERNAL_AGENT_PATH_PARAM]: targetDestination.pathname,
      });

      loaderProxy.mockClear();
      await routerEngine.preloadLocation(
        createLocationRecord(`/settings/agents?${preloadParameters}`),
        testContext,
      );
      expect(loaderProxy).toHaveBeenCalledTimes(1);
      expect(loaderProxy.mock.calls[0]?.[1].cause).toBe("preload");
      expect(routerEngine.getState().cachedMatches).toHaveLength(0);

      await routerEngine.navigate("agents", testContext, {}, targetDestination);
      expect(loaderProxy).toHaveBeenCalledTimes(2);
      expect(routerEngine.getState().cachedMatches).toHaveLength(0);
      expect(routerEngine.getState().matches[0]?.data).toMatchObject({
        requestedAgentId: "research",
        selectionIntentRevision: selectionHandle.intentRevision,
      });
      expect(componentRendererMock).toHaveBeenCalledTimes(1);
      expect(agentsFixture.ensureList).not.toHaveBeenCalled();
    } finally {
      routerEngine.stop();
    }
  });

  it("preserves requested agent and panel when the roster loads on a cold deep link", async () => {
    const outcome = await executeRouteLoader("/settings/agents/research/tools");

    expect(outcome.requestedAgentId).toBe("research");
    expect(outcome.panel).toBe("tools");
    expect(outcome.canonicalLocation).toBeUndefined();
  });

  it.each([
    ["/settings/agents", null, "overview"],
    ["/settings/agents/research", "research", "overview"],
    ["/settings/agents/research/overview", "research", "overview"],
    ["/settings/agents/research/files", "research", "files"],
  ] as const)("reads %s without rewriting it", async (sourceUrl, expectedAgentId, expectedPanel) => {
    const outcome = await executeRouteLoader(sourceUrl);
    expect(outcome).toMatchObject({
      requestedAgentId: expectedAgentId,
      panel: expectedPanel,
      location: createLocationRecord(sourceUrl),
    });
    expect(outcome.canonicalLocation).toBeUndefined();
  });

  it("normalizes a legacy agent query once and preserves other URL state", async () => {
    expect(await executeRouteLoader("/settings/agents?agent=team.writer&probe=1#catalog")).toEqual({
      location: createLocationRecord("/settings/agents?agent=team.writer&probe=1#catalog"),
      requestedAgentId: "team.writer",
      panel: "overview",
      canonicalLocation: createLocationRecord("/settings/agents/team%2Ewriter?probe=1#catalog"),
    });
  });

  it("prefers a canonical path over a stale legacy query", async () => {
    expect(await executeRouteLoader("/settings/agents/research/tools?agent=main&probe=1")).toEqual({
      location: createLocationRecord("/settings/agents/research/tools?agent=main&probe=1"),
      requestedAgentId: "research",
      panel: "tools",
      canonicalLocation: createLocationRecord("/settings/agents/research/tools?probe=1"),
    });
  });

  it("normalizes an unknown panel to the agent default panel path", async () => {
    expect(await executeRouteLoader("/ui/settings/agents/research/unknown?probe=1#files", "/ui")).toEqual({
      location: createLocationRecord("/ui/settings/agents/research/unknown?probe=1#files"),
      requestedAgentId: "research",
      panel: "overview",
      canonicalLocation: createLocationRecord("/ui/settings/agents/research?probe=1#files"),
    });
  });

  it("drops a legacy slash-containing agent id to the bare route", async () => {
    expect(await executeRouteLoader("/settings/agents?agent=team%2Fwriter")).toEqual({
      location: createLocationRecord("/settings/agents?agent=team%2Fwriter"),
      requestedAgentId: null,
      panel: "overview",
      canonicalLocation: createLocationRecord("/settings/agents"),
    });
  });

  it.each([".", ".."])('drops the legacy dot-segment agent id "%s"', async (segmentValue) => {
    expect(await executeRouteLoader(`/settings/agents?agent=${encodeURIComponent(segmentValue)}`)).toEqual({
      location: createLocationRecord(`/settings/agents?agent=${encodeURIComponent(segmentValue)}`),
      requestedAgentId: null,
      panel: "overview",
      canonicalLocation: createLocationRecord("/settings/agents"),
    });
  });

  it("recovers the dynamic pathname without leaking the internal router parameter", async () => {
    expect(
      await executeRouteLoader(
        "/settings/agents?__zavorthAgentPath=%2Fsettings%2Fagents%2Fresearch%2Fmemory&probe=1",
      ),
    ).toEqual({
      location: createLocationRecord("/settings/agents/research/memory?probe=1"),
      requestedAgentId: "research",
      panel: "memory",
    });
  });
});
