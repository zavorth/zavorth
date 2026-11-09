import { defineSolidPage } from "../../../../app-route-types.tsx";
import type { ApplicationContext } from "../../../../app/context.ts";

/**
 * Sovereign factory delivering operator user profile, persona settings and identity route.
 */
export class SovereignProfileRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage(
      "profile",
      () => import("../ui/ProfilePageComponent.tsx").then(({ ProfilePage }) => ProfilePage),
      {
        loader: (appContext: ApplicationContext) => {
          void appContext.agents.ensureList();
        },
      },
    );
  }
}

export const profileRoute = SovereignProfileRouteEngine.buildPageDefinition();
