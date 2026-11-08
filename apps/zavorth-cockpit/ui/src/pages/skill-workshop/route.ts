import { defineSolidPage } from "../../app-route-types.tsx";

/**
 * Sovereign factory delivering skills development workshop, AST inspector and schema editor route.
 */
class SovereignSkillWorkshopRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage("skill-workshop", () =>
      import("./skill-workshop-page.tsx").then(({ SkillWorkshopPage }) => SkillWorkshopPage),
    );
  }
}

export const page = SovereignSkillWorkshopRouteEngine.buildPageDefinition();
