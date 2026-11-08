import {
  definePage,
  redirect,
  type RouteLoaderOptions,
  type RouteLocation,
} from "@zavorth/uirouter";
import { routePageSpec } from "../../app-route-paths.ts";
import type { SolidRouteProps } from "../../app-route-types.tsx";
import type { ApplicationContext } from "../../app/context.ts";
import { formatUiError } from "../../lib/format-error.ts";
import { loadPluginCatalog } from "../../lib/plugins/index.ts";
import {
  canonicalPluginsRouteLocation,
  pluginSettingsNeedsSchema,
  pluginsRouteLocation,
  type PluginsRouteData,
} from "./route-data.ts";

export type PluginsSurface = "discovery" | "settings";

/**
 * Sovereign factory coordinating plugin marketplace discovery, installation, and extension settings.
 */
class SovereignPluginsRouteEngine {
  public static async executeCatalogLoader(
    appContext: ApplicationContext,
    options: RouteLoaderOptions,
  ): Promise<PluginsRouteData> {
    const targetLoc = pluginsRouteLocation(options.location);
    const activeGateway = appContext.gateway;
    const currentSnapshot = activeGateway.snapshot;
    const rpcClient = currentSnapshot.client;

    const catalogPayload: PluginsRouteData = {
      gateway: activeGateway,
      gatewaySnapshot: currentSnapshot,
      result: null,
      error: null,
      location: targetLoc,
    };

    if (currentSnapshot.phase === "connected" && rpcClient) {
      try {
        catalogPayload.result = await loadPluginCatalog(rpcClient);
      } catch (failure) {
        catalogPayload.error = formatUiError(failure);
      }
    }

    return catalogPayload;
  }

  public static buildSurfacePage(
    routeIdentifier: "plugins" | "plugin-settings",
    surfaceType: PluginsSurface,
  ) {
    return definePage({
      ...routePageSpec(routeIdentifier),
      loaderDeps: (_appContext: ApplicationContext, incomingLoc: RouteLocation) => {
        const normalizedTarget = pluginsRouteLocation(incomingLoc);
        return `${normalizedTarget.pathname}\u0000${normalizedTarget.search}\u0000${normalizedTarget.hash}`;
      },
      loader: (appContext: ApplicationContext, loaderOptions: RouteLoaderOptions) => {
        const normalizedTarget = pluginsRouteLocation(loaderOptions.location);
        const canonicalTarget = canonicalPluginsRouteLocation(normalizedTarget, appContext.basePath);

        if (canonicalTarget) {
          return redirect(canonicalTarget);
        }

        if (surfaceType === "settings") {
          const configLoadTask = appContext.runtimeConfig.ensureLoaded();
          void configLoadTask
            .then(() =>
              pluginSettingsNeedsSchema(surfaceType, normalizedTarget, appContext.basePath)
                ? appContext.runtimeConfig.ensureSchemaLoaded()
                : undefined,
            )
            .catch(() => undefined);
        }

        return this.executeCatalogLoader(appContext, loaderOptions);
      },
      component: async () => {
        const { PluginsPage } = await import("./plugins-page.tsx");
        if (surfaceType === "settings") {
          await new Promise<void>((resolve) => {
            setTimeout(resolve, 0);
          });
        }
        return {
          renderSolid: (routeProps: SolidRouteProps<PluginsRouteData>) => (
            <PluginsPage routeData={routeProps.data} surface={surfaceType} />
          ),
        };
      },
    });
  }
}

export const pages = [
  SovereignPluginsRouteEngine.buildSurfacePage("plugins", "discovery"),
  SovereignPluginsRouteEngine.buildSurfacePage("plugin-settings", "settings"),
] as const;
