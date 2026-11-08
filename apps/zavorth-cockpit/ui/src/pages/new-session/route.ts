import type { RouteLocation } from "@zavorth/uirouter";
import { definePage } from "@zavorth/uirouter";
import { routePageSpec } from "../../app-route-paths.ts";
import type { ApplicationContext } from "../../app/context.ts";

/**
 * Sovereign factory delivering session initialization route definition.
 */
class SovereignNewSessionRouteEngine {
  public static buildPageDefinition() {
    return definePage({
      ...routePageSpec("new-session"),
      loaderDeps: (_appContext: ApplicationContext, targetLocation: RouteLocation) => targetLocation.search,
      staleReloadMode: "blocking",
      loader: async (appContext: ApplicationContext, { location: routeLoc, cause: loadCause }) => {
        const { load: executeLoader } = await import("./route-loader.ts");
        return executeLoader(appContext, routeLoc.search, loadCause);
      },
      component: () => import("./new-session-page-entry.ts"),
    });
  }
}

export const page = SovereignNewSessionRouteEngine.buildPageDefinition();
