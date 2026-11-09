import { describe, expect, it, vi } from "vitest";
import type { ApplicationContext } from "../../../../app/context.ts";
import {
  navigateToAgent,
  navigateToAgentPanel,
  syncAgentsCanonicalLocation,
} from "../AgentRouteNavigationService.ts";

function createMockNavigationContext() {
  return {
    basePath: "/ui",
    navigate: vi.fn(),
    replace: vi.fn(),
  } as unknown as Pick<ApplicationContext, "basePath" | "navigate" | "replace">;
}

describe("Agents route navigation sovereign domain", () => {
  it("preserves the files panel when switching agents", () => {
    const targetPanel = "files";
    const navigationContext = createMockNavigationContext();

    navigateToAgent(navigationContext, "research", "main", targetPanel);
    expect(navigationContext.navigate).toHaveBeenCalledWith("agents", {
      pathname: `/ui/settings/agents/research/${targetPanel}`,
    });

    navigateToAgentPanel(navigationContext, "main", "tools", "memory");
    expect(navigationContext.navigate).toHaveBeenCalledWith("agents", {
      pathname: "/ui/settings/agents/main/memory",
    });
  });

  it("uses the concise agent path for the default panel and ignores no-op selections", () => {
    const navigationContext = createMockNavigationContext();

    navigateToAgent(navigationContext, "research", "main", "overview");
    expect(navigationContext.navigate).toHaveBeenCalledWith("agents", {
      pathname: "/ui/settings/agents/research",
    });

    navigateToAgent(navigationContext, "main", "main", "overview");
    navigateToAgentPanel(navigationContext, "main", "overview", "overview");
    expect(navigationContext.navigate).toHaveBeenCalledOnce();
  });

  it("performs at most one replace per legacy source location", () => {
    const navigationContext = createMockNavigationContext();
    const routeDataSnapshot = {
      location: {
        pathname: "/ui/settings/agents",
        search: "?agent=research&probe=1",
        hash: "#files",
      },
      canonicalLocation: {
        pathname: "/ui/settings/agents/research",
        search: "?probe=1",
        hash: "#files",
      },
    };

    const normalizedResult = syncAgentsCanonicalLocation(navigationContext, routeDataSnapshot, "");
    expect(navigationContext.replace).toHaveBeenCalledOnce();
    expect(navigationContext.replace).toHaveBeenCalledWith("agents", routeDataSnapshot.canonicalLocation);

    expect(syncAgentsCanonicalLocation(navigationContext, routeDataSnapshot, normalizedResult)).toBe(
      normalizedResult,
    );
    expect(navigationContext.replace).toHaveBeenCalledOnce();
    expect(syncAgentsCanonicalLocation(navigationContext, undefined, normalizedResult)).toBe("");
  });
});
