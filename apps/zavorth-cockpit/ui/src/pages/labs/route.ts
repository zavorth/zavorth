import { defineSolidPage } from "../../app-route-types.tsx";
import type { ApplicationContext } from "../../app/context.ts";

/**
 * Sovereign factory delivering experimental capabilities and laboratory features route.
 */
class SovereignLabsRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage(
      "labs",
      () => import("./labs-page.tsx").then(({ LabsPage }) => LabsPage),
      { loader: (appContext: ApplicationContext) => appContext.runtimeConfig.ensureLoaded() },
    );
  }
}

export const page = SovereignLabsRouteEngine.buildPageDefinition();
