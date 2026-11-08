import type * as ApplicationContract from "../../app/context.ts";
import type * as ChatPageContract from "./chat-page-types.ts";
import * as CoordinatorModule from "../../domains/chat/orchestration/ChatPageStateCoordinator.ts";

export type SovereignChatSessionStateStore = CoordinatorModule.SovereignChatSessionStateStore;
export const SovereignChatPageStateCoordinator = CoordinatorModule.ChatPageStateCoordinator;

export const createChatPageState = (
  hostHandle: ChatPageContract.ChatPageHost,
  pageProperties: ChatPageContract.ChatPageProps,
  appContext: ApplicationContract.ApplicationContext,
) => ((stateCoordinator = new CoordinatorModule.ChatPageStateCoordinator(hostHandle, pageProperties, appContext)) => ({
  snapshot: stateCoordinator.setupReactiveEffects(),
  sessionSplitAvailable: () => stateCoordinator.canSplitCurrentSession(),
  sessionDrop: stateCoordinator.dropIndicator,
}))();
