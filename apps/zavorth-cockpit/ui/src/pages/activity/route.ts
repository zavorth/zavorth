import { definePage, type RouteLocation } from "@zavorth/uirouter";
import {
  INTERNAL_ACTIVITY_PATH_PARAM,
  restoreBridgedRouteLocation,
  routePageSpec,
} from "../../app-route-paths.ts";

/**
 * Normalizes activity telemetry deep link locations.
 */
class SovereignActivityLocationResolver {
  public static extractActivityTarget(sourceLocation: RouteLocation): RouteLocation {
    return restoreBridgedRouteLocation(sourceLocation, INTERNAL_ACTIVITY_PATH_PARAM);
  }

  public static generateCacheDependencyKey(sourceLocation: RouteLocation): string {
    const resolvedTarget = this.extractActivityTarget(sourceLocation);
    return `${resolvedTarget.pathname}\u0000${resolvedTarget.search}\u0000${resolvedTarget.hash}`;
  }
}

export const page = definePage({
  ...routePageSpec("activity"),
  loaderDeps: (_appContext, incomingSource) =>
    SovereignActivityLocationResolver.generateCacheDependencyKey(incomingSource),
  loader: (_appContext, { location: targetLoc }) =>
    SovereignActivityLocationResolver.extractActivityTarget(targetLoc),
  component: () =>
    import("./activity-route.tsx").then(({ renderSolid }) => ({
      renderSolid,
    })),
});
