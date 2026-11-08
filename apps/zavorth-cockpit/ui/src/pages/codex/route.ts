import { defineSolidPage } from "../../app-route-types.tsx";

/**
 * Sovereign factory delivering epistemic codex knowledge graph and companion route.
 */
class SovereignCodexRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage("codex", () =>
      import("./codex-page.tsx").then(({ CodexPage }) => CodexPage),
    );
  }
}

export const page = SovereignCodexRouteEngine.buildPageDefinition();
