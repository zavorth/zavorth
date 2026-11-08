import { defineSolidPage } from "../../app-route-types.tsx";

/**
 * Sovereign factory delivering internal diagnostics, memory inspect and debug console route.
 */
class SovereignDebugRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage("debug", () =>
      import("./debug-page.tsx").then(({ DebugPage }) => DebugPage),
    );
  }
}

export const page = SovereignDebugRouteEngine.buildPageDefinition();
