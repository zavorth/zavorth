import type { ConversationListItem, ConversationListResult } from "@zavorth/gateway-protocol";
import { createStore } from "solid-js";
import type { CronFormState, CronState } from "../../../lib/cron/types.ts";
import { formatUiError } from "../../../lib/format-error.ts";
import type { GatewayConnectionScope } from "../../../lib/gateway-connection-lifecycle.ts";
import type { AutomationDirectoryRoute } from "../contracts/AutomationContracts.ts";

export type DeliveryConversationsDependencies = {
  currentCronState: () => CronState;
  canManage: () => boolean;
  captureConnection: () => GatewayConnectionScope | null;
  isCurrentConnection: (scope: GatewayConnectionScope) => boolean;
};

export class AutomationDeliveryCoordinator {
  public static invalidateStaleRoute(
    current: CronFormState,
    patch: Partial<CronFormState>,
  ): Partial<CronFormState> {
    const targetAgentId =
      (patch.clearAgent ?? current.clearAgent) ? "" : (patch.agentId ?? current.agentId).trim();
    const hasAgentChanged = targetAgentId !== (current.clearAgent ? "" : current.agentId.trim());

    const hasDeliveryIdentityChanged =
      ("deliveryMode" in patch && patch.deliveryMode !== current.deliveryMode) ||
      ("deliveryTarget" in patch && patch.deliveryTarget !== current.deliveryTarget) ||
      ("deliveryChannel" in patch &&
        patch.deliveryChannel?.trim() !== current.deliveryChannel.trim()) ||
      ("deliveryAccountId" in patch &&
        patch.deliveryAccountId?.trim() !== current.deliveryAccountId.trim()) ||
      ("deliveryTo" in patch && patch.deliveryTo?.trim() !== current.deliveryTo.trim()) ||
      hasAgentChanged;

    const hasFailureAlertIdentityChanged =
      ("failureAlertMode" in patch && patch.failureAlertMode !== current.failureAlertMode) ||
      ("failureAlertDeliveryMode" in patch &&
        patch.failureAlertDeliveryMode !== current.failureAlertDeliveryMode) ||
      ("failureAlertChannel" in patch &&
        patch.failureAlertChannel?.trim() !== current.failureAlertChannel.trim()) ||
      ("failureAlertAccountId" in patch &&
        patch.failureAlertAccountId?.trim() !== current.failureAlertAccountId.trim()) ||
      ("failureAlertTo" in patch && patch.failureAlertTo?.trim() !== current.failureAlertTo.trim()) ||
      hasAgentChanged;

    const resolved =
      hasDeliveryIdentityChanged && patch.deliveryThreadId === undefined
        ? { ...patch, deliveryThreadId: undefined }
        : patch;

    return hasFailureAlertIdentityChanged && patch.failureAlertThreadId === undefined
      ? { ...resolved, failureAlertThreadId: undefined }
      : resolved;
  }

  public static requiresDirectoryReload(current: CronFormState, next: CronFormState): boolean {
    return (
      next.deliveryMode !== current.deliveryMode ||
      next.deliveryTarget !== current.deliveryTarget ||
      next.deliveryChannel !== current.deliveryChannel ||
      next.agentId !== current.agentId
    );
  }

  public static readDirectoryRoute(cronState: CronState): AutomationDirectoryRoute {
    return {
      mode: cronState.cronForm.deliveryMode,
      target: cronState.cronForm.deliveryTarget,
      channel: cronState.cronForm.deliveryChannel.trim(),
      agentId: cronState.cronForm.agentId.trim() || cronState.cronAgentId?.trim() || "",
    };
  }

  public static isSameDirectoryRoute(
    read: AutomationDirectoryRoute | null,
    next: AutomationDirectoryRoute,
  ): boolean {
    return (
      read !== null &&
      read.mode === next.mode &&
      read.target === next.target &&
      read.channel === next.channel &&
      read.agentId === next.agentId
    );
  }

  public static createDeliveryConversations(deps: DeliveryConversationsDependencies) {
    const [state, setState] = createStore<{
      conversations: ConversationListItem[];
      error: string | null;
    }>({ conversations: [], error: null });

    let activeRequestId = 0;
    let editorEpoch = 0;
    let currentDirectoryRoute: AutomationDirectoryRoute | null = null;

    const clear = () => {
      activeRequestId += 1;
      setState((draft) => {
        draft.conversations = [];
        draft.error = null;
      });
      currentDirectoryRoute = null;
    };

    const retireEditor = () => {
      editorEpoch += 1;
      clear();
    };

    const openEditor = () => {
      editorEpoch += 1;
      void load();
    };

    const isOwnedBy = (
      cronState: CronState,
      connectionScope: GatewayConnectionScope | null,
      generation?: number,
    ): boolean => {
      return (
        deps.currentCronState() === cronState &&
        connectionScope !== null &&
        deps.isCurrentConnection(connectionScope) &&
        deps.canManage() &&
        (generation === undefined || editorEpoch === generation)
      );
    };

    const retireExitedEditor = (
      cronState: CronState,
      connectionScope: GatewayConnectionScope | null,
      generation: number,
    ) => {
      if (isOwnedBy(cronState, connectionScope, generation)) {
        retireEditor();
      }
    };

    const afterSave = (
      cronState: CronState,
      connectionScope: GatewayConnectionScope | null,
      generation: number,
      stillEditing: boolean,
    ) => {
      if (!isOwnedBy(cronState, connectionScope, generation)) {
        return;
      }
      clear();
      if (stillEditing) {
        void load(cronState);
      } else {
        editorEpoch += 1;
      }
    };

    const reconcileRoute = (
      cronState: CronState,
      connectionScope: GatewayConnectionScope | null,
      generation: number,
    ) => {
      if (
        AutomationDeliveryCoordinator.isSameDirectoryRoute(
          currentDirectoryRoute,
          AutomationDeliveryCoordinator.readDirectoryRoute(cronState),
        )
      ) {
        return;
      }
      afterSave(cronState, connectionScope, generation, Boolean(cronState.cronEditingJob));
    };

    const load = async (cronState: CronState = deps.currentCronState()) => {
      const requestId = ++activeRequestId;
      setState((draft) => {
        draft.conversations = [];
        draft.error = null;
      });
      const client = cronState.client;
      const route = AutomationDeliveryCoordinator.readDirectoryRoute(cronState);
      currentDirectoryRoute = route;

      const { mode, channel, agentId } = route;
      if (
        !deps.canManage() ||
        !client ||
        mode !== "announce" ||
        route.target === "owner" ||
        !agentId ||
        channel === "last"
      ) {
        return;
      }

      const connectionScope = deps.captureConnection();
      if (!connectionScope) {
        return;
      }

      const isCurrent = () => requestId === activeRequestId && isOwnedBy(cronState, connectionScope);

      try {
        const result = await client.request<ConversationListResult>("conversations.list", {
          agentId,
          channel,
          limit: 100,
        });
        if (isCurrent()) {
          setState((draft) => {
            draft.conversations = result.conversations;
            draft.error = null;
          });
        }
      } catch (err) {
        if (isCurrent()) {
          setState((draft) => {
            draft.conversations = [];
            draft.error = `Couldn’t load recipient suggestions. Check the Gateway connection and try again. Details: ${formatUiError(err)}`;
          });
        }
      }
    };

    return {
      get conversations() {
        return state.conversations;
      },
      get error() {
        return state.error;
      },
      get generation() {
        return editorEpoch;
      },
      clear,
      retireEditor,
      openEditor,
      retireExitedEditor,
      afterSave,
      reconcileRoute,
      load,
    };
  }
}

export const invalidateStaleDeliveryRoute = AutomationDeliveryCoordinator.invalidateStaleRoute;
export const requiresDirectoryReload = AutomationDeliveryCoordinator.requiresDirectoryReload;
export const createDeliveryConversations = AutomationDeliveryCoordinator.createDeliveryConversations;
