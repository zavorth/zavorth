import type { RouteLocation } from "@zavorth/uirouter";
import { definePage, redirect } from "@zavorth/uirouter";
import { pathForRoute, routePageSpec, type RouteId } from "../../app-route-paths.ts";
import type { ApplicationContext } from "../../app/context.ts";
import { isNativeEmbedHost } from "../../app/native-web-chrome.ts";
import { hasConfigPageDisplay, isAppearanceDataTarget } from "./config-page-reads.ts";
import { CONFIG_PAGE_IDS, normalizeConfigSelection, type ConfigPageId } from "./config-sections.ts";
import { configRouteData, configTargetIdFromHash, SETTINGS_ROUTE_TARGETS } from "./route-data.ts";

interface LegacySectionTarget {
  routeId: RouteId;
  keepSection: boolean;
  search?: string;
  advanced?: boolean;
}

/**
 * Migration registry mapping legacy section anchors to their canonical settings routes.
 */
class SovereignSectionRedirectManager {
  private static readonly REDIRECT_TABLE: Readonly<Record<string, LegacySectionTarget>> = {
    "communications:__notifications__": { routeId: "notifications", keepSection: false },
    "communications:channels": { routeId: "channels", keepSection: false },
    "communications:broadcast": { routeId: "advanced", keepSection: true },
    "communications:talk": { routeId: "talk", keepSection: true },
    "appearance:wizard": { routeId: "advanced", keepSection: true },
    "advanced:transcripts": { routeId: "communications", keepSection: true, advanced: true },
    "automation:approvals": { routeId: "security", keepSection: true },
    "automation:plugins": {
      routeId: "plugin-settings",
      keepSection: false,
      search: "?tab=advanced",
    },
    "ai-agents:memory": { routeId: "memory", keepSection: true },
    "ai-agents:models": { routeId: "model-providers", keepSection: false },
  };

  public static lookupRelocation(pageId: ConfigPageId, sectionName: string | undefined): LegacySectionTarget | undefined {
    if (!sectionName) return undefined;
    return this.REDIRECT_TABLE[`${pageId}:${sectionName}`];
  }
}

/**
 * Factory constructing sovereign configuration pages and navigation gates.
 */
class SovereignSettingsRouteCatalog {
  public static buildConfigSectionPage(configPageId: ConfigPageId) {
    return definePage({
      ...routePageSpec(configPageId),

      loaderDeps: (context: ApplicationContext, targetLocation: RouteLocation) => {
        const parsedRoute = configRouteData(targetLocation);
        const baseKey = `${parsedRoute.pathname}\u0000${parsedRoute.search}\u0000${parsedRoute.hash}`;
        return configPageId === "memory"
          ? `${baseKey}\u0000${context.settingsAgentSelection.intentRevision}`
          : baseKey;
      },

      loader: (context: ApplicationContext, { location }) => {
        const parsedRoute = configRouteData(location);
        const mappedRelocation = SovereignSectionRedirectManager.lookupRelocation(configPageId, parsedRoute.section);

        if (parsedRoute.section && mappedRelocation) {
          return redirect({
            pathname: pathForRoute(mappedRelocation.routeId, context.basePath),
            search:
              mappedRelocation.search ??
              (mappedRelocation.keepSection
                ? `?section=${encodeURIComponent(parsedRoute.section)}${mappedRelocation.advanced ? "&advanced=1" : ""}`
                : ""),
            hash: parsedRoute.hash,
          });
        }

        const agentIntent =
          configPageId === "memory"
            ? {
                owner: context.settingsAgentSelection,
                revision: context.settingsAgentSelection.intentRevision,
              }
            : undefined;

        const isAppearanceRenderable =
          hasConfigPageDisplay(
            context.runtimeConfig,
            configPageId,
            normalizeConfigSelection(configPageId, parsedRoute.section, null).activeSection,
          ) && !isAppearanceDataTarget(parsedRoute.targetBlockId);

        if (!isAppearanceRenderable) {
          void context.runtimeConfig.ensureLoaded().catch(() => undefined);
          if (configPageId !== "updates") {
            void context.runtimeConfig.ensureSchemaLoaded().catch(() => undefined);
          }
        }

        return {
          ...parsedRoute,
          pageId: configPageId,
          ...(agentIntent ? { agentSelectionIntent: agentIntent } : {}),
        };
      },

      component: async () => {
        void import("../../components/settings-sidebar-shell.tsx").catch(() => undefined);
        const pageModule = await import("./config-page.tsx");
        await pageModule.preloadConfigPage(configPageId);
        return {
          renderOwnerKey: () => "settings-config",
          renderSolid: pageModule.ConfigRoute,
        };
      },
    });
  }

  public static buildGeneralRedirectPage() {
    return definePage({
      ...routePageSpec("config"),
      loaderDeps: (_ctx: ApplicationContext, loc: RouteLocation) =>
        `${loc.pathname}\u0000${loc.search}\u0000${loc.hash}`,
      loader: (context: ApplicationContext, { location }) => {
        const targetEntry =
          configTargetIdFromHash(location.hash) === "settings-general-model"
            ? SETTINGS_ROUTE_TARGETS.modelBehavior
            : SETTINGS_ROUTE_TARGETS.appearanceLanguage;
        return redirect({
          pathname: pathForRoute(targetEntry.routeId, context.basePath),
          search: "search" in targetEntry ? targetEntry.search : "",
          hash: targetEntry.hash,
        });
      },
      component: async () => ({ renderSolid: () => null }),
    });
  }

  public static buildSettingsHostGatePage() {
    return definePage({
      ...routePageSpec("settings"),
      loader: (context: ApplicationContext, { location }) =>
        isNativeEmbedHost()
          ? undefined
          : redirect({ ...location, pathname: pathForRoute("chat", context.basePath) }),
      component: async () => ({ renderSolid: () => null }),
    });
  }
}

export const pages = [
  SovereignSettingsRouteCatalog.buildSettingsHostGatePage(),
  SovereignSettingsRouteCatalog.buildGeneralRedirectPage(),
  ...CONFIG_PAGE_IDS.map((id) => SovereignSettingsRouteCatalog.buildConfigSectionPage(id)),
] as const;
