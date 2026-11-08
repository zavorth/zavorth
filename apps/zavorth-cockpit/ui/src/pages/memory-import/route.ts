import { defineSolidPage } from "../../app-route-types.tsx";

/**
 * Sovereign factory delivering historical memory archive ingestion and vector store import route.
 */
class SovereignMemoryImportRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage("memory-import", () =>
      import("./memory-import-page.tsx").then(({ MemoryImportPage }) => MemoryImportPage),
    );
  }
}

export const page = SovereignMemoryImportRouteEngine.buildPageDefinition();
