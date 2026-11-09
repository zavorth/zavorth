import { flush } from "solid-js";
import { vi } from "vitest";
import type { ToolsCatalogResult, ToolsEffectiveResult } from "../../../../api/types.ts";
import { githubIdentityViewFixture } from "../../../../features/github-connections/github-identity.test-support.ts";
import { createAgentViewTestProps } from "../../../../pages/agents/agents-view.test-helpers.ts";
import type { AgentToolsPanelComponent } from "../AgentToolsPanelComponent.tsx";

type TestFixtureParameters = Parameters<typeof AgentToolsPanelComponent>[0] & {
  catalog: ToolsCatalogResult | null;
  effective: ToolsEffectiveResult | null;
};

export function openToolGroups(parentElement: HTMLElement) {
  for (const groupNode of parentElement.querySelectorAll<HTMLDetailsElement>(".agent-tools-group")) {
    groupNode.open = true;
    groupNode.dispatchEvent(new Event("toggle"));
  }
  flush();
}

export function createBaseParams(parameterOverrides: Partial<TestFixtureParameters> = {}): TestFixtureParameters {
  const githubIdentitySnapshot = githubIdentityViewFixture();
  return {
    readData() {
      return { ...createAgentViewTestProps().readData(), ...this };
    },
    agentId: "main",
    canUpdateConfig: true,
    configForm: {
      agents: {
        entries: { main: { tools: { profile: "full" } } },
      },
    } as Record<string, unknown>,
    configLoading: false,
    configSaving: false,
    configDirty: false,
    catalog: null,
    readCatalog() {
      return this.catalog;
    },
    catalogRequest: null,
    onRetryCatalog: vi.fn(),
    effective: null,
    readEffective() {
      return this.effective;
    },
    get effectivePreview() {
      return this.effective;
    },
    effectiveRequest: null,
    runtimeSessionKey: "main",
    runtimeSessionMatchesSelectedAgent: true,
    githubIdentity: githubIdentitySnapshot,
    onOpenGitHubConnections: vi.fn(),
    onProfileChange: () => undefined,
    onOverridesChange: () => undefined,
    ...parameterOverrides,
  };
}

export function createReadToolCatalog(targetAgentId = "main", primaryToolLabel = "read"): ToolsCatalogResult {
  return {
    agentId: targetAgentId,
    profiles: [{ id: "full", label: "Full" }],
    groups: [
      {
        id: "files",
        label: "Files",
        source: "core",
        tools: [
          {
            id: primaryToolLabel,
            label: primaryToolLabel,
            description: primaryToolLabel === "read" ? "Read file contents" : primaryToolLabel,
            source: "core",
            defaultProfiles: ["full"],
          },
        ],
      },
    ],
  };
}
