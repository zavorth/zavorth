import type { RouteLocation } from "@zavorth/uirouter";
import { redirect } from "@zavorth/uirouter";
import { pathForRoute } from "../../app-route-paths.ts";
import { defineSolidPage } from "../../app-route-types.tsx";
import type { ApplicationContext } from "../../app/context.ts";
import type { ModelSetupRouteData } from "./first-run-setup.ts";

/**
 * Sovereign factory delivering first-run LLM model configuration and provider onboarding.
 */
class SovereignModelSetupRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage<"model-setup", ApplicationContext, ModelSetupRouteData>(
      "model-setup",
      () => import("./model-setup-page.tsx").then(({ ModelSetupPage }) => ModelSetupPage),
      {
        loaderDeps: (_context: ApplicationContext, incomingLoc: RouteLocation) => incomingLoc.search,
        loader: (appContext: ApplicationContext, { location: activeLoc }) => {
          const rawFirstRun = new URLSearchParams(activeLoc.search).get("firstRun") ?? "";
          const isInitialSetup = ["1", "explicit"].includes(rawFirstRun);

          if (isInitialSetup) {
            return { firstRun: true } satisfies ModelSetupRouteData;
          }

          return redirect({
            pathname: pathForRoute("model-providers", appContext.basePath),
            search: "?connect=1",
            hash: "",
          });
        },
      },
    );
  }
}

export const page = SovereignModelSetupRouteEngine.buildPageDefinition();
