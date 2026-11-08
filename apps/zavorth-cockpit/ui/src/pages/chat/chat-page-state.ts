import type { ApplicationContext } from "../../app/context.ts";
import {
  ChatPageStateCoordinator,
  type SovereignChatSessionStateStore,
} from "../../domains/chat/orchestration/ChatPageStateCoordinator.ts";
import type { ChatPageHost, ChatPageProps } from "./chat-page-types.ts";

export type { SovereignChatSessionStateStore };
export { ChatPageStateCoordinator as SovereignChatPageStateCoordinator };

/**
 * Creates and binds reactive session state for the chat presentation host.
 */
export function createChatPageState(
  host: ChatPageHost,
  props: ChatPageProps,
  application: ApplicationContext,
) {
  const coordinator = new ChatPageStateCoordinator(host, props, application);
  const snapshot = coordinator.setupReactiveEffects();

  return {
    snapshot,
    sessionSplitAvailable: () => coordinator.canSplitCurrentSession(),
    sessionDrop: coordinator.dropIndicator,
  };
}
