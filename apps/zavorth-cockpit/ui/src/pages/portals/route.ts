import { defineSolidPage } from "../../app-route-types.tsx";

/**
 * Sovereign factory delivering dynamic external web portal route.
 */
class SovereignPortalsRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage("portals", () =>
      import("./portals-page.tsx").then(({ PortalsPage }) => PortalsPage),
    );
  }
}

export const page = SovereignPortalsRouteEngine.buildPageDefinition();
