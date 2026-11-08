import { definePage } from "@zavorth/uirouter";
import {
  INTERNAL_PLUGIN_PATH_PARAM,
  pluginTabSlugFromPath,
  routePageSpec,
} from "../../app-route-paths.ts";
import type { SolidRouteProps } from "../../app-route-types.tsx";
import type { ApplicationContext } from "../../app/context.ts";

export interface PluginTabRef {
  pluginId: string;
  id: string;
}

/**
 * Sovereign factory delivering standalone custom web component tab route for installed extensions.
 */
class SovereignPluginTabRouteEngine {
  public static extractTabReference(searchString: string, pathname = "", basePath = ""): PluginTabRef {
    const query = new URLSearchParams(searchString);
    const resolvedPath = query.get(INTERNAL_PLUGIN_PATH_PARAM) ?? pathname;
    const tabMatch = pluginTabSlugFromPath(resolvedPath, basePath);

    return {
      pluginId: tabMatch?.pluginId ?? query.get("plugin")?.trim() ?? "",
      id: tabMatch?.id ?? query.get("id")?.trim() ?? "",
    };
  }

  public static generateTabKey(tabRef: PluginTabRef): string {
    return `${tabRef.pluginId}/${tabRef.id}`;
  }

  public static parseScopedParameters(searchString: string): Readonly<Record<string, string>> {
    return Object.fromEntries(
      [...new URLSearchParams(searchString)]
        .filter(([paramKey]) => paramKey.startsWith("p."))
        .map(([paramKey, paramVal]) => [paramKey.slice(2), paramVal]),
    );
  }

  public static buildPageDefinition() {
    return definePage({
      ...routePageSpec("plugin"),
      loaderDeps: (appContext: ApplicationContext, incomingLoc) =>
        JSON.stringify([
          this.generateTabKey(this.extractTabReference(incomingLoc.search, incomingLoc.pathname, appContext.basePath)),
          this.parseScopedParameters(incomingLoc.search),
        ]),
      loader: (appContext: ApplicationContext, loaderOpts) => ({
        ...this.extractTabReference(loaderOpts.location.search, loaderOpts.location.pathname, appContext.basePath),
        params: this.parseScopedParameters(loaderOpts.location.search),
      }),
      component: () =>
        import("./plugin-page.tsx").then(({ PluginPage }) => ({
          renderSolid: (routeProps: SolidRouteProps<PluginTabRef & { params: Record<string, string> }>) => (
            <PluginPage
              pluginId={routeProps.data?.pluginId ?? ""}
              tabId={routeProps.data?.id ?? ""}
              params={routeProps.data?.params ?? {}}
            />
          ),
        })),
    });
  }
}

export function pluginTabRefFromSearch(search: string, pathname = "", basePath = ""): PluginTabRef {
  return SovereignPluginTabRouteEngine.extractTabReference(search, pathname, basePath);
}

export function pluginTabKey(ref: PluginTabRef): string {
  return SovereignPluginTabRouteEngine.generateTabKey(ref);
}

export const page = SovereignPluginTabRouteEngine.buildPageDefinition();
