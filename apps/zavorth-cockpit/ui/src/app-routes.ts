import { createRouter } from "@zavorth/uirouter";
import type {
  PageDefinition,
  RouteLocation,
  RouteMatch,
  RouteNotFound,
  Router,
  RouterHistory,
} from "@zavorth/uirouter";
import type { JSX } from "@solidjs/web";
import {
  agentRouteFromPath,
  canonicalPluginTabLocation,
  dynamicRouteFromPath,
  isSessionRouteId,
  pathForAgentPanel,
  pathForRoute,
  locationForRoute,
  pluginSlugCandidate,
  pluginTabSlugFromPath,
  routeIdFromPath,
  setPluginTabSlugs,
  sameRouteLocation,
  type RouteId,
} from "./app-route-paths.ts";
import type { SolidRouteProps } from "./app-route-types.tsx";
import { retireBootComposer } from "./app/boot-composer.ts";
import type { ApplicationContext } from "./app/context.ts";
import { gatewayPresentationScope } from "./app/gateway-presentation-scope.ts";
import { retryControlUiImport } from "./app/stale-chunk-reload.ts";
import { i18n } from "./i18n/lib/translate.ts";

import { page as aboutPage } from "./pages/about/route.ts";
import { page as activityPage } from "./pages/activity/route.ts";
import { page as agentsPage } from "./pages/agents/route.ts";
import { page as approvalsPage } from "./pages/approvals/route.ts";
import { page as appsPage } from "./pages/apps/route.tsx";
import { page as channelsPage } from "./pages/channels/route.ts";
import { pages as chatPages } from "./pages/chat/route.ts";
import type { ChatRouteData } from "./pages/chat/session-route-data.ts";
import { page as cloudWorkersPage } from "./pages/cloud-workers/route.tsx";
import { pages as configPages } from "./pages/config/route.ts";
import { page as connectionPage } from "./pages/connection/route.ts";
import { page as cronPage } from "./pages/cron/route.tsx";
import { page as custodianPage } from "./pages/custodian/route.tsx";
import { page as dashboardsPage } from "./pages/dashboards/route.ts";
import { page as debugPage } from "./pages/debug/route.ts";
import {
  page as devicePage,
  permissionsPage as devicePermissionsPage,
} from "./pages/device/route.ts";
import { page as devicesPage } from "./pages/devices/route.ts";
import { page as labsPage } from "./pages/labs/route.ts";
import { page as codexPage } from "./pages/codex/route.ts";
import { page as logsPage } from "./pages/logs/route.ts";
import { page as meetingsPage } from "./pages/meetings/route.tsx";
import { page as memoryImportPage } from "./pages/memory-import/route.ts";
import { page as modelProvidersPage } from "./pages/model-providers/route.ts";
import { page as modelSetupPage } from "./pages/model-setup/route.ts";
import { page as newSessionPage } from "./pages/new-session/route.ts";
import { page as pluginPage } from "./pages/plugin/route.tsx";
import { canonicalPluginsRouteLocation } from "./pages/plugins/route-data.ts";
import { pages as pluginsPages } from "./pages/plugins/route.tsx";
import { page as portalsPage } from "./pages/portals/route.ts";
import { page as profilePage } from "./pages/profile/route.ts";
import { page as searchPage } from "./pages/search/route.ts";
import { page as secretsPage } from "./pages/secrets/route.ts";
import { page as sessionsPage } from "./pages/sessions/route.ts";
import { page as skillWorkshopPage } from "./pages/skill-workshop/route.ts";
import { pages as skillsPages } from "./pages/skills/route.ts";
import { page as systemsPage } from "./pages/systems/route.ts";
import { page as zavorthsPage } from "./pages/templates/route.ts";
import { page as terminalPage } from "./pages/terminal/route.tsx";
import { page as usagePage } from "./pages/usage/route.tsx";
import { resolveWorkboardRouteLocation } from "./pages/workboard/route-location.ts";
import { page as workboardPage } from "./pages/workboard/route.tsx";
import { page as worktreesPage } from "./pages/worktrees/route.tsx";

export type AppRouteModule = {
  renderSolid: (props: SolidRouteProps) => JSX.Element;
  renderSidebar?: (data: unknown, loaderPending: boolean, presented?: boolean) => JSX.Element;
  retainOnNavigate?: boolean;
  renderOwnerKey?: (
    match: Pick<RouteMatch, "data" | "location">,
    settled: Pick<RouteMatch, "data" | "location"> | undefined,
  ) => string | undefined;
};

export type ApplicationRouter = Router<RouteId, ApplicationContext, AppRouteModule, unknown>;
export type AppRoute = PageDefinition<RouteId, ApplicationContext, AppRouteModule>;

interface InterruptedSessionTracker {
  controller: AbortController;
  scope: ReturnType<typeof gatewayPresentationScope>;
  verifySession: boolean;
}

/**
 * Sovereign catalog registry partition for Cockpit workspace navigation.
 */
class SovereignRouteRegistry {
  private static readonly CORE_WORKSPACE_CLUSTER = [
    ...chatPages,
    custodianPage,
    newSessionPage,
    terminalPage,
    workboardPage,
    sessionsPage,
  ] as const;

  private static readonly OPERATION_TELEMETRY_CLUSTER = [
    activityPage,
    meetingsPage,
    dashboardsPage,
    appsPage,
    portalsPage,
    zavorthsPage,
    agentsPage,
    approvalsPage,
    channelsPage,
    cloudWorkersPage,
    usagePage,
    debugPage,
    logsPage,
    cronPage,
  ] as const;

  private static readonly GOVERNANCE_SETTINGS_CLUSTER = [
    connectionPage,
    labsPage,
    aboutPage,
    codexPage,
    ...configPages,
    modelSetupPage,
    modelProvidersPage,
    memoryImportPage,
    profilePage,
    worktreesPage,
    systemsPage,
    secretsPage,
    searchPage,
    devicePage,
    devicePermissionsPage,
    devicesPage,
  ] as const;

  private static readonly EXTENSION_ECOSYSTEM_CLUSTER = [
    skillWorkshopPage,
    ...skillsPages,
    ...pluginsPages,
    pluginPage,
  ] as const;

  public static assembleCatalog(): readonly AppRoute[] {
    const rawClusterList: readonly AppRoute[] = [
      ...this.CORE_WORKSPACE_CLUSTER,
      ...this.OPERATION_TELEMETRY_CLUSTER,
      ...this.GOVERNANCE_SETTINGS_CLUSTER,
      ...this.EXTENSION_ECOSYSTEM_CLUSTER,
    ];

    return rawClusterList.map((definition) => this.injectResilientLoader(definition));
  }

  private static injectResilientLoader(rawDef: AppRoute): AppRoute {
    const originalLoader = rawDef.loader;
    return {
      ...rawDef,
      component: () =>
        retryControlUiImport(async () => {
          const loadedModule = await rawDef.component();
          await i18n.prepareLocale();
          return loadedModule;
        }),
      loader: originalLoader
        ? (ctx, opts) => retryControlUiImport(() => originalLoader(ctx, opts), opts.signal)
        : undefined,
    };
  }
}

const sovereignCompiledRoutes = SovereignRouteRegistry.assembleCatalog();

/**
 * Normalizes destination paths according to domain-specific canonical requirements.
 */
function resolveCanonicalTarget(
  routeId: RouteId | null,
  targetLocation: RouteLocation,
  basePath: string,
): RouteLocation {
  switch (routeId) {
    case "workboard":
      return resolveWorkboardRouteLocation(targetLocation, basePath).canonicalLocation ?? targetLocation;
    case "plugin":
      return canonicalPluginTabLocation(targetLocation, basePath);
    case "plugins":
    case "plugin-settings":
      return canonicalPluginsRouteLocation(targetLocation, basePath) ?? targetLocation;
    default:
      return targetLocation;
  }
}

/**
 * Maps dynamic entity routes (like sessions, tasks, or resources) into canonical path and search params.
 */
function mapDynamicHistoryLocation(
  rawLocation: ReturnType<RouterHistory["location"]>,
  basePath: string,
): ReturnType<RouterHistory["location"]> {
  const dynamicMatch = dynamicRouteFromPath(rawLocation.pathname, basePath);
  if (!dynamicMatch) {
    return rawLocation;
  }
  const [dynRouteId, queryParamKey, queryParamVal] = dynamicMatch;
  const paramAccumulator = new URLSearchParams(rawLocation.search);
  paramAccumulator.set(queryParamKey, queryParamVal);
  return {
    ...rawLocation,
    pathname: pathForRoute(dynRouteId, basePath),
    search: `?${paramAccumulator.toString()}`,
  };
}

function verifyRouteNotFoundType(candidate: unknown): candidate is RouteNotFound {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    "type" in candidate &&
    (candidate as { type?: string }).type === "notFound"
  );
}

async function suppressNotFoundError(executingNavigation: Promise<void>): Promise<void> {
  try {
    await executingNavigation;
  } catch (rejection) {
    if (!verifyRouteNotFoundType(rejection)) {
      throw rejection;
    }
  }
}

/**
 * Coordinates resilient session reconnection, recovery revalidation, and plugin lifecycle events.
 */
class GatewaySessionRecoveryCoordinator {
  private isSubscribed = true;
  private recoveryQueued = false;
  private readonly verifiedCacheKeys = new WeakSet<AbortController>();
  private observedHello = this.context.gateway.snapshot.hello;
  private pendingInterruption: InterruptedSessionTracker | undefined;

  constructor(
    private readonly router: ApplicationRouter,
    private readonly history: RouterHistory,
    private readonly basePath: string,
    private readonly context: ApplicationContext,
    private readonly downstreamListener: (loc: RouteLocation) => void,
  ) {}

  public initialize(): () => void {
    const unsubscribeSession = this.router.subscribe(() => this.evaluateSessionRecovery());
    const unsubscribeGateway = this.context.gateway.subscribe((snapshot) => {
      this.evaluateSessionRecovery();
      this.handleGatewaySnapshotUpdate(snapshot);
    });
    const unsubscribeHistory = this.history.listen((targetLoc) => {
      this.handleHistoryNavigation(targetLoc);
    });

    return () => {
      this.isSubscribed = false;
      this.pendingInterruption = undefined;
      unsubscribeSession();
      unsubscribeGateway();
      unsubscribeHistory();
    };
  }

  private getCurrentActiveTarget(): RouteMatch | undefined {
    const currentState = this.router.getState();
    return currentState.pendingMatches[0] ?? currentState.matches[0];
  }

  private async executeSessionVerification(
    target: RouteMatch,
    verifySession: boolean,
  ): Promise<void> {
    const { client, hello } = this.context.gateway.snapshot;
    const currentScope = gatewayPresentationScope(this.context.gateway);
    const validateIntegrity = () =>
      this.isSubscribed &&
      this.context.gateway.snapshot.phase === "connected" &&
      this.context.gateway.snapshot.client === client &&
      this.context.gateway.snapshot.hello === hello &&
      gatewayPresentationScope(this.context.gateway) === currentScope &&
      this.getCurrentActiveTarget()?.abortController === target.abortController &&
      this.router.getState().pendingMatches.length === 0;

    try {
      const { verifyChatSessionRoute } = await import("./pages/chat/route-loader.ts");
      await verifyChatSessionRoute(this.context, target, verifySession, validateIntegrity, () =>
        this.router.revalidate(this.context, target.routeId),
      );
    } catch {
      // Retain established conversation on network blip without purging state.
    }
  }

  private evaluateSessionRecovery(): void {
    const activeTarget = this.getCurrentActiveTarget();
    if (!activeTarget || !isSessionRouteId(activeTarget.routeId)) {
      this.pendingInterruption = undefined;
      return;
    }

    const currentScope = gatewayPresentationScope(this.context.gateway);
    if (this.pendingInterruption?.controller !== activeTarget.abortController) {
      this.pendingInterruption = undefined;
    }
    if (this.pendingInterruption && this.pendingInterruption.scope !== currentScope) {
      return;
    }

    const currentPhase = this.context.gateway.snapshot.phase;
    if (currentPhase !== "connected") {
      if (
        activeTarget.status === "pending" ||
        activeTarget.status === "success" ||
        activeTarget.isFetching === "loader"
      ) {
        this.pendingInterruption = {
          controller: activeTarget.abortController,
          scope: currentScope,
          verifySession:
            this.pendingInterruption?.verifySession === true ||
            this.observedHello !== null ||
            activeTarget.data !== undefined,
        };
      }
      return;
    }

    if (activeTarget.status === "success" && !activeTarget.isFetching) {
      const savedInterruption = this.pendingInterruption;
      this.pendingInterruption = undefined;
      const parsedData = activeTarget.data as ChatRouteData | undefined;

      if (
        parsedData?.kind === "session" &&
        parsedData.sessionResolutionFromCache === "snapshot" &&
        !this.verifiedCacheKeys.has(activeTarget.abortController)
      ) {
        this.verifiedCacheKeys.add(activeTarget.abortController);
        void this.executeSessionVerification(activeTarget, false);
      } else if (savedInterruption) {
        void this.executeSessionVerification(activeTarget, savedInterruption.verifySession);
      }
    }

    if (!this.pendingInterruption || this.recoveryQueued || activeTarget.status !== "error") {
      return;
    }

    this.recoveryQueued = true;
    queueMicrotask(() => {
      this.recoveryQueued = false;
      const freshTarget = this.getCurrentActiveTarget();
      if (
        !this.isSubscribed ||
        !this.pendingInterruption ||
        freshTarget?.abortController !== this.pendingInterruption.controller ||
        gatewayPresentationScope(this.context.gateway) !== this.pendingInterruption.scope ||
        this.context.gateway.snapshot.phase !== "connected" ||
        freshTarget.status !== "error"
      ) {
        return;
      }

      this.pendingInterruption = undefined;
      freshTarget.abortController.abort();
      if (this.getCurrentActiveTarget()?.abortController !== freshTarget.abortController) {
        return;
      }

      void this.router
        .navigate(
          freshTarget.routeId,
          this.context,
          { history: "none", revalidate: true },
          freshTarget.location,
        )
        .catch(() => undefined);
    });
  }

  private handleGatewaySnapshotUpdate(snapshot: ApplicationContext["gateway"]["snapshot"]): void {
    if (this.observedHello === snapshot.hello) {
      return;
    }
    this.observedHello = snapshot.hello;
    setPluginTabSlugs(snapshot.hello?.controlUiTabs);

    queueMicrotask(() => {
      if (!this.isSubscribed || this.context.gateway.snapshot.phase !== "connected") {
        return;
      }
      const currentLocation = this.history.location();
      const canonicalTarget = canonicalPluginTabLocation(currentLocation, this.basePath);
      const routerState = this.router.getState();

      if (routerState.pendingMatches.some((m) => !sameRouteLocation(m.location, currentLocation))) {
        return;
      }

      const isPluggedTabRoute =
        currentLocation.pathname !== pathForRoute("plugin", this.basePath) &&
        [...routerState.matches, ...routerState.pendingMatches].some((m) => m.routeId === "plugin");

      if (
        !sameRouteLocation(currentLocation, canonicalTarget) ||
        (isPluggedTabRoute && pluginTabSlugFromPath(currentLocation.pathname, this.basePath))
      ) {
        void this.router
          .navigate("plugin", this.context, { history: "replace" }, canonicalTarget)
          .catch((failure: unknown) => {
            console.error("[zavorth] Sovereign plugin tab navigation failed", failure);
          });
      } else if (isPluggedTabRoute) {
        this.downstreamListener(currentLocation);
      }
    });
  }

  private handleHistoryNavigation(nextLocation: RouteLocation): void {
    if (this.context.nativeConversation?.interceptNavigation(nextLocation)) {
      const activeLoc = this.router.getState().location;
      if (activeLoc) {
        this.history.replace(activeLoc);
      }
      return;
    }

    const canonicalResolved = resolveCanonicalTarget(
      routeIdFromPath(nextLocation.pathname, this.basePath),
      nextLocation,
      this.basePath,
    );

    if (!sameRouteLocation(nextLocation, canonicalResolved)) {
      this.history.replace(canonicalResolved);
    }

    const dynamicRouteMatch = dynamicRouteFromPath(canonicalResolved.pathname, this.basePath);
    if (dynamicRouteMatch) {
      void this.router
        .navigate(dynamicRouteMatch[0], this.context, { history: "none" }, canonicalResolved)
        .catch((err: unknown) => {
          console.error("[zavorth] Sovereign dynamic route navigation failed", err);
        });
      return;
    }

    this.downstreamListener(canonicalResolved);
  }
}

/**
 * Pre-warms route chunk downloads without executing route loaders.
 */
export function warmApplicationRouteModule(
  router: ApplicationRouter,
  location: RouteLocation,
  basePath: string,
): void {
  const extractedId = routeIdFromPath(location.pathname, basePath);
  const matchingRoute = extractedId ? router.getRoute(extractedId) : null;
  if (matchingRoute) {
    void Promise.resolve(matchingRoute.component()).catch(() => undefined);
  }
}

/**
 * Factory creating sovereign instance of Cockpit application router.
 */
export function createApplicationRouter(): ApplicationRouter {
  const routerInstance = createRouter<RouteId, ApplicationContext, AppRouteModule>({
    routes: sovereignCompiledRoutes,
  });

  return {
    ...routerInstance,
    navigate: (routeId, context, options, location) => {
      const targetDestination = location ?? locationForRoute(routeId, context.basePath);
      if (context.nativeConversation?.interceptNavigation(targetDestination)) {
        return Promise.resolve();
      }
      const finalizedLocation = location
        ? resolveCanonicalTarget(routeId, location, context.basePath)
        : undefined;
      return routerInstance.navigate(routeId, context, options, finalizedLocation);
    },
    routeIdFromPath,
  };
}

/**
 * Mounts and starts the Sovereign application router lifecycle within the browser window.
 */
export async function startApplicationRouter(
  router: ApplicationRouter,
  history: RouterHistory,
  basePath: string,
  context: ApplicationContext,
): Promise<void> {
  setPluginTabSlugs(context.gateway.snapshot.hello?.controlUiTabs);
  let activeLocation = history.location();
  const initialCanonical = resolveCanonicalTarget(
    routeIdFromPath(activeLocation.pathname, basePath),
    activeLocation,
    basePath,
  );

  if (!sameRouteLocation(activeLocation, initialCanonical)) {
    history.replace(initialCanonical);
    activeLocation = history.location();
  }

  const agentDeepLink = agentRouteFromPath(activeLocation.pathname, basePath);
  if (agentDeepLink?.invalidPanel) {
    history.replace({
      ...activeLocation,
      pathname: pathForAgentPanel(agentDeepLink.agentId, null, basePath),
    });
    activeLocation = history.location();
  }

  if (
    routeIdFromPath(activeLocation.pathname, basePath) === null &&
    !pluginSlugCandidate(activeLocation.pathname, basePath)
  ) {
    history.replace({
      ...activeLocation,
      pathname: router.pathForRoute("chat", basePath),
    });
    activeLocation = history.location();
  }

  const initialDynamic = dynamicRouteFromPath(activeLocation.pathname, basePath);

  const wrappedApplicationHistory: RouterHistory = {
    location: () => mapDynamicHistoryLocation(history.location(), basePath),
    push: (nextDest) => {
      retireBootComposer();
      history.push(nextDest);
    },
    replace: (nextDest) => history.replace(nextDest),
    listen: (listener) => {
      const coordinator = new GatewaySessionRecoveryCoordinator(
        router,
        history,
        basePath,
        context,
        listener,
      );
      return coordinator.initialize();
    },
  };

  await suppressNotFoundError(router.start(wrappedApplicationHistory, basePath, context));

  if (
    initialDynamic &&
    !context.lifecycleAbortSignal?.aborted &&
    sameRouteLocation(history.location(), activeLocation)
  ) {
    await suppressNotFoundError(
      router.navigate(initialDynamic[0], context, { history: "none" }, activeLocation),
    );
  }
}

export {
  APP_ROUTE_IDS,
  isRouteId,
  locationForRoute,
  routeIdFromPath,
  type RouteId,
} from "./app-route-paths.ts";
