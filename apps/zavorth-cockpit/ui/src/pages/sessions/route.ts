import type { RouteLocation } from "@zavorth/uirouter";
import { defineSolidPage } from "../../app-route-types.tsx";
import type { ApplicationContext } from "../../app/context.ts";
import type { SessionArchivedFilter } from "../../lib/sessions/index.ts";
import { buildSessionsListQuery } from "./list-query.ts";

export interface SessionsRouteData {
  expandedSessionKey: string | null;
  statusFilter: SessionArchivedFilter;
}

/**
 * Sovereign factory extracting session navigation filters and managing speculative query refreshes.
 */
class SovereignSessionsRouteEngine {
  public static parseRouteOptions(incomingLoc: RouteLocation): SessionsRouteData {
    const searchParams = new URLSearchParams(incomingLoc.search);
    const candidateKey = searchParams.get("session")?.trim() || null;
    const rawStatus = searchParams.get("status");
    const activeFilter: SessionArchivedFilter =
      rawStatus === "archived" ? "archived" : rawStatus === "all" ? "all" : "active";

    return {
      expandedSessionKey: candidateKey,
      statusFilter: activeFilter,
    };
  }

  public static computeCacheKey(context: ApplicationContext, targetLoc: RouteLocation): string {
    const parsedOptions = this.parseRouteOptions(targetLoc);
    const scopeId = context.agentSelection.state.scopeId ?? "all";
    return `${parsedOptions.expandedSessionKey ?? ""}\u0000${parsedOptions.statusFilter}\u0000${scopeId}`;
  }

  public static executeRouteLoader(
    context: ApplicationContext,
    targetLoc: RouteLocation,
    cause?: string,
  ): SessionsRouteData {
    const options = this.parseRouteOptions(targetLoc);
    const isInitialRouteEntry =
      cause === "navigation" && context.router.getState().matches[0]?.routeId !== "sessions";

    if (cause === "preload" || isInitialRouteEntry) {
      void context.sessions.refreshList(
        buildSessionsListQuery(
          context.agentSelection.state.scopeId,
          {
            statusFilter: options.statusFilter,
            includeGlobal: true,
            includeUnknown: Boolean(options.expandedSessionKey),
          },
          options.expandedSessionKey,
        ),
      );
    }

    return options;
  }
}

export const page = defineSolidPage<"sessions", ApplicationContext, SessionsRouteData>(
  "sessions",
  () => import("./sessions-page.tsx").then(({ SessionsPage }) => SessionsPage),
  {
    loaderDeps: (ctx, loc) => SovereignSessionsRouteEngine.computeCacheKey(ctx, loc),
    loader: (ctx, { location, cause }) =>
      SovereignSessionsRouteEngine.executeRouteLoader(ctx, location, cause),
  },
);
