// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import type { ApplicationGatewayPhase } from "../../../../app/gateway.ts";
import { createRuntimeConfigCapability } from "../../../../lib/config/runtime-config-capability.ts";
import { createAgentConfigActions } from "../AgentConfigActionsService.ts";

function assembleMockRuntimeConfig(configPayload: Record<string, unknown>) {
  const simulatedClient = {
    request: vi.fn(async (opName: string) =>
      opName === "config.get"
        ? {
            sourceConfig: configPayload,
            hash: "test-hash-1",
            valid: true,
            issues: [],
          }
        : { hash: "test-hash-2" },
    ),
  } as unknown as GatewayBrowserClient;

  const currentSnapshot = {
    client: simulatedClient,
    phase: "connected" as ApplicationGatewayPhase,
    sessionKey: "main",
  };

  return createRuntimeConfigCapability({
    snapshot: currentSnapshot,
    subscribe: () => () => undefined,
  });
}

function resolveModelActions(runtimeConfigInstance: ReturnType<typeof assembleMockRuntimeConfig>) {
  return createAgentConfigActions({
    getRuntimeConfig: () => runtimeConfigInstance,
    getReport: () => null,
    canUpdate: () => true,
    onPrimaryChanged: () => undefined,
  }).models;
}

describe("agent model config sovereign domain", () => {
  it("authenticates target agent identity and modification rights before staging changes", async () => {
    const primaryAgentConfig = assembleMockRuntimeConfig({ agents: { entries: { main: {} } } });
    const alternativeAgentConfig = assembleMockRuntimeConfig({ agents: { entries: { scout: {} } } });
    await Promise.all([primaryAgentConfig.ensureLoaded(), alternativeAgentConfig.ensureLoaded()]);

    let activeConfigRef = primaryAgentConfig;
    let currentlySelectedAgent = "main";
    let isMutationPermitted = true;
    const primaryChangeObserver = vi.fn();

    const configActionSuite = createAgentConfigActions({
      getRuntimeConfig: () => activeConfigRef,
      getReport: () => null,
      canUpdate: (id) => isMutationPermitted && id === currentlySelectedAgent,
      onPrimaryChanged: primaryChangeObserver,
    }).models;

    activeConfigRef = alternativeAgentConfig;
    currentlySelectedAgent = "scout";

    configActionSuite.onModelChange("main", "fixture/chat");
    configActionSuite.onDecisionModelChange("main", "typesafe/jev-latest");
    configActionSuite.onModelFallbacksChange("main", ["fixture/fallback"]);

    isMutationPermitted = false;
    configActionSuite.onModelChange("scout", "fixture/chat");
    configActionSuite.onDecisionModelChange("scout", "typesafe/jev-latest");
    configActionSuite.onModelFallbacksChange("scout", ["fixture/fallback"]);

    expect(primaryAgentConfig.state.configFormDirty).toBe(false);
    expect(alternativeAgentConfig.state.configFormDirty).toBe(false);
    expect(primaryChangeObserver).not.toHaveBeenCalled();

    isMutationPermitted = true;
    configActionSuite.onModelChange("scout", "fixture/chat");
    configActionSuite.onDecisionModelChange("scout", "");
    configActionSuite.onModelFallbacksChange("scout", ["fixture/fallback"]);

    expect(alternativeAgentConfig.state.configForm).toEqual({
      agents: {
        entries: {
          scout: {
            model: { primary: "fixture/chat", fallbacks: ["fixture/fallback"] },
            decisionModel: "",
          },
        },
      },
    });
    expect(primaryAgentConfig.state.configFormDirty).toBe(false);
    expect(primaryChangeObserver).toHaveBeenCalledOnce();

    primaryAgentConfig.dispose();
    alternativeAgentConfig.dispose();
  });

  it("distinguishes explicit decision model clearing from inherited state without corrupting other fields", async () => {
    const agentDefaults = { decisionModel: "typesafe/jev-latest", model: "openai/gpt-5.4" };
    const configManager = assembleMockRuntimeConfig({ agents: { defaults: agentDefaults } });
    await configManager.ensureLoaded();

    resolveModelActions(configManager).onDecisionModelChange("main", null);
    expect(configManager.state.configFormDirty).toBe(false);

    resolveModelActions(configManager).onDecisionModelChange("main", "");
    expect(configManager.state.configForm).toEqual({
      agents: { defaults: agentDefaults, entries: { main: { decisionModel: "" } } },
    });

    resolveModelActions(configManager).onDecisionModelChange("main", "typesafe/jev-preview");
    expect(configManager.state.configForm).toEqual({
      agents: { defaults: agentDefaults, entries: { main: { decisionModel: "typesafe/jev-preview" } } },
    });

    resolveModelActions(configManager).onDecisionModelChange("main", null);
    expect(configManager.state.configForm).toEqual({
      agents: { defaults: agentDefaults, entries: { main: {} } },
    });

    configManager.dispose();
  });

  it("persists primary and fallback alterations through keyed entries structure", async () => {
    const configManager = assembleMockRuntimeConfig({
      agents: {
        defaults: { model: { primary: "openai/gpt-5.4" } },
        entries: { main: {} },
      },
    });
    await configManager.ensureLoaded();

    resolveModelActions(configManager).onModelChange("main", "anthropic/claude-sonnet-4-6");
    resolveModelActions(configManager).onModelFallbacksChange("main", ["openai/gpt-5.4"]);

    expect(configManager.state.configForm).toEqual({
      agents: {
        defaults: { model: { primary: "openai/gpt-5.4" } },
        entries: {
          main: {
            model: {
              primary: "anthropic/claude-sonnet-4-6",
              fallbacks: ["openai/gpt-5.4"],
            },
          },
        },
      },
    });
    expect(configManager.state.configForm?.agents).not.toHaveProperty("list");
    configManager.dispose();
  });

  it("maintains inherited primary model and baseline defaults when modifying fallbacks list", async () => {
    const baseDefaults = { model: { primary: "openai/gpt-5.4", fallbacks: ["google/gemini-3-pro"] } };
    const configManager = assembleMockRuntimeConfig({
      agents: { defaults: baseDefaults, entries: { main: {} } },
    });
    await configManager.ensureLoaded();

    resolveModelActions(configManager).onModelFallbacksChange("main", [
      "google/gemini-3-pro",
      "anthropic/claude-sonnet-4-6",
    ]);

    expect(configManager.state.configForm).toEqual({
      agents: {
        defaults: baseDefaults,
        entries: {
          main: {
            model: { fallbacks: ["google/gemini-3-pro", "anthropic/claude-sonnet-4-6"] },
          },
        },
      },
    });
    configManager.dispose();
  });

  it.each([
    {
      scenarioTitle: "an inherited primary",
      defaultModel: { primary: "openai/gpt-5.4", fallbacks: ["google/gemini-3-pro"] },
      agentModel: { fallbacks: ["anthropic/claude-sonnet-4-6"] },
      expectedOutcome: { fallbacks: [] },
    },
    {
      scenarioTitle: "an authored primary",
      defaultModel: { primary: "google/gemini-3-pro" },
      agentModel: { primary: "openai/gpt-5.4", fallbacks: ["anthropic/claude-sonnet-4-6"] },
      expectedOutcome: { primary: "openai/gpt-5.4", fallbacks: [] },
    },
  ])(
    "preserves an explicitly cleared fallback array in context of $scenarioTitle",
    async ({ defaultModel, agentModel, expectedOutcome }) => {
      const globalDefaults = { model: defaultModel };
      const adjacentAgent = { model: "google/gemini-3-pro" };
      const configManager = assembleMockRuntimeConfig({
        agents: {
          defaults: globalDefaults,
          entries: { main: { name: "Main", model: agentModel }, other: adjacentAgent },
        },
      });
      await configManager.ensureLoaded();

      resolveModelActions(configManager).onModelFallbacksChange("main", []);

      expect(configManager.state.configForm).toEqual({
        agents: {
          defaults: globalDefaults,
          entries: {
            main: { name: "Main", model: expectedOutcome },
            other: adjacentAgent,
          },
        },
      });
      configManager.dispose();
    },
  );

  it("instantiates an empty override for implicit agent record upon explicit fallback clearing", async () => {
    const globalDefaults = { model: { fallbacks: ["google/gemini-3-pro"] } };
    const configManager = assembleMockRuntimeConfig({ agents: { defaults: globalDefaults } });
    await configManager.ensureLoaded();
    expect(configManager.state.configForm).toEqual({ agents: { defaults: globalDefaults } });
    expect(configManager.state.configFormDirty).toBe(false);

    resolveModelActions(configManager).onModelFallbacksChange("main", []);

    expect(configManager.state.configForm).toEqual({
      agents: { defaults: globalDefaults, entries: { main: { model: { fallbacks: [] } } } },
    });
    configManager.dispose();
  });

  it.each([{ fallbacks: ["openai/gpt-5.4"] }, { fallbacks: [] }])(
    "retains custom fallbacks $fallbacks when primary model is explicitly removed",
    async ({ fallbacks }) => {
      const configManager = assembleMockRuntimeConfig({
        agents: {
          defaults: { model: { primary: "openai/gpt-5.4" } },
          entries: {
            main: {
              model: { primary: "anthropic/claude-sonnet-4-6", fallbacks },
            },
          },
        },
      });
      await configManager.ensureLoaded();

      resolveModelActions(configManager).onModelChange("main", null);

      expect(configManager.state.configForm).toEqual({
        agents: {
          defaults: { model: { primary: "openai/gpt-5.4" } },
          entries: {
            main: { model: { fallbacks } },
          },
        },
      });
      configManager.dispose();
    },
  );

  it("completely strips the model node when removing a primary model that lacks fallback entries", async () => {
    const configManager = assembleMockRuntimeConfig({
      agents: {
        entries: { main: { model: "anthropic/claude-sonnet-4-6" } },
      },
    });
    await configManager.ensureLoaded();

    resolveModelActions(configManager).onModelChange("main", null);

    expect(configManager.state.configForm).toEqual({
      agents: { entries: { main: {} } },
    });
    configManager.dispose();
  });
});
