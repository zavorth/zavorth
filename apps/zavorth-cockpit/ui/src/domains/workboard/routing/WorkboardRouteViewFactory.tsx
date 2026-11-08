import type { RouteLocation } from "@zavorth/uirouter";
import { definePage } from "@zavorth/uirouter";
import { routePageSpec } from "../../../app-route-paths.ts";
import type { SolidRouteProps } from "../../../app-route-types.tsx";
import type { ApplicationContext } from "../../../app/context.ts";
import {
  WorkboardRoutingCoordinator,
  type SovereignWorkboardRouteDescriptor,
} from "./WorkboardRoutingCoordinator.ts";

export class WorkboardRouteViewFactory {
  public static computeRouteDependencies(context: ApplicationContext, rawLocation: RouteLocation): string {
    const unbridged = WorkboardRoutingCoordinator.unwrapBridgedLocation(rawLocation);
    const resolved = WorkboardRoutingCoordinator.evaluateRouteLocation(unbridged, context.basePath);
    const canonical = resolved.canonicalLocation;
    return `${canonical?.pathname ?? unbridged.pathname}\u0000${canonical?.search ?? resolved.search}`;
  }

  public static buildRoutePageDefinition() {
    return definePage({
      ...routePageSpec("workboard"),
      loaderDeps: (context: ApplicationContext, location: RouteLocation) =>
        this.computeRouteDependencies(context, location),
      loader: (context: ApplicationContext, { location }) =>
        WorkboardRoutingCoordinator.evaluateRouteLocation(location, context.basePath),
      component: () =>
        import("../../../pages/plugin/plugin-page.tsx").then((pluginPageModule) => ({
          renderSolid: (routeProps: SolidRouteProps<SovereignWorkboardRouteDescriptor>) => (
            <pluginPageModule.PluginPage
              pluginId="workboard"
              tabId="workboard"
              params={{ boardId: routeProps.data?.boardFilter ?? "__all__" }}
            />
          ),
        })),
    });
  }
}
