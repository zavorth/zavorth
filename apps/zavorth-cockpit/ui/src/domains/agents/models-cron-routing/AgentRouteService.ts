import type { RouteLocation } from "@zavorth/uirouter";
import {
  agentRouteFromPath,
  INTERNAL_AGENT_PATH_PARAM,
  pathForAgentPanel,
  pathForRoute,
  restoreBridgedRouteLocation,
} from "../../../app-route-paths.ts";
import { defineSolidPage } from "../../../app-route-types.tsx";
import type { ApplicationContext } from "../../../app/context.ts";
import { DEFAULT_AGENT_PANEL } from "../../../lib/agents/panels.ts";
import type { AgentsRouteData } from "./AgentRouteContracts.ts";

export class SovereignAgentsRouteEngine {
  public static resolveAgentsLocation(sourceLocation: RouteLocation, basePath = "") {
    const unbridgedLoc = restoreBridgedRouteLocation(sourceLocation, INTERNAL_AGENT_PATH_PARAM);
    const parsedPath = agentRouteFromPath(unbridgedLoc.pathname, basePath);
    const queryEntries = new URLSearchParams(unbridgedLoc.search);
    const hasDeprecatedQueryParam = queryEntries.has("agent");
    const rawQueryAgent = queryEntries.get("agent")?.trim() ?? "";
    const sanitizedQueryAgent =
      rawQueryAgent && !rawQueryAgent.includes("/") && rawQueryAgent !== "." && rawQueryAgent !== ".."
        ? rawQueryAgent
        : null;

    queryEntries.delete("agent");
    const remainingQuery = queryEntries.toString();
    const effectiveAgentIdentifier = parsedPath?.agentId ?? sanitizedQueryAgent;

    const normalizedPath = parsedPath
      ? pathForAgentPanel(
          parsedPath.agentId,
          parsedPath.invalidPanel ? null : parsedPath.panelSegment,
          basePath,
        )
      : effectiveAgentIdentifier
        ? pathForAgentPanel(effectiveAgentIdentifier, null, basePath)
        : pathForRoute("agents", basePath);

    const canonicalLocation =
      hasDeprecatedQueryParam || parsedPath?.invalidPanel
        ? {
            pathname: normalizedPath,
            search: remainingQuery ? `?${remainingQuery}` : "",
            hash: unbridgedLoc.hash,
          }
        : undefined;

    return {
      location: unbridgedLoc,
      requestedAgentId: effectiveAgentIdentifier,
      panel: parsedPath?.panel ?? DEFAULT_AGENT_PANEL,
      ...(canonicalLocation ? { canonicalLocation } : {}),
    };
  }

  public static buildPageDefinition() {
    return defineSolidPage<"agents", ApplicationContext, AgentsRouteData>(
      "agents",
      () => import("../../../pages/agents/agents-page.tsx").then(({ AgentsPage }) => AgentsPage),
      {
        gcTime: 0,
        preloadGcTime: 0,
        loaderDeps: (appContext: ApplicationContext, incomingRoute: RouteLocation) => {
          const resolvedData = this.resolveAgentsLocation(incomingRoute, appContext.basePath).location;
          return `${resolvedData.pathname}\u0000${resolvedData.search}\u0000${resolvedData.hash}\u0000${appContext.settingsAgentSelection.intentRevision}`;
        },
        loader: async (
          appContext: ApplicationContext,
          { location: currentRoute }: { location: RouteLocation },
        ): Promise<AgentsRouteData> => {
          const locationMetadata = this.resolveAgentsLocation(currentRoute, appContext.basePath);
          const selectionState = appContext.settingsAgentSelection;
          const currentIntentRevision = selectionState.intentRevision;

          if (!appContext.agents.state.agentsList) {
            await appContext.agents.ensureList();
          }

          return {
            ...locationMetadata,
            settingsAgentSelection: selectionState,
            selectionIntentRevision: currentIntentRevision,
          };
        },
      },
    );
  }
}

export const page = SovereignAgentsRouteEngine.buildPageDefinition();
