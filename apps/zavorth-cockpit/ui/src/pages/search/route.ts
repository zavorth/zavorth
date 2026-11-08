import { defineSolidPage } from "../../app-route-types.tsx";

/**
 * Sovereign factory delivering global vector embeddings search and retrieval route.
 */
class SovereignSearchRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage("search", () =>
      import("./search-page.tsx").then(({ SearchPage }) => SearchPage),
    );
  }
}

export const page = SovereignSearchRouteEngine.buildPageDefinition();
