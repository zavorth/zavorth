import { definePage, type RouteLoaderOptions } from "@zavorth/uirouter";
import { routePageSpec } from "../../app-route-paths.ts";
import type { SolidRouteProps } from "../../app-route-types.tsx";
import type { ApplicationContext } from "../../app/context.ts";
import { ShellLayoutBoundary } from "../../app/shell-layout-traits-solid.tsx";
import type { UsageRouteData } from "./types.ts";

/**
 * Sovereign factory delivering usage metrics telemetry route definition.
 */
class SovereignUsageRouteEngine {
  public static buildPageDefinition() {
    return definePage({
      ...routePageSpec("usage"),
      loader: (
        context: Pick<ApplicationContext, "gateway" | "agentSelection">,
        options: RouteLoaderOptions,
      ) => {
        const activeGateway = context.gateway;
        const telemetrySnapshot = {
          gateway: activeGateway,
          gatewaySnapshot: activeGateway.snapshot,
          agentId: context.agentSelection.state.scopeId,
          date: new Date(),
        };
        return import("./route-loader.ts").then(({ loadUsageRouteData }) =>
          loadUsageRouteData(context, options, telemetrySnapshot),
        );
      },
      component: () =>
        import("./usage-page.tsx").then(({ UsagePage }) => ({
          renderSolid: (routeProps: SolidRouteProps<UsageRouteData>) => (
            <ShellLayoutBoundary
              traits={{
                settingsPage: true,
                settingsWide: true,
                settingsWorkspace: true,
              }}
            >
              <UsagePage routeData={routeProps.data} />
            </ShellLayoutBoundary>
          ),
        })),
    });
  }
}

export const page = SovereignUsageRouteEngine.buildPageDefinition();
