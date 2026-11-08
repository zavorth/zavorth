import { t } from "../../../i18n/index.ts";
import { registerChatGoalsEnglish } from "../../../i18n/locales/en-chat-goals.ts";
import {
  chatQueueMovableSegments,
  compareChatQueueOrder,
  isMovableChatQueueItem,
  reorderChatQueueItems,
} from "../../../lib/chat/chat-queue-order.ts";
import type { ChatQueueItem } from "../../../lib/chat/chat-types.ts";
import { storedChatOutboxScopeKey } from "../../../lib/chat/outbox-store-scope.ts";
import { captureChatOutboxAdmission } from "../../../lib/chat/outbox-store.ts";
import { visibleSessionMatches } from "../../../lib/sessions/navigation.ts";
import { generateUUID } from "../../../lib/uuid.ts";
import { captureChatConnectionOwner } from "../../../pages/chat/chat-connection-owner.ts";
import {
  isExpiredIncognitoSession,
  isInitialChatHistoryUnavailable,
  setChatError,
} from "../../../pages/chat/chat-history-state.ts";
import type { QueuedChatSendOptions } from "../../../pages/chat/chat-outbox-drain.ts";
import { chatOutboxOwner } from "../../../pages/chat/chat-outbox-owner.ts";
import { flushChatQueueForEvent } from "../../../pages/chat/chat-outbox-resume.ts";
import { chatProviderReviewRow } from "../../../pages/chat/chat-provider-review.ts";
import { parkedChatQueueRows, setChatQueuePaused } from "../../../pages/chat/chat-queue-pause.ts";
import { readQueuedMessageById, removeQueuedMessage, updateQueuedMessage } from "../../../pages/chat/chat-queue.ts";
import type { ChatHost } from "../../../pages/chat/chat-send-contract.ts";
import { deliverChatQueueItem } from "../../../pages/chat/chat-send-delivery.ts";
import { canSendVolatileQueueItem, reconnectSafeQueuedSendState } from "../../../pages/chat/chat-send-eligibility.ts";
import { chatOfflineQueueStorageError } from "../../../pages/chat/chat-send-support.ts";
import {
  isQueuedMessageBeingEdited,
  QUEUED_MESSAGE_RETRY_CONFLICT_ERROR,
  QUEUED_MESSAGE_REORDER_CONFLICT_ERROR,
  QUEUED_MESSAGE_STEER_CONFLICT_ERROR,
} from "../../../pages/chat/queued-message-edit.ts";

registerChatGoalsEnglish();

export type ChatQueueMoveResult = "moved" | "rejected" | "noop";

/**
 * Domain Service managing outbound queue mutations, priority reordering, and retry pipelines.
 */
export class ChatQueueActionService {
  private static hasActiveDeliveryAttempt(entry: ChatQueueItem): boolean {
    return Boolean(
      entry.sendRunId &&
      !entry.localCommandName &&
      ((entry.sendAttempts ?? 0) > 0 || entry.sendRequestStartedAtMs !== undefined),
    );
  }

  private static resetRetryState(
    entry: ChatQueueItem,
    sendState: ChatQueueItem["sendState"],
    reviewedSessionId?: string,
  ): ChatQueueItem {
    const renewAdmission =
      !reviewedSessionId &&
      entry.sendState === "failed" &&
      !entry.attachmentStorageError &&
      entry.queueMode !== "steer" &&
      !entry.intent;

    const attempted = !renewAdmission && this.hasActiveDeliveryAttempt(entry);
    return {
      ...entry,
      sendAttempts: attempted ? entry.sendAttempts : 0,
      sendError: entry.sendState === "failed" ? entry.sendError : undefined,
      sendRequestStartedAtMs: attempted ? entry.sendRequestStartedAtMs : undefined,
      sendRunId: renewAdmission ? generateUUID() : entry.sendRunId,
      sessionId: renewAdmission ? undefined : (entry.sessionId ?? reviewedSessionId),
      sendState,
    };
  }

  static resumeQueue(host: ChatHost): void {
    setChatQueuePaused(host, false);
    void flushChatQueueForEvent(host);
  }

  static clearQueue(host: ChatHost): void {
    const parked = parkedChatQueueRows(host);
    for (const item of host.chatQueue) {
      if (
        parked?.has(item.id) &&
        !isQueuedMessageBeingEdited(host, item.id) &&
        removeQueuedMessage(host, item.id, { discard: true }) === "rejected"
      ) {
        setChatError(host, chatOfflineQueueStorageError());
      }
    }
  }

  static moveMessage(host: ChatHost, id: string, targetId: string): ChatQueueMoveResult {
    const owner = chatOutboxOwner(host);
    const located = owner.locate(host, id);
    if (!located || !isMovableChatQueueItem(located.item)) {
      return "noop";
    }
    if (isQueuedMessageBeingEdited(host, id)) {
      setChatError(host, QUEUED_MESSAGE_REORDER_CONFLICT_ERROR);
      return "rejected";
    }

    const scope = owner.snapshot(host, located.scope);
    const offeredSegment = chatQueueMovableSegments(scope).find((rows) =>
      rows.some((row) => row.id === id),
    );
    const fromIndex = offeredSegment?.findIndex((row) => row.id === id) ?? -1;
    const requestedIndex = offeredSegment?.findIndex((row) => row.id === targetId) ?? -1;
    if (fromIndex < 0 || requestedIndex < 0 || fromIndex === requestedIndex || !offeredSegment) {
      return "noop";
    }

    const crossedPeerEdit = offeredSegment
      .slice(Math.min(fromIndex, requestedIndex), Math.max(fromIndex, requestedIndex) + 1)
      .some((row) => isQueuedMessageBeingEdited(host, row.id));
    if (crossedPeerEdit) {
      setChatError(host, QUEUED_MESSAGE_REORDER_CONFLICT_ERROR);
      return "rejected";
    }

    const segment = chatQueueMovableSegments(
      offeredSegment,
      (row) => !isQueuedMessageBeingEdited(host, row.id),
    ).find((rows) => rows.some((row) => row.id === id));
    const segmentTargetIndex = segment?.findIndex((row) => row.id === targetId) ?? -1;
    const moves = reorderChatQueueItems(segment ?? [], id, segmentTargetIndex);
    if (moves.length === 0) {
      return "noop";
    }

    const movedById = new Map(moves.map((item) => [item.id, item]));
    const segmentIds = new Set(segment!.map((item) => item.id));
    const reordered = scope
      .map((item) => movedById.get(item.id) ?? item)
      .toSorted(compareChatQueueOrder);

    if (reordered.some((item, index) => !segmentIds.has(item.id) && scope[index]?.id !== item.id)) {
      return "noop";
    }

    const applied = owner.update(
      host,
      moves.map((moved) => ({
        id: moved.id,
        update: (entry: ChatQueueItem) => ({ ...entry, orderKey: moved.orderKey }),
      })),
    );
    if (applied === null) {
      setChatError(host, chatOfflineQueueStorageError());
      return "rejected";
    }

    for (const key of ["lastError", "chatError"] as const) {
      if (host[key] === QUEUED_MESSAGE_REORDER_CONFLICT_ERROR) {
        host[key] = null;
      }
    }
    return "moved";
  }

  static async retryMessage(host: ChatHost, id: string, canDispatch?: () => boolean): Promise<void> {
    if (
      chatProviderReviewRow(host)?.providerReview ||
      isInitialChatHistoryUnavailable(host) ||
      (canDispatch && !canDispatch())
    ) {
      return;
    }

    const item = host.chatQueue.find((entry) => entry.id === id);
    if (isExpiredIncognitoSession(host, item?.sessionKey ?? host.sessionKey)) {
      return;
    }

    const retriesFailedDelivery = item?.sendState === "failed" && !item.localCommandName;
    const retriesAttempted = item !== undefined && this.hasActiveDeliveryAttempt(item);
    if (isQueuedMessageBeingEdited(host, id)) {
      setChatError(host, QUEUED_MESSAGE_RETRY_CONFLICT_ERROR);
      return;
    }

    const executingStates = new Set(["executing-command", "submitting", "sending", "waiting-model"]);
    if (!item || item.pendingRunId || executingStates.has(item.sendState ?? "")) {
      return;
    }

    const owner = chatOutboxOwner(host);
    const located = owner.locate(host, item.id);
    if (!located) {
      return;
    }

    const needsReviewedBinding =
      retriesAttempted &&
      !item.sessionId &&
      !item.intent &&
      (item.sendState === "held" || Boolean(item.attachmentStorageError));

    const reviewedSessionId =
      needsReviewedBinding &&
      visibleSessionMatches(host, located.scope.sessionKey, located.scope.agentId)
        ? host.currentSessionId?.trim()
        : undefined;

    if (needsReviewedBinding && !reviewedSessionId) {
      return;
    }

    if (!located.durable) {
      const wasVolatile = owner.hasVolatile(host, item.id);
      const admission = {
        ...captureChatOutboxAdmission(host, located.scope.sessionKey, located.scope.agentId),
        scope: located.scope,
      };

      if (owner.admit(host, admission, item) !== "admitted") {
        if (
          wasVolatile &&
          !item.localCommandName &&
          item.sendRunId &&
          (item.sendState === "failed" || item.sendState === "held") &&
          canSendVolatileQueueItem(host, item)
        ) {
          const retry = owner.change(host, id, (entry) =>
            this.resetRetryState(entry, undefined, reviewedSessionId),
          );
          if (!retry) {
            setChatError(host, chatOfflineQueueStorageError());
            return;
          }
          await deliverChatQueueItem(host, retry, {
            routingSessionKey: retry.sessionKey ?? host.sessionKey,
            storageMode: "memory",
            canDispatch,
          });
          return;
        }
        setChatError(host, chatOfflineQueueStorageError());
        return;
      }
    }

    const retry = updateQueuedMessage(host, id, (entry) =>
      this.resetRetryState(entry, reconnectSafeQueuedSendState(host), reviewedSessionId),
    );
    if (!retry) {
      setChatError(host, chatOfflineQueueStorageError());
      return;
    }

    const retried = owner.locate(host, retry.id);
    if (!retried?.durable) {
      setChatError(host, chatOfflineQueueStorageError());
      return;
    }

    const outbox = retried.scope;
    const explicitAdmission = retry.queueMode || retriesFailedDelivery || retriesAttempted;
    const options: QueuedChatSendOptions | undefined = explicitAdmission
      ? {
          routingSessionKey: host.sessionKey,
          canDispatch,
          ...(retriesFailedDelivery ? { allowActiveRunSend: true } : {}),
        }
      : undefined;

    const connectionIsCurrent = captureChatConnectionOwner(host);
    const [{ scheduleStoredChatOutboxDrain }, { chatOutboxDrainDependencies }] = await Promise.all([
      import("../../../pages/chat/chat-outbox-drain.ts"),
      import("../../../pages/chat/chat-send-delivery.runtime.ts"),
    ]);

    if (!connectionIsCurrent() || (canDispatch && !canDispatch())) {
      return;
    }

    const drain = scheduleStoredChatOutboxDrain(
      host,
      outbox,
      chatOutboxDrainDependencies,
      explicitAdmission ? retry.id : undefined,
      options,
    );

    if (host.chatSending && host.chatSendingScopeKey === storedChatOutboxScopeKey(outbox)) {
      void drain;
      return;
    }

    await drain;
    if (!host.chatRunId) {
      void flushChatQueueForEvent(host);
    }
  }

  static async steerMessage(host: ChatHost, id: string): Promise<void> {
    if (chatProviderReviewRow(host)?.providerReview || isInitialChatHistoryUnavailable(host)) {
      return;
    }
    if (readQueuedMessageById(host, id)?.intent) {
      setChatError(host, t("chat.goals.admissionImmutable"));
      return;
    }
    if (isQueuedMessageBeingEdited(host, id)) {
      setChatError(host, QUEUED_MESSAGE_STEER_CONFLICT_ERROR);
      return;
    }
    const item = updateQueuedMessage(host, id, (entry) => ({ ...entry, queueMode: "steer" }));
    if (!item) {
      setChatError(host, chatOfflineQueueStorageError());
      return;
    }
    await this.retryMessage(host, id);
  }
}
