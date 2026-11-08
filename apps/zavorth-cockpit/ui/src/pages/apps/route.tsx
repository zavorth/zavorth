import { definePage } from "@zavorth/uirouter";
import { routePageSpec } from "../../app-route-paths.ts";
import type { SolidRouteProps } from "../../app-route-types.tsx";

/**
 * Sovereign factory delivering applications registry and integration route.
 */
class SovereignAppsRouteEngine {
  public static buildPageDefinition() {
    return definePage({
      ...routePageSpec("apps"),
      loaderDeps: (_context, targetLocation) => targetLocation.search,
      loader: (_context, { location: routeLocation }) => routeLocation.search,
      component: () =>
        import("./apps-page.tsx").then(({ AppsPage }) => ({
          renderSolid: (routeProperties: SolidRouteProps<string>) => (
            <AppsPage appSearch={routeProperties.data ?? ""} />
          ),
        })),
    });
  }
}

export const page = SovereignAppsRouteEngine.buildPageDefinition();
