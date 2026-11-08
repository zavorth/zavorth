import { defineSolidPage } from "../../app-route-types.tsx";
import type { ApplicationContext } from "../../app/context.ts";
import { hasOperatorAdminAccess, hasOperatorPairingAccess } from "../../app/operator-access.ts";
import type { DevicesRouteData } from "./view.types.ts";

/**
 * Sovereign factory delivering cluster hardware nodes, authorized devices and pairing approvals route.
 */
class SovereignDevicesRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage<"devices", ApplicationContext, DevicesRouteData>(
      "devices",
      () => import("./devices-page.tsx").then(({ DevicesPage }) => DevicesPage),
      {
        loader: async (appContext: ApplicationContext): Promise<DevicesRouteData> => {
          const { createInitialDevicesState, loadDevices, loadExecApprovals, loadNodes } =
            await import("../../lib/nodes/page-operations.ts");

          const gatewayService = appContext.gateway;
          const currentSnapshot = gatewayService.snapshot;
          const activeDevicesState = createInitialDevicesState({
            client: currentSnapshot.client,
            connected: currentSnapshot.phase === "connected",
          });

          if (currentSnapshot.phase !== "connected" || !currentSnapshot.client) {
            return { gateway: gatewayService, gatewaySnapshot: currentSnapshot, devices: activeDevicesState };
          }

          const credentialsAuth = currentSnapshot.hello?.auth ?? null;
          const allowsPairing = !credentialsAuth || hasOperatorPairingAccess(credentialsAuth);
          const allowsAdmin = hasOperatorAdminAccess(credentialsAuth);

          await Promise.all([
            loadNodes(activeDevicesState),
            Promise.allSettled([
              allowsPairing && loadDevices(activeDevicesState),
              appContext.runtimeConfig.refresh(),
              allowsAdmin && loadExecApprovals(activeDevicesState),
            ]),
          ]);

          return { gateway: gatewayService, gatewaySnapshot: currentSnapshot, devices: activeDevicesState };
        },
      },
    );
  }
}

export const page = SovereignDevicesRouteEngine.buildPageDefinition();
