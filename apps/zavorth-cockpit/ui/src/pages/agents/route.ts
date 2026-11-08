import type { RouteLocation } from "@zavorth/uirouter";
import {
  agentRouteFromPath,
  INTERNAL_AGENT_PATH_PARAM,
  pathForAgentPanel,
  pathForRoute,
  restoreBridgedRouteLocation,
} from "../../app-route-paths.ts";
import { defineSolidPage } from "../../app-route-types.tsx";
import type { ApplicationContext } from "../../app/context.ts";
import { DEFAULT_AGENT_PANEL } from "../../lib/agents/panels.ts";

export interface AgentsRouteData {
  location: RouteLocation;
  requestedAgentId: string | null;
  panel: string;
  canonicalLocation?: RouteLocation;
  settingsAgentSelection: ApplicationContext["settingsAgentSelection"];
  selectionIntentRevision: number;
}

/**
 * Sovereign factory extracting agent identity route parameters, panel tabs and managing cache revisions.
 */
class SovereignAgentsRouteEngine {
  public static resolveAgentsLocation(sourceLocation: RouteLocation, basePath = "") {
    const targetLoc = restoreBridgedRouteLocation(sourceLocation, INTERNAL_AGENT_PATH_PARAM);
    const parsedPathRoute = agentRouteFromPath(targetLoc.pathname, basePath);
    const queryParams = new URLSearchParams(targetLoc.search);
    const hasLegacyAgentQuery = queryParams.has("agent");
    const rawLegacyId = queryParams.get("agent")?.trim() ?? "";
    const cleanLegacyId =
      rawLegacyId && !rawLegacyId.includes("/") && rawLegacyId !== "." && rawLegacyId !== ".."
        ? rawLegacyId
        : null;

    queryParams.delete("agent");
    const serializedQuery = queryParams.toString();
    const finalAgentIdentifier = parsedPathRoute?.agentId ?? cleanLegacyId;

    const computedCanonicalPath = parsedPathRoute
      ? pathForAgentPanel(
          parsedPathRoute.agentId,
          parsedPathRoute.invalidPanel ? null : parsedPathRoute.panelSegment,
          basePath,
        )
      : finalAgentIdentifier
        ? pathForAgentPanel(finalAgentIdentifier, null, basePath)
        : pathForRoute("agents", basePath);

    const canonicalLocation =
      hasLegacyAgentQuery || parsedPathRoute?.invalidPanel
        ? {
            pathname: computedCanonicalPath,
            search: serializedQuery ? `?${serializedQuery}` : "",
            hash: targetLoc.hash,
          }
        : undefined;

    return {
      location: targetLoc,
      requestedAgentId: finalAgentIdentifier,
      panel: parsedPathRoute?.panel ?? DEFAULT_AGENT_PANEL,
      ...(canonicalLocation ? { canonicalLocation } : {}),
    };
  }

  public static buildPageDefinition() {
    return defineSolidPage<"agents", ApplicationContext, AgentsRouteData>(
      "agents",
      () => import("./agents-page.tsx").then(({ AgentsPage }) => AgentsPage),
      {
        gcTime: 0,
        preloadGcTime: 0,
        loaderDeps: (context: ApplicationContext, incomingLoc: RouteLocation) => {
          const resolved = this.resolveAgentsLocation(incomingLoc, context.basePath).location;
          return `${resolved.pathname}\u0000${resolved.search}\u0000${resolved.hash}\u0000${context.settingsAgentSelection.intentRevision}`;
        },
        loader: async (context: ApplicationContext, { location: activeLoc }): Promise<AgentsRouteData> => {
          const resolvedData = this.resolveAgentsLocation(activeLoc, context.basePath);
          const selection = context.settingsAgentSelection;
          const revision = selection.intentRevision;

          if (!context.agents.state.agentsList) {
            await context.agents.ensureList();
          }

          return {
            ...resolvedData,
            settingsAgentSelection: selection,
            selectionIntentRevision: revision,
          };
        },
      },
    );
  }
}

export const page = SovereignAgentsRouteEngine.buildPageDefinition();
