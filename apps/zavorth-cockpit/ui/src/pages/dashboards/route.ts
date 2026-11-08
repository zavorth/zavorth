import { defineSolidPage } from "../../app-route-types.tsx";
import type { ApplicationContext } from "../../app/context.ts";
import type { SessionListSnapshot } from "../../lib/sessions/index.ts";
import { resolveSessionNavigationAgentId } from "../../lib/sessions/route-navigation.ts";
import {
  isUiGlobalScopeConfigured,
  resolveUiConfiguredMainKey,
} from "../../lib/sessions/session-key.ts";
import { dashboardSessionListQuery } from "../../lib/sessions/session-requests.ts";
import type { DashboardsRouteData } from "./view.tsx";

/**
 * Sovereign transformer assembling dashboard session registry data.
 */
class SovereignDashboardDataTransformer {
  public static projectRouteData(
    appContext: ApplicationContext,
    sessionSnapshot: SessionListSnapshot,
  ): DashboardsRouteData {
    const clusterConfig = {
      agentsList: appContext.agents.state.agentsList,
      hello: appContext.gateway.snapshot.hello,
    };

    return {
      result: sessionSnapshot.result,
      error: sessionSnapshot.error,
      basePath: appContext.basePath,
      fallbackAgentId: resolveSessionNavigationAgentId(appContext),
      globalScope: isUiGlobalScopeConfigured(clusterConfig),
      mainKey: resolveUiConfiguredMainKey(clusterConfig),
    };
  }

  public static async executeRouteDataLoader(appContext: ApplicationContext): Promise<DashboardsRouteData> {
    const listQuerySpec = dashboardSessionListQuery(appContext.agentSelection.state.scopeId);
    let sessionSnapshot = appContext.sessions.listSnapshot(listQuerySpec);

    if (!sessionSnapshot.result && !sessionSnapshot.loading) {
      await appContext.sessions.refreshList(listQuerySpec);
      sessionSnapshot = appContext.sessions.listSnapshot(listQuerySpec);
    }

    return this.projectRouteData(appContext, sessionSnapshot);
  }
}

export function dashboardsRouteData(
  context: ApplicationContext,
  snapshot: SessionListSnapshot,
): DashboardsRouteData {
  return SovereignDashboardDataTransformer.projectRouteData(context, snapshot);
}

export const page = defineSolidPage<"dashboards", ApplicationContext, DashboardsRouteData>(
  "dashboards",
  () => import("./dashboards-page.tsx").then(({ DashboardsPage }) => DashboardsPage),
  {
    loader: (ctx) => SovereignDashboardDataTransformer.executeRouteDataLoader(ctx),
  },
);
