import { definePage } from "@zavorth/uirouter";
import { routePageSpec } from "../../app-route-paths.ts";
import { ShellLayoutBoundary } from "../../app/shell-layout-traits-solid.tsx";

/**
 * Sovereign factory delivering workspace git worktrees, branched environments and repository checkout route.
 */
class SovereignWorktreesRouteEngine {
  public static buildPageDefinition() {
    return definePage({
      ...routePageSpec("worktrees"),
      component: () =>
        import("./worktrees-page.tsx").then(({ WorktreesPage }) => ({
          renderSolid: () => (
            <ShellLayoutBoundary
              traits={{
                settingsPage: true,
                settingsWide: true,
                settingsWorkspace: true,
              }}
            >
              <WorktreesPage />
            </ShellLayoutBoundary>
          ),
        })),
    });
  }
}

export const page = SovereignWorktreesRouteEngine.buildPageDefinition();
