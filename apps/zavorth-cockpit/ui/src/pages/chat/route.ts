import type { RouteLocation } from "@zavorth/uirouter";
import { definePage } from "@zavorth/uirouter";
import { INTERNAL_SESSION_PATH_PARAM, pathForRoute, routePageSpec } from "../../app-route-paths.ts";
import { sessionRefFromPath } from "../../app-session-route-paths.ts";
import type { ApplicationContext } from "../../app/context.ts";
import { gatewayPresentationScope } from "../../app/gateway-presentation-scope.ts";
import type { BoardFace } from "../../lib/board/settings.ts";
import {
  buildAgentMainSessionKey,
  resolveUiConfiguredMainKey,
} from "../../lib/sessions/session-key.ts";
import { preloadSessionMessageSubscriptions } from "../../lib/sessions/session-scoped-operations.ts";
import { PendingSessionCreate } from "./pending-session-create-lazy.ts";
import { sessionRouteHints } from "./route-draft.ts";

/**
 * Sovereign factory engine configuring conversation and dashboard face routes.
 */
class SovereignConversationRouteEngine {
  public static createSurfaceDefinition(face: BoardFace) {
    return definePage({
      ...routePageSpec(face),

      loaderDeps: (context: ApplicationContext, incomingLocation: RouteLocation): string => {
        const queryParams = new URLSearchParams(incomingLocation.search);
        const isStaticFacePath = incomingLocation.pathname === pathForRoute(face, context.basePath);
        const resolvedPath = isStaticFacePath ? queryParams.get(INTERNAL_SESSION_PATH_PARAM) : null;

        if (resolvedPath) {
          queryParams.delete(INTERNAL_SESSION_PATH_PARAM);
        }

        const serializedSearch = queryParams.toString();
        const activeScopeKey = gatewayPresentationScope(context.gateway).key;
        const normalizedTarget = resolvedPath ?? incomingLocation.pathname;

        return `${activeScopeKey}\u0000${normalizedTarget}\u0000${serializedSearch ? `?${serializedSearch}` : ""}`;
      },

      loader: (context: ApplicationContext, loaderOptions) => {
        void preloadSessionMessageSubscriptions().catch(() => undefined);

        if (context.chatSubmissions.creating) {
          const mainKeyIdentifier = resolveUiConfiguredMainKey({
            agentsList: context.agents.state.agentsList,
            hello: context.gateway.snapshot.hello,
          });

          const currentPathname =
            loaderOptions.location.pathname === pathForRoute(face, context.basePath)
              ? (new URLSearchParams(loaderOptions.location.search).get(INTERNAL_SESSION_PATH_PARAM) ??
                loaderOptions.location.pathname)
              : loaderOptions.location.pathname;

          const sessionTarget = sessionRefFromPath(currentPathname, context.basePath, mainKeyIdentifier);
          const computedSessionKey =
            sessionTarget?.kind === "main"
              ? buildAgentMainSessionKey({ agentId: sessionTarget.agentId, mainKey: mainKeyIdentifier })
              : sessionTarget?.kind === "literal"
                ? sessionTarget.sessionKey
                : undefined;

          const activeCreation = computedSessionKey
            ? context.chatSubmissions.creationFor(computedSessionKey)
            : undefined;

          if (sessionTarget?.namespace === face && activeCreation && !activeCreation.admitted) {
            loaderOptions.signal.throwIfAborted();
            const draftPayload = {
              kind: "session" as const,
              sessionKey: activeCreation.sessionKey,
              agentId: sessionTarget.agentId,
              ...sessionRouteHints(loaderOptions.location),
              face,
              creation: activeCreation,
            };

            if (sessionTarget.kind === "main") {
              return draftPayload;
            }

            return PendingSessionCreate.preload().then(() => {
              loaderOptions.signal.throwIfAborted();
              return draftPayload;
            });
          }
        }

        return import("./route-loader.ts").then((routeLoaderModule) =>
          routeLoaderModule.loadSessionPage(context, face, loaderOptions),
        );
      },

      component: () => {
        const componentBundle = import("./route-entry.ts");
        if (face === "dashboard") {
          void import("./chat-pane-sidebar-view.tsx")
            .then(({ ChatSidebarRegion }) => ChatSidebarRegion.preload())
            .catch(() => undefined);
          void import("./board-session-surface.tsx")
            .then(({ BoardView }) => BoardView.preload())
            .catch(() => undefined);
        }
        return componentBundle;
      },
    });
  }
}

export const pages = [
  SovereignConversationRouteEngine.createSurfaceDefinition("chat"),
  SovereignConversationRouteEngine.createSurfaceDefinition("dashboard"),
] as const;
