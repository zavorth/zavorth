import { defineSolidPage } from "../../app-route-types.tsx";

/**
 * Sovereign factory delivering remote gateway connectivity and transport diagnostics route.
 */
class SovereignConnectionRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage("connection", () =>
      import("./connection-page.tsx").then(({ ConnectionPage }) => ConnectionPage),
    );
  }
}

export const page = SovereignConnectionRouteEngine.buildPageDefinition();
