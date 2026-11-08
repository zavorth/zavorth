import type { RouteLocation } from "@zavorth/uirouter";
import { definePage } from "@zavorth/uirouter";
import { routePageSpec } from "../../app-route-paths.ts";
import type { SolidRouteProps } from "../../app-route-types.tsx";
import type { ApplicationContext } from "../../app/context.ts";
import { resolveOnboardingMode } from "../../app/onboarding-mode.ts";

export interface CustodianRouteData {
  onboarding: boolean;
  intent: "new-agent" | null;
}

/**
 * Sovereign factory delivering onboarding custodian route definition.
 */
class SovereignCustodianRouteEngine {
  public static buildCustodianPage() {
    return definePage({
      ...routePageSpec("custodian"),
      loaderDeps: (_context: ApplicationContext, incomingLoc: RouteLocation) => incomingLoc.search,
      loader: (_context: ApplicationContext, { location: activeLoc }): CustodianRouteData => {
        const queryParams = new URLSearchParams(activeLoc.search);
        const resolvedIntent = queryParams.get("intent") === "new-agent" ? "new-agent" : null;
        return {
          onboarding: resolveOnboardingMode(activeLoc.search),
          intent: resolvedIntent,
        };
      },
      component: () =>
        import("./custodian-page.tsx").then(({ CustodianRoute }) => ({
          renderSolid: (routeProps: SolidRouteProps<CustodianRouteData>) => (
            <CustodianRoute data={routeProps.data} />
          ),
        })),
    });
  }
}

export const page = SovereignCustodianRouteEngine.buildCustodianPage();
