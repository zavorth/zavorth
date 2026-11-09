/* @vitest-environment jsdom */

import { expect, it, vi } from "vitest";
import { configSnapshot } from "../../../../lib/config/config-snapshot.test-support.ts";
import { createRuntimeConfigCapability } from "../../../../lib/config/runtime-config-capability.ts";
import { createTestGatewayClient } from "../../../../test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { waitForFast } from "../../../../test-helpers/wait-for.ts";
import {
  agentsCapability,
  agentsRouteData,
  createAgentsPage,
  gateway,
  pageContext,
  snapshot,
} from "./AgentPageTestSupport.ts";

it("activates editing from a display-only snapshot before Agents skill and model changes", async () => {
  const initialConfigMock = configSnapshot({
    agents: { entries: { main: { model: "fixture/initial", skills: ["weather"] } } },
  });

  const requestSpy = vi.fn(async (methodName: string) => {
    if (methodName === "config.get" || methodName === "config.set") {
      return initialConfigMock;
    }
    if (methodName === "skills.status") {
      return {
        workspaceDir: "/synthetic/workspace",
        managedSkillsDir: "/synthetic/skills",
        skills: [],
      };
    }
    throw new Error(`Unexpected request: ${methodName}`);
  });

  const testClient = createTestGatewayClient(requestSpy);
  const activeGateway = gateway({
    ...snapshot(testClient),
    hello: gatewayHelloForMethods(["config.get", "config.set", "skills.status"]),
  });

  const runtimeConfigCapability = createRuntimeConfigCapability(activeGateway);
  let activePageHandle: ReturnType<typeof createAgentsPage> | undefined;

  try {
    await runtimeConfigCapability.ensureDisplayLoaded();
    expect(runtimeConfigCapability.state.configForm).toBeNull();

    const agentsService = agentsCapability(async () => ({ agentId: "main", workspace: "", files: [] }));
    const runtimeContext = { ...pageContext(activeGateway, agentsService), runtimeConfig: runtimeConfigCapability };

    activePageHandle = createAgentsPage(runtimeContext, {
      ...agentsRouteData(
        activeGateway,
        agentsService.state.agentsList,
        "main",
        runtimeContext.settingsAgentSelection,
      ),
      panel: "skills",
    });

    await waitForFast(() => expect(runtimeConfigCapability.state.configLoading).toBe(false));

    activePageHandle.read().agentSkills.onToggle("main", "weather", false);
    activePageHandle.read().overview.onModelChange("main", "fixture/selected");

    expect(runtimeConfigCapability.state.configForm).toEqual({
      agents: { entries: { main: { model: "fixture/selected", skills: [] } } },
    });
    expect(runtimeConfigCapability.state.configFormDirty).toBe(true);
    expect(requestSpy.mock.calls.filter(([m]) => m === "config.get")).toHaveLength(1);
  } finally {
    activePageHandle?.dispose();
    runtimeConfigCapability.dispose();
  }
});
