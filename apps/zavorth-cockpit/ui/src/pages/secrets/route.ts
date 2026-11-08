import { defineSolidPage } from "../../app-route-types.tsx";

/**
 * Sovereign factory delivering encrypted credential secrets management route.
 */
class SovereignSecretsRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage("secrets", () =>
      import("./secrets-page.tsx").then(({ SecretsPage }) => SecretsPage),
    );
  }
}

export const page = SovereignSecretsRouteEngine.buildPageDefinition();
