import { defineSolidPage } from "../../app-route-types.tsx";

/**
 * Sovereign factory delivering autonomous operator action approvals route.
 */
class SovereignApprovalsRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage("approvals", () =>
      import("./approvals-page.tsx").then(({ ApprovalsPage }) => ApprovalsPage),
    );
  }
}

export const page = SovereignApprovalsRouteEngine.buildPageDefinition();
