import { describe, expect, it, vi } from "vitest";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import type { SkillStatusReport } from "../../../../api/types.ts";
import type { ApplicationContext } from "../../../../app/context.ts";
import { configSnapshot } from "../../../../lib/config/config-snapshot.test-support.ts";
import {
  createRuntimeConfigCapability,
  type RuntimeConfigCapability,
} from "../../../../lib/config/runtime-config-capability.ts";
import { createTestGatewayClient } from "../../../../test-helpers/gateway-client.ts";
import { createSkill } from "../../../../pages/skills/view.test-support.ts";
import { createAgentConfigActions } from "../../../../pages/agents/agent-config-actions.ts";
import { createAgentsPageLifetime } from "../../../../pages/agents/agents-page-lifetime.ts";
import type { AgentSkillsState } from "../AgentToolsSkillsContracts.ts";
import { createAgentSkillsReset } from "../AgentSkillsService.ts";

describe("Agent Skills Configuration Actions", () => {
  it("snapshots reported skills without learned Workshop skills on the first toggle", async () => {
    const mockReportData: SkillStatusReport = {
      workspaceDir: "/tmp/workspace",
      managedSkillsDir: "/tmp/skills",
      skills: [
        createSkill({ name: "github", source: "zavorth-bundled" }),
        createSkill({ name: "weather", source: "zavorth-managed" }),
        createSkill({ name: "actual-budget-operations", source: "zavorth-workshop" }),
      ],
    };
    const testClient = createTestGatewayClient(async () => configSnapshot({}));
    const runtimeConfigCapability = createRuntimeConfigCapability({
      snapshot: { client: testClient, phase: "connected", sessionKey: "main" },
      subscribe: () => () => undefined,
    });

    try {
      await runtimeConfigCapability.ensureLoaded();
      const configurationActions = createAgentConfigActions({
        getRuntimeConfig: () => runtimeConfigCapability,
        getReport: () => mockReportData,
        canUpdate: () => true,
        onPrimaryChanged: () => undefined,
      }).skills;
      configurationActions.onToggle("main", "weather", false);

      expect(runtimeConfigCapability.state.configForm).toEqual({
        agents: { entries: { main: { skills: ["github"] } } },
      });
    } finally {
      runtimeConfigCapability.dispose();
    }
  });
});

describe("Agent Skills Reset Domain Coordinator", () => {
  function createResetFixtureHarness(entryTargetKey: string, isCurrentValidator = () => true) {
    const mockPatchDelegate = vi.fn(async () => true);
    const mockRuntimeConfigCapability = {
      agentEntry: vi.fn(() => ({
        path: ["agents", "entries", entryTargetKey],
        entry: { skills: ["coding-agent"] },
      })),
      patch: mockPatchDelegate,
    } as unknown as RuntimeConfigCapability;

    const mockClientInstance = {} as GatewayBrowserClient;
    const mockAgentsAuthority = {} as ApplicationContext["agents"];
    const reactiveSkillsState: AgentSkillsState = {
      client: mockClientInstance,
      connected: true,
      requestGeneration: 1,
      agentSkillsRead: null,
      agentSkillsReport: null,
      agentSkillsAgentId: null,
    };
    const onUpdatedNotification = vi.fn();
    const skillsResetHandler = createAgentSkillsReset({
      retired: createAgentsPageLifetime().retired,
      state: reactiveSkillsState,
      context: { agents: mockAgentsAuthority, runtimeConfig: mockRuntimeConfigCapability },
      canReset: () => true,
      isCurrent: isCurrentValidator,
      onUpdated: onUpdatedNotification,
    });
    return {
      reset: skillsResetHandler,
      patch: mockPatchDelegate,
      onUpdated: onUpdatedNotification,
    };
  }

  it("deletes the authored allowlist through an explicit config patch", async () => {
    const { reset, patch, onUpdated } = createResetFixtureHarness("Research");
    await reset.clear("research");

    expect(patch).toHaveBeenCalledWith({
      raw: { agents: { entries: { Research: { skills: null } } } },
      note: "Reset agent skills to inherited defaults",
      replacePaths: ["agents.entries.Research.skills"],
      canDispatch: expect.any(Function),
    });
    expect(onUpdated).toHaveBeenCalledWith("research");
  });

  it("does not queue a patch after its caller becomes stale", async () => {
    const isCurrentPredicate = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
    const { reset, patch } = createResetFixtureHarness("main", isCurrentPredicate);

    await reset.clear("main");
    expect(patch).not.toHaveBeenCalled();
  });
});
