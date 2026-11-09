import { pathForAgentPanel } from "../../../app-route-paths.ts";
import { DEFAULT_AGENT_PANEL, type AgentsPanel } from "../../../lib/agents/panels.ts";
import type { AgentsCanonicalRouteData, AgentsNavigationContext } from "./AgentRouteContracts.ts";

export class SovereignAgentRouteNavigator {
  public static reconcileCanonicalRoute(
    navContext: AgentsNavigationContext,
    routeDataInfo: AgentsCanonicalRouteData | undefined,
    currentNormalizedPath: string,
  ): string {
    const canonicalTarget = routeDataInfo?.canonicalLocation;
    if (!canonicalTarget) {
      return "";
    }

    const fullSourcePath = `${routeDataInfo.location.pathname}${routeDataInfo.location.search}${routeDataInfo.location.hash}`;
    if (currentNormalizedPath !== fullSourcePath) {
      navContext.replace("agents", canonicalTarget);
    }
    return fullSourcePath;
  }

  public static transitionToAgent(
    navContext: AgentsNavigationContext,
    targetAgentIdentifier: string,
    currentlyActiveAgentId: string | null,
    currentPanelTab: AgentsPanel,
  ): void {
    if (currentlyActiveAgentId === targetAgentIdentifier) {
      return;
    }

    const panelSegmentToKeep =
      currentPanelTab === DEFAULT_AGENT_PANEL ? null : currentPanelTab;

    navContext.navigate("agents", {
      pathname: pathForAgentPanel(
        targetAgentIdentifier,
        panelSegmentToKeep,
        navContext.basePath,
      ),
    });
  }

  public static transitionToPanel(
    navContext: AgentsNavigationContext,
    agentIdentifier: string | null,
    currentPanelTab: AgentsPanel,
    destinationPanelTab: AgentsPanel,
  ): void {
    if (!agentIdentifier || destinationPanelTab === currentPanelTab) {
      return;
    }

    navContext.navigate("agents", {
      pathname: pathForAgentPanel(
        agentIdentifier,
        destinationPanelTab,
        navContext.basePath,
      ),
    });
  }
}

export function syncAgentsCanonicalLocation(
  context: AgentsNavigationContext,
  routeData: AgentsCanonicalRouteData | undefined,
  normalizedLocation: string,
): string {
  return SovereignAgentRouteNavigator.reconcileCanonicalRoute(context, routeData, normalizedLocation);
}

export function navigateToAgent(
  context: AgentsNavigationContext,
  agentId: string,
  selectedAgentId: string | null,
  activePanel: AgentsPanel,
): void {
  SovereignAgentRouteNavigator.transitionToAgent(context, agentId, selectedAgentId, activePanel);
}

export function navigateToAgentPanel(
  context: AgentsNavigationContext,
  agentId: string | null,
  activePanel: AgentsPanel,
  panel: AgentsPanel,
): void {
  SovereignAgentRouteNavigator.transitionToPanel(context, agentId, activePanel, panel);
}
