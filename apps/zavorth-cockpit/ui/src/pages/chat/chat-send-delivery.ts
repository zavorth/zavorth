import { loadStreamingMarkdown } from "../../components/markdown-live-loader.ts";
import type { ChatQueueItem } from "../../lib/chat/chat-types.ts";
import {
  INTERRUPTED_SETTINGS_WAIT_ERROR,
  sameQueuedDeliveryVersion,
} from "../../lib/chat/outbox-store-codec.ts";
import { listStoredChatOutboxes } from "../../lib/chat/outbox-store-projection.ts";
import { formatUiError } from "../../lib/format-error.ts";
import { scopedAgentIdForSession, visibleSessionMatches } from "../../lib/sessions/navigation.ts";
import { captureChatConnectionOwner } from "./chat-connection-owner.ts";
import {
  flushStoredChatOutbox,
  scheduleStoredChatOutboxDrain as scheduleOutboxDrain,
  type ChatOutboxDrainDependencies,
  type QueuedChatSendOptions,
  type QueuedChatSendResult,
} from "./chat-outbox-drain.ts";
import { chatOutboxOwner } from "./chat-outbox-owner.ts";
import { readQueuedMessageById } from "./chat-queue.ts";
import type { ChatHost } from "./chat-send-contract.ts";
import {
  deliveryStateWriter,
  finishChatDeliveryAdmission,
  resolveQueuedChatLeaf,
  settleDeliverySettings,
  waitForQueuedChatHistory,
} from "./chat-send-queue-state.ts";
import { surfaceChatDeliveryFailure } from "./chat-send-support.ts";
import { getPendingChatPickerPatch } from "./chat-settings-patches.ts";
import { resetChatInputHistoryNavigation } from "./input-history.ts";
import { hasDirectSessionRun, isChatBusy } from "./run-lifecycle.ts";
import { scheduleChatScroll } from "./scroll.ts";

/**
 * SovereignChatDeliveryPipeline handles the staging, preflight verification, markdown streaming,
 * and wire transport for outbound messages in the Zavorth Cockpit.
 */
export class SovereignChatDeliveryPipeline {
  static async transmitQueuedMessage(
    hostContext: ChatHost,
    messageId: string,
    sendOptions?: QueuedChatSendOptions,
    fallbackSessionKey = hostContext.sessionKey,
    allowNativeRecovery = true,
  ): Promise<QueuedChatSendResult> {
    const selectedStorageMode = sendOptions?.storageMode ?? "durable";
    const isCurrentConnection = captureChatConnectionOwner(hostContext, false);

    let activeQueuedItem = readQueuedMessageById(hostContext, messageId);
    const isPermittedCommandReset =
      activeQueuedItem?.localCommandName === "reset" && Boolean(sendOptions?.target);

    if (
      !activeQueuedItem ||
      activeQueuedItem.pendingRunId ||
      (activeQueuedItem.localCommandName && !isPermittedCommandReset)
    ) {
      return "failed";
    }

    const effectiveTargetSessionKey = activeQueuedItem.sessionKey ?? fallbackSessionKey;
    const effectiveTargetAgentId = activeQueuedItem.agentId;

    const verifyExecutionEligibility = (): boolean => {
      if (!sendOptions?.canDispatch || sendOptions.canDispatch()) {
        return true;
      }
      deliveryStateWriter(hostContext, selectedStorageMode, messageId)(
        "failed",
        INTERRUPTED_SETTINGS_WAIT_ERROR,
      );
      surfaceChatDeliveryFailure(
        hostContext,
        effectiveTargetSessionKey,
        effectiveTargetAgentId,
        INTERRUPTED_SETTINGS_WAIT_ERROR,
      );
      return false;
    };

    if (!verifyExecutionEligibility()) {
      return "failed";
    }

    let targetLeafNodeId = resolveQueuedChatLeaf(hostContext, activeQueuedItem, sendOptions);
    const historyPromise = activeQueuedItem.sendAttempts
      ? undefined
      : waitForQueuedChatHistory(hostContext, activeQueuedItem, fallbackSessionKey, sendOptions);

    if (historyPromise) {
      const historyResolution = await historyPromise;
      if (!verifyExecutionEligibility()) {
        return "failed";
      }
      if (!historyResolution) {
        return "pending";
      }
      activeQueuedItem = historyResolution.item;
      targetLeafNodeId = historyResolution.expectedLeafEntryId;
    }

    const { sendPreparedChatQueueItem: sendPreparedFn, error: preparationFault } = await Promise.all([
      import("./chat-send-delivery.runtime.ts").then((mod) => mod.sendPreparedChatQueueItem),
      loadStreamingMarkdown(),
    ]).then(
      ([sendFn]) => ({ sendPreparedChatQueueItem: sendFn, error: undefined }),
      (fault: unknown) => ({ sendPreparedChatQueueItem: undefined, error: fault }),
    );

    if (!isCurrentConnection()) {
      return "pending";
    }

    const reloadedItem = readQueuedMessageById(hostContext, messageId);
    if (!reloadedItem || !sameQueuedDeliveryVersion(reloadedItem, activeQueuedItem)) {
      return "pending";
    }

    if (!verifyExecutionEligibility()) {
      return "failed";
    }

    if (!sendPreparedFn) {
      const formattedErr = formatUiError(preparationFault);
      deliveryStateWriter(hostContext, selectedStorageMode, messageId)("failed", formattedErr);
      surfaceChatDeliveryFailure(
        hostContext,
        effectiveTargetSessionKey,
        effectiveTargetAgentId,
        formattedErr,
      );
      return "failed";
    }

    return sendPreparedFn(
      hostContext,
      reloadedItem,
      targetLeafNodeId,
      sendOptions,
      fallbackSessionKey,
      allowNativeRecovery,
      verifyExecutionEligibility,
    );
  }

  static async dispatchQueueItemDelivery(
    hostContext: ChatHost,
    itemRecord: ChatQueueItem,
    options: QueuedChatSendOptions = {},
  ): Promise<QueuedChatSendResult> {
    const boundSessionKey = itemRecord.sessionKey ?? hostContext.sessionKey;
    const mode = options.storageMode ?? "durable";
    const routingKey = options.routingSessionKey ?? boundSessionKey;
    const isConnectionActive = captureChatConnectionOwner(hostContext, false);

    const targetAgentIdentifier =
      itemRecord.agentId ?? scopedAgentIdForSession(hostContext, routingKey) ?? undefined;
    const enrichedOptions = { ...options, routingSessionKey: routingKey, storageMode: mode };

    let outcome: QueuedChatSendResult;

    if (mode === "memory") {
      outcome = await this.transmitQueuedMessage(hostContext, itemRecord.id, enrichedOptions, boundSessionKey);
    } else {
      const matchedOutbox = listStoredChatOutboxes(hostContext).find((candidate) =>
        candidate.queue.some((q) => q.id === itemRecord.id),
      );

      if (!matchedOutbox) {
        chatOutboxOwner(hostContext).syncHost(hostContext);
        return "pending";
      }

      const executeDrain = async (admittedRecord: ChatQueueItem): Promise<QueuedChatSendResult> => {
        const isTargetVisible = visibleSessionMatches(hostContext, routingKey, admittedRecord.agentId);

        if (
          isTargetVisible &&
          !admittedRecord.queueMode &&
          !enrichedOptions.allowActiveRunSend &&
          (isChatBusy(hostContext) || hasDirectSessionRun(hostContext))
        ) {
          const parkResult = finishChatDeliveryAdmission(
            hostContext,
            admittedRecord,
            mode,
            boundSessionKey,
            enrichedOptions,
          );

          if (typeof parkResult === "string") {
            if (parkResult === "pending") {
              void scheduleOutboxDrain(
                hostContext,
                matchedOutbox,
                chatOutboxDrainDependencies,
                undefined,
                undefined,
                undefined,
                true,
              );
            }
            return parkResult;
          }
        }

        if (!hostContext.connected || !hostContext.client) {
          return "pending";
        }

        const drainTask = isTargetVisible
          ? await scheduleOutboxDrain(hostContext, matchedOutbox, chatOutboxDrainDependencies, itemRecord.id, {
              ...enrichedOptions,
              pendingSettings: undefined,
            })
          : await scheduleOutboxDrain(hostContext, matchedOutbox, chatOutboxDrainDependencies);

        return drainTask ?? "pending";
      };

      const pendingPatchSettings = itemRecord.localCommandName
        ? undefined
        : (enrichedOptions.pendingSettings ??
          getPendingChatPickerPatch(hostContext, routingKey, itemRecord.agentId));

      outcome = pendingPatchSettings
        ? await settleDeliverySettings(
            hostContext,
            itemRecord,
            mode,
            boundSessionKey,
            { ...enrichedOptions, pendingSettings: pendingPatchSettings },
            executeDrain,
          )
        : await executeDrain(itemRecord);
    }

    if (outcome === "sent" && visibleSessionMatches(hostContext, boundSessionKey, targetAgentIdentifier)) {
      resetChatInputHistoryNavigation(hostContext);
    }

    if (
      isConnectionActive() &&
      visibleSessionMatches(hostContext, routingKey, targetAgentIdentifier)
    ) {
      scheduleChatScroll(hostContext, true, true);
    }

    if (
      outcome === "sent" &&
      visibleSessionMatches(hostContext, boundSessionKey, targetAgentIdentifier) &&
      !hostContext.chatRunId
    ) {
      void flushStoredChatOutbox(hostContext, chatOutboxDrainDependencies);
    }

    return outcome;
  }
}

export const sendQueuedChatMessage = SovereignChatDeliveryPipeline.transmitQueuedMessage;
export const deliverChatQueueItem = SovereignChatDeliveryPipeline.dispatchQueueItemDelivery;

export const chatOutboxDrainDependencies: ChatOutboxDrainDependencies = {
  sendQueuedChatMessage,
};
