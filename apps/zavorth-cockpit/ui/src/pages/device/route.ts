import { defineSolidPage } from "../../app-route-types.tsx";

/**
 * Sovereign factory delivering device identification, paired hardware node and permissions route.
 */
class SovereignDeviceRouteEngine {
  public static buildDevicePage() {
    return defineSolidPage("device", () =>
      import("./device-page.tsx").then(({ DevicePage }) => DevicePage),
    );
  }

  public static buildPermissionsPage() {
    return defineSolidPage("device-permissions", () =>
      import("./permissions-page.tsx").then(({ DevicePermissionsPage }) => DevicePermissionsPage),
    );
  }
}

export const page = SovereignDeviceRouteEngine.buildDevicePage();
export const permissionsPage = SovereignDeviceRouteEngine.buildPermissionsPage();
