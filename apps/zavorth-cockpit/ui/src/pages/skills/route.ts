import { definePage, type RouteLoaderOptions } from "@zavorth/uirouter";
import { routePageSpec } from "../../app-route-paths.ts";
import type { ApplicationContext } from "../../app/context.ts";
import { formatUiError } from "../../lib/format-error.ts";
import { loadSkillStatusReport } from "../../lib/skills/status-report.ts";
import type { SkillsRouteData } from "./view-types.ts";

/**
 * Sovereign factory delivering skills catalog discovery and individual skill configuration routes.
 */
class SovereignSkillsRouteEngine {
  public static buildSkillsSurface(
    routeIdentifier: "skills" | "skill-settings",
    surfaceMode: "discovery" | "settings",
  ) {
    return definePage({
      ...routePageSpec(routeIdentifier),
      loaderDeps: (_appContext: ApplicationContext, incomingLoc) => incomingLoc.search,
      loader: async (
        appContext: ApplicationContext,
        routeLoaderOptions: RouteLoaderOptions,
      ): Promise<SkillsRouteData> => {
        const queryParams = new URLSearchParams(routeLoaderOptions.location.search);
        const hubReference = queryParams.get("zavorthhub") ?? undefined;
        const activeGateway = appContext.gateway;
        const liveSnapshot = activeGateway.snapshot;
        const agentsRegistry = appContext.agents;

        const selectionManager =
          surfaceMode === "settings"
            ? appContext.settingsAgentSelection
            : appContext.agentSelection;
        const selectionState = selectionManager.state;
        const intentRevision = selectionManager.intentRevision;
        const rpcClient = liveSnapshot.client;

        let errorNotice: string | null = null;
        let activeAgentId: string | null = null;
        let statusReport: SkillsRouteData["report"] = null;

        if (liveSnapshot.phase === "connected" && rpcClient) {
          try {
            const availableAgents = await agentsRegistry.ensureList();
            const requestedAgent =
              queryParams.get("agent") ?? selectionState.selectedId ?? availableAgents?.defaultId;
            activeAgentId = availableAgents?.agents.some((a) => a.id === requestedAgent)
              ? (requestedAgent ?? null)
              : null;
          } catch (err) {
            errorNotice = formatUiError(err);
          }

          if (activeAgentId) {
            try {
              statusReport = (await loadSkillStatusReport(rpcClient, activeAgentId)) ?? null;
            } catch (err) {
              errorNotice ??= formatUiError(err);
            }
          }
        }

        return {
          gateway: activeGateway,
          gatewaySnapshot: liveSnapshot,
          agents: agentsRegistry,
          selectedAgentId: activeAgentId,
          selectionIntentRevision: intentRevision,
          report: statusReport,
          error: errorNotice,
          zavorthhubRef: hubReference,
        };
      },
      component: () =>
        import("./skills-page.tsx").then(({ createSkillsRenderer }) => ({
          renderSolid: createSkillsRenderer(surfaceMode),
        })),
    });
  }
}

export const pages = [
  SovereignSkillsRouteEngine.buildSkillsSurface("skills", "discovery"),
  SovereignSkillsRouteEngine.buildSkillsSurface("skill-settings", "settings"),
] as const;
