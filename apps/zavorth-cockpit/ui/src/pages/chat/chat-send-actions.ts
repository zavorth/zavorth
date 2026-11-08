import { t } from "../../i18n/index.ts";
import { registerChatGoalsEnglish } from "../../i18n/locales/en-chat-goals.ts";
import {
  chatQueueMovableSegments,
  compareChatQueueOrder,
  isMovableChatQueueItem,
  reorderChatQueueItems,
} from "../../lib/chat/chat-queue-order.ts";
import type { ChatQueueItem } from "../../lib/chat/chat-types.ts";
import { storedChatOutboxScopeKey } from "../../lib/chat/outbox-store-scope.ts";
import { captureChatOutboxAdmission } from "../../lib/chat/outbox-store.ts";
import { visibleSessionMatches } from "../../lib/sessions/navigation.ts";
import { generateUUID } from "../../lib/uuid.ts";
import { captureChatConnectionOwner } from "./chat-connection-owner.ts";
import {
  isExpiredIncognitoSession,
  isInitialChatHistoryUnavailable,
  setChatError,
} from "./chat-history-state.ts";
import type { QueuedChatSendOptions } from "./chat-outbox-drain.ts";
import { chatOutboxOwner } from "./chat-outbox-owner.ts";
import { flushChatQueueForEvent } from "./chat-outbox-resume.ts";
import { chatProviderReviewRow } from "./chat-provider-review.ts";
import { parkedChatQueueRows, setChatQueuePaused } from "./chat-queue-pause.ts";
import { readQueuedMessageById, removeQueuedMessage, updateQueuedMessage } from "./chat-queue.ts";
import type { ChatHost } from "./chat-send-contract.ts";
import { deliverChatQueueItem } from "./chat-send-delivery.ts";
import { canSendVolatileQueueItem, reconnectSafeQueuedSendState } from "./chat-send-eligibility.ts";
import { chatOfflineQueueStorageError } from "./chat-send-support.ts";
import {
  isQueuedMessageBeingEdited,
  QUEUED_MESSAGE_RETRY_CONFLICT_ERROR,
  QUEUED_MESSAGE_REORDER_CONFLICT_ERROR,
  QUEUED_MESSAGE_STEER_CONFLICT_ERROR,
} from "./queued-message-edit.ts";

export { flushChatQueueForEvent, resumeStoredChatOutboxes } from "./chat-outbox-resume.ts";

registerChatGoalsEnglish();

export type ChatQueueMoveResult = "moved" | "rejected" | "noop";

/**
 * SovereignChatQueueActionCoordinator orchestrates mutation, reordering, retry lifecycles,
 * and steering operations on queued outbound messages in the Zavorth Cockpit.
 */
export class SovereignChatQueueActionCoordinator {
  static hasActiveDeliveryAttempt(queueEntry: ChatQueueItem): boolean {
    const hasRunId = Boolean(queueEntry.sendRunId);
    const isCommand = Boolean(queueEntry.localCommandName);
    const hasAttempts = (queueEntry.sendAttempts ?? 0) > 0;
    const hasTimestamp = queueEntry.sendRequestStartedAtMs !== undefined;

    return hasRunId && !isCommand && (hasAttempts || hasTimestamp);
  }

  static calibrateRetryPayload(
    originalItem: ChatQueueItem,
    targetSendState: ChatQueueItem["sendState"],
    targetSessionId?: string,
  ): ChatQueueItem {
    const requiresFullAdmissionRenew =
      !targetSessionId &&
      originalItem.sendState === "failed" &&
      !originalItem.attachmentStorageError &&
      originalItem.queueMode !== "steer" &&
      !originalItem.intent;

    const hadPriorTransportAttempt = !requiresFullAdmissionRenew && this.hasActiveDeliveryAttempt(originalItem);

    return {
      ...originalItem,
      sendAttempts: hadPriorTransportAttempt ? originalItem.sendAttempts : 0,
      sendError: originalItem.sendState === "failed" ? originalItem.sendError : undefined,
      sendRequestStartedAtMs: hadPriorTransportAttempt ? originalItem.sendRequestStartedAtMs : undefined,
      sendRunId: requiresFullAdmissionRenew ? generateUUID() : originalItem.sendRunId,
      sessionId: requiresFullAdmissionRenew ? undefined : (originalItem.sessionId ?? targetSessionId),
      sendState: targetSendState,
    };
  }

  static unpauseOutbox(hostContext: ChatHost): void {
    setChatQueuePaused(hostContext, false);
    void flushChatQueueForEvent(hostContext);
  }

  static purgeParkedItems(hostContext: ChatHost): void {
    const parkedRegistry = parkedChatQueueRows(hostContext);
    for (const queueRecord of hostContext.chatQueue) {
      const isParked = parkedRegistry?.has(queueRecord.id);
      const isEditing = isQueuedMessageBeingEdited(hostContext, queueRecord.id);

      if (isParked && !isEditing) {
        const removalStatus = removeQueuedMessage(hostContext, queueRecord.id, { discard: true });
        if (removalStatus === "rejected") {
          setChatError(hostContext, chatOfflineQueueStorageError());
        }
      }
    }
  }

  static reorderQueueEntry(
    hostContext: ChatHost,
    sourceItemId: string,
    targetItemId: string,
  ): ChatQueueMoveResult {
    const storageManager = chatOutboxOwner(hostContext);
    const location = storageManager.locate(hostContext, sourceItemId);
    if (!location || !isMovableChatQueueItem(location.item)) {
      return "noop";
    }

    if (isQueuedMessageBeingEdited(hostContext, sourceItemId)) {
      setChatError(hostContext, QUEUED_MESSAGE_REORDER_CONFLICT_ERROR);
      return "rejected";
    }

    const currentScope = storageManager.snapshot(hostContext, location.scope);
    const candidateSegment = chatQueueMovableSegments(currentScope).find((segmentRows) =>
      segmentRows.some((r) => r.id === sourceItemId),
    );

    const sourcePos = candidateSegment?.findIndex((r) => r.id === sourceItemId) ?? -1;
    const destPos = candidateSegment?.findIndex((r) => r.id === targetItemId) ?? -1;

    if (sourcePos < 0 || destPos < 0 || sourcePos === destPos || !candidateSegment) {
      return "noop";
    }

    const startBound = Math.min(sourcePos, destPos);
    const endBound = Math.max(sourcePos, destPos);
    const traversedActivePeerEdit = candidateSegment
      .slice(startBound, endBound + 1)
      .some((r) => isQueuedMessageBeingEdited(hostContext, r.id));

    if (traversedActivePeerEdit) {
      setChatError(hostContext, QUEUED_MESSAGE_REORDER_CONFLICT_ERROR);
      return "rejected";
    }

    const sanitizedSegment = chatQueueMovableSegments(
      candidateSegment,
      (r) => !isQueuedMessageBeingEdited(hostContext, r.id),
    ).find((seg) => seg.some((r) => r.id === sourceItemId));

    const finalTargetIndex = sanitizedSegment?.findIndex((r) => r.id === targetItemId) ?? -1;
    const computedMoves = reorderChatQueueItems(sanitizedSegment ?? [], sourceItemId, finalTargetIndex);

    if (computedMoves.length === 0) {
      return "noop";
    }

    const moveLookup = new Map(computedMoves.map((m) => [m.id, m]));
    const segmentIdentifierSet = new Set(sanitizedSegment!.map((r) => r.id));

    const candidatePermutation = currentScope
      .map((entry) => moveLookup.get(entry.id) ?? entry)
      .toSorted(compareChatQueueOrder);

    const invalidPositionExpansion = candidatePermutation.some(
      (entry, idx) => !segmentIdentifierSet.has(entry.id) && currentScope[idx]?.id !== entry.id,
    );

    if (invalidPositionExpansion) {
      return "noop";
    }

    const applyResult = storageManager.update(
      hostContext,
      computedMoves.map((m) => ({
        id: m.id,
        update: (item: ChatQueueItem) => ({ ...item, orderKey: m.orderKey }),
      })),
    );

    if (applyResult === null) {
      setChatError(hostContext, chatOfflineQueueStorageError());
      return "rejected";
    }

    for (const errorField of ["lastError", "chatError"] as const) {
      if (hostContext[errorField] === QUEUED_MESSAGE_REORDER_CONFLICT_ERROR) {
        hostContext[errorField] = null;
      }
    }

    return "moved";
  }

  static async applySteeringDirective(hostContext: ChatHost, itemId: string): Promise<void> {
    if (chatProviderReviewRow(hostContext)?.providerReview || isInitialChatHistoryUnavailable(hostContext)) {
      return;
    }

    if (readQueuedMessageById(hostContext, itemId)?.intent) {
      setChatError(hostContext, t("chat.goals.admissionImmutable"));
      return;
    }

    if (isQueuedMessageBeingEdited(hostContext, itemId)) {
      setChatError(hostContext, QUEUED_MESSAGE_STEER_CONFLICT_ERROR);
      return;
    }

    const modified = updateQueuedMessage(hostContext, itemId, (item) => ({ ...item, queueMode: "steer" }));
    if (!modified) {
      setChatError(hostContext, chatOfflineQueueStorageError());
      return;
    }

    await this.dispatchRetry(hostContext, itemId);
  }

  static async dispatchRetry(
    hostContext: ChatHost,
    itemId: string,
    canDispatchPredicate?: () => boolean,
  ): Promise<void> {
    if (
      chatProviderReviewRow(hostContext)?.providerReview ||
      isInitialChatHistoryUnavailable(hostContext) ||
      (canDispatchPredicate && !canDispatchPredicate())
    ) {
      return;
    }

    const targetQueueRecord = hostContext.chatQueue.find((entry) => entry.id === itemId);
    if (isExpiredIncognitoSession(hostContext, targetQueueRecord?.sessionKey ?? hostContext.sessionKey)) {
      return;
    }

    const isDeliveryRetry = targetQueueRecord?.sendState === "failed" && !targetQueueRecord.localCommandName;
    const hasPriorTransport = targetQueueRecord !== undefined && this.hasActiveDeliveryAttempt(targetQueueRecord);

    if (isQueuedMessageBeingEdited(hostContext, itemId)) {
      setChatError(hostContext, QUEUED_MESSAGE_RETRY_CONFLICT_ERROR);
      return;
    }

    const activeExecutingStates = new Set([
      "executing-command",
      "submitting",
      "sending",
      "waiting-model",
    ]);

    if (!targetQueueRecord || targetQueueRecord.pendingRunId || activeExecutingStates.has(targetQueueRecord.sendState ?? "")) {
      return;
    }

    const storageManager = chatOutboxOwner(hostContext);
    const locatedItem = storageManager.locate(hostContext, targetQueueRecord.id);
    if (!locatedItem) {
      return;
    }

    const requiresReviewedBinding =
      hasPriorTransport &&
      !targetQueueRecord.sessionId &&
      !targetQueueRecord.intent &&
      (targetQueueRecord.sendState === "held" || Boolean(targetQueueRecord.attachmentStorageError));

    const reviewedSessionId =
      requiresReviewedBinding &&
      visibleSessionMatches(hostContext, locatedItem.scope.sessionKey, locatedItem.scope.agentId)
        ? hostContext.currentSessionId?.trim()
        : undefined;

    if (requiresReviewedBinding && !reviewedSessionId) {
      return;
    }

    if (!locatedItem.durable) {
      const wasVolatile = storageManager.hasVolatile(hostContext, targetQueueRecord.id);
      const admissionSpec = {
        ...captureChatOutboxAdmission(hostContext, locatedItem.scope.sessionKey, locatedItem.scope.agentId),
        scope: locatedItem.scope,
      };

      if (storageManager.admit(hostContext, admissionSpec, targetQueueRecord) !== "admitted") {
        if (
          wasVolatile &&
          !targetQueueRecord.localCommandName &&
          targetQueueRecord.sendRunId &&
          (targetQueueRecord.sendState === "failed" || targetQueueRecord.sendState === "held") &&
          canSendVolatileQueueItem(hostContext, targetQueueRecord)
        ) {
          const directRetry = storageManager.change(hostContext, itemId, (entry) =>
            this.calibrateRetryPayload(entry, undefined, reviewedSessionId),
          );

          if (!directRetry) {
            setChatError(hostContext, chatOfflineQueueStorageError());
            return;
          }

          await deliverChatQueueItem(hostContext, directRetry, {
            routingSessionKey: directRetry.sessionKey ?? hostContext.sessionKey,
            storageMode: "memory",
            canDispatch: canDispatchPredicate,
          });
          return;
        }

        setChatError(hostContext, chatOfflineQueueStorageError());
        return;
      }
    }

    const updatedRetryItem = updateQueuedMessage(hostContext, itemId, (entry) =>
      this.calibrateRetryPayload(entry, reconnectSafeQueuedSendState(hostContext), reviewedSessionId),
    );

    if (!updatedRetryItem) {
      setChatError(hostContext, chatOfflineQueueStorageError());
      return;
    }

    const finalizedLocation = storageManager.locate(hostContext, updatedRetryItem.id);
    if (!finalizedLocation?.durable) {
      setChatError(hostContext, chatOfflineQueueStorageError());
      return;
    }

    const targetOutboxScope = finalizedLocation.scope;
    const isExplicitAdmission = Boolean(
      updatedRetryItem.queueMode || isDeliveryRetry || hasPriorTransport,
    );

    const drainOptions: QueuedChatSendOptions | undefined = isExplicitAdmission
      ? {
          routingSessionKey: hostContext.sessionKey,
          canDispatch: canDispatchPredicate,
          ...(isDeliveryRetry ? { allowActiveRunSend: true } : {}),
        }
      : undefined;

    const isCurrentConnectionActive = captureChatConnectionOwner(hostContext);
    const [{ scheduleStoredChatOutboxDrain }, { chatOutboxDrainDependencies }] = await Promise.all([
      import("./chat-outbox-drain.ts"),
      import("./chat-send-delivery.runtime.ts"),
    ]);

    if (!isCurrentConnectionActive() || (canDispatchPredicate && !canDispatchPredicate())) {
      return;
    }

    const drainTask = scheduleStoredChatOutboxDrain(
      hostContext,
      targetOutboxScope,
      chatOutboxDrainDependencies,
      isExplicitAdmission ? updatedRetryItem.id : undefined,
      drainOptions,
    );

    if (
      hostContext.chatSending &&
      hostContext.chatSendingScopeKey === storedChatOutboxScopeKey(targetOutboxScope)
    ) {
      void drainTask;
      return;
    }

    await drainTask;
    if (!hostContext.chatRunId) {
      void flushChatQueueForEvent(hostContext);
    }
  }
}

export const resumeChatQueue = SovereignChatQueueActionCoordinator.unpauseOutbox;
export const clearChatQueue = SovereignChatQueueActionCoordinator.purgeParkedItems;
export const moveQueuedChatMessage = SovereignChatQueueActionCoordinator.reorderQueueEntry;
export const retryQueuedChatMessage = SovereignChatQueueActionCoordinator.dispatchRetry;
export const steerQueuedChatMessage = SovereignChatQueueActionCoordinator.applySteeringDirective;
