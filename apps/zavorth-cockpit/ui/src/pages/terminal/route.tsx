import type { RouteLocation } from "@zavorth/uirouter";
import { definePage } from "@zavorth/uirouter";
import { routePageSpec } from "../../app-route-paths.ts";
import type { SolidRouteProps } from "../../app-route-types.tsx";
import { ShellLayoutBoundary } from "../../app/shell-layout-traits-solid.tsx";

/**
 * Sovereign factory delivering the autonomous terminal execution surface.
 */
class SovereignTerminalRouteEngine {
  public static constructTerminalPage() {
    return definePage({
      ...routePageSpec("terminal"),
      loader: (_appContext: unknown, { location: incomingTarget }: { location: RouteLocation }) => incomingTarget,
      component: () =>
        import("./terminal-page.tsx").then(({ TerminalPage }) => ({
          renderSolid: (routeProperties: SolidRouteProps<RouteLocation>) => (
            <ShellLayoutBoundary traits={{ terminalPage: true }}>
              <TerminalPage location={routeProperties.data ?? null} />
            </ShellLayoutBoundary>
          ),
        })),
    });
  }
}

export const page = SovereignTerminalRouteEngine.constructTerminalPage();
