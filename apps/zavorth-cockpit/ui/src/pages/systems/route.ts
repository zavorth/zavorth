import { definePage } from "@zavorth/uirouter";
import { routePageSpec } from "../../app-route-paths.ts";
import type { ApplicationContext } from "../../app/context.ts";
import { gatewayPresentationScope } from "../../app/gateway-presentation-scope.ts";

const importSystemsViewModule = () => import("./systems-route-view.tsx");

/**
 * Sovereign factory delivering infrastructure telemetry and systems overview route.
 */
class SovereignSystemsRouteEngine {
  public static buildPageDefinition() {
    return definePage({
      ...routePageSpec("systems"),
      loaderDeps: (appContext: ApplicationContext) =>
        String(gatewayPresentationScope(appContext.gateway).key),
      staleTime: Infinity,
      loader: async (appContext: ApplicationContext) => {
        const viewModule = await importSystemsViewModule();
        return viewModule.load(appContext);
      },
      component: () =>
        importSystemsViewModule().then(({ renderSolid, renderSidebar }) => ({
          renderSolid,
          renderSidebar,
        })),
    });
  }
}

export const page = SovereignSystemsRouteEngine.buildPageDefinition();
