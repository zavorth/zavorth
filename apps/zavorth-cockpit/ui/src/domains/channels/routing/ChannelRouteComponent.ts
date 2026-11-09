import { defineSolidPage } from "../../../app-route-types.tsx";
import type { ApplicationContext } from "../../../app/context.ts";

/**
 * Sovereign factory delivering omnichannel messaging platforms and gateway adapter integration route.
 */
class SovereignChannelsRouteEngine {
  public static buildPageDefinition() {
    return defineSolidPage(
      "channels",
      () => import("../orchestration/ChannelsPageComponent.tsx").then(({ ChannelsPage }) => ChannelsPage),
      {
        loader: (appContext: ApplicationContext) => {
          const syncOperation = Promise.all([
            import("../../../lib/channels/index.ts").then(({ createChannelCapability }) =>
              appContext.acquireChannels(createChannelCapability).refresh(false),
            ),
            appContext.runtimeConfig.ensureLoaded(),
          ]);

          void syncOperation.then(
            () => {
              void appContext.runtimeConfig.ensureSchemaLoaded();
            },
            () => undefined,
          );
        },
      },
    );
  }
}

export const page = SovereignChannelsRouteEngine.buildPageDefinition();
