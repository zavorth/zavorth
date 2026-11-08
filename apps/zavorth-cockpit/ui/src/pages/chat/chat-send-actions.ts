import { t as translateI18nToken } from "../../i18n/index.ts";
import { registerChatGoalsEnglish as initializeChatGoalsDictionary } from "../../i18n/locales/en-chat-goals.ts";
import {
  chatQueueMovableSegments as extractMovableSegments,
  compareChatQueueOrder as evaluateQueueItemOrder,
  isMovableChatQueueItem as verifyMovableItemEligibility,
  reorderChatQueueItems as calculateItemPermutations,
} from "../../lib/chat/chat-queue-order.ts";
import type { ChatQueueItem as IQueuedMessageEntity } from "../../lib/chat/chat-types.ts";
import { storedChatOutboxScopeKey as computeOutboxScopeIdentity } from "../../lib/chat/outbox-store-scope.ts";
import { captureChatOutboxAdmission as snapshotAdmissionMetadata } from "../../lib/chat/outbox-store.ts";
import { visibleSessionMatches as evaluateSessionVisibilityMatch } from "../../lib/sessions/navigation.ts";
import { generateUUID as createCryptographicIdentifier } from "../../lib/uuid.ts";
import { captureChatConnectionOwner as bindConnectionGuard } from "./chat-connection-owner.ts";
import {
  isExpiredIncognitoSession as verifyIncognitoExpiry,
  isInitialChatHistoryUnavailable as verifyHistoryAccessRestricted,
  setChatError as dispatchErrorMessageToHost,
} from "./chat-history-state.ts";
import type { QueuedChatSendOptions as IOutboxDispatchOptions } from "./chat-outbox-drain.ts";
import { chatOutboxOwner as resolveOutboxPersistenceManager } from "./chat-outbox-owner.ts";
import { flushChatQueueForEvent as triggerQueueDrainForEvent } from "./chat-outbox-resume.ts";
import { chatProviderReviewRow as locateProviderReviewRow } from "./chat-provider-review.ts";
import { parkedChatQueueRows as queryParkedRows, setChatQueuePaused as toggleQueueSuspension } from "./chat-queue-pause.ts";
import { readQueuedMessageById as lookupQueueItemById, removeQueuedMessage as purgeQueueItem, updateQueuedMessage as modifyQueueItem } from "./chat-queue.ts";
import type { ChatHost as IChatPresentationHost } from "./chat-send-contract.ts";
import { deliverChatQueueItem as dispatchMessageThroughPipeline } from "./chat-send-delivery.ts";
import { canSendVolatileQueueItem as verifyVolatileItemEligibility, reconnectSafeQueuedSendState as calculateSafeRecoveryState } from "./chat-send-eligibility.ts";
import { chatOfflineQueueStorageError as buildStorageUnavailableFault } from "./chat-send-support.ts";
import {
  isQueuedMessageBeingEdited as verifyActiveInlineEdit,
  QUEUED_MESSAGE_RETRY_CONFLICT_ERROR as ERR_RETRY_CONFLICT,
  QUEUED_MESSAGE_REORDER_CONFLICT_ERROR as ERR_REORDER_CONFLICT,
  QUEUED_MESSAGE_STEER_CONFLICT_ERROR as ERR_STEER_CONFLICT,
} from "./queued-message-edit.ts";

export { flushChatQueueForEvent, resumeStoredChatOutboxes } from "./chat-outbox-resume.ts";

initializeChatGoalsDictionary();

export type ChatQueueMoveResult = "moved" | "rejected" | "noop";

/**
 * Domain command orchestrating atomic re-ordering of outbound messages within safe movable segments.
 */
class QueueReorderCommand {
  static execute(
    host: IChatPresentationHost,
    activeId: string,
    targetId: string,
  ): ChatQueueMoveResult {
    const manager = resolveOutboxPersistenceManager(host);
    const location = manager.locate(host, activeId);
    if (!location || !verifyMovableItemEligibility(location.item)) {
      return "noop";
    }

    if (verifyActiveInlineEdit(host, activeId)) {
      dispatchErrorMessageToHost(host, ERR_REORDER_CONFLICT);
      return "rejected";
    }

    const currentScopeSnapshot = manager.snapshot(host, location.scope);
    const targetSegment = extractMovableSegments(currentScopeSnapshot).find((seg) =>
      seg.some((entry) => entry.id === activeId),
    );

    const fromIdx = targetSegment?.findIndex((e) => e.id === activeId) ?? -1;
    const toIdx = targetSegment?.findIndex((e) => e.id === targetId) ?? -1;

    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx || !targetSegment) {
      return "noop";
    }

    const lowerBound = Math.min(fromIdx, toIdx);
    const upperBound = Math.max(fromIdx, toIdx);
    const traversedConflict = targetSegment
      .slice(lowerBound, upperBound + 1)
      .some((item) => verifyActiveInlineEdit(host, item.id));

    if (traversedConflict) {
      dispatchErrorMessageToHost(host, ERR_REORDER_CONFLICT);
      return "rejected";
    }

    const validatedSegment = extractMovableSegments(
      targetSegment,
      (entry) => !verifyActiveInlineEdit(host, entry.id),
    ).find((seg) => seg.some((e) => e.id === activeId));

    const finalTargetIdx = validatedSegment?.findIndex((e) => e.id === targetId) ?? -1;
    const computedMoves = calculateItemPermutations(validatedSegment ?? [], activeId, finalTargetIdx);

    if (computedMoves.length === 0) {
      return "noop";
    }

    const moveMap = new Map(computedMoves.map((m) => [m.id, m]));
    const segIds = new Set(validatedSegment!.map((e) => e.id));

    const candidatePermutation = currentScopeSnapshot
      .map((item) => moveMap.get(item.id) ?? item)
      .toSorted(evaluateQueueItemOrder);

    const isIllegalBoundaryCrossing = candidatePermutation.some(
      (item, idx) => !segIds.has(item.id) && currentScopeSnapshot[idx]?.id !== item.id,
    );

    if (isIllegalBoundaryCrossing) {
      return "noop";
    }

    const updateStatus = manager.update(
      host,
      computedMoves.map((m) => ({
        id: m.id,
        update: (record: IQueuedMessageEntity) => ({ ...record, orderKey: m.orderKey }),
      })),
    );

    if (updateStatus === null) {
      dispatchErrorMessageToHost(host, buildStorageUnavailableFault());
      return "rejected";
    }

    for (const field of ["lastError", "chatError"] as const) {
      if (host[field] === ERR_REORDER_CONFLICT) {
        host[field] = null;
      }
    }

    return "moved";
  }
}

/**
 * Domain command orchestrating the re-submission and recovery dispatch of stalled queue items.
 */
class QueueRetryCommand {
  private static hasUndergoneTransport(record: IQueuedMessageEntity): boolean {
    const hasRun = Boolean(record.sendRunId);
    const isCmd = Boolean(record.localCommandName);
    const attempts = (record.sendAttempts ?? 0) > 0;
    const started = record.sendRequestStartedAtMs !== undefined;
    return hasRun && !isCmd && (attempts || started);
  }

  private static resetPayloadTelemetry(
    item: IQueuedMessageEntity,
    nextState: IQueuedMessageEntity["sendState"],
    targetSession?: string,
  ): IQueuedMessageEntity {
    const needsNewAdmission =
      !targetSession &&
      item.sendState === "failed" &&
      !item.attachmentStorageError &&
      item.queueMode !== "steer" &&
      !item.intent;

    const hadPriorTransport = !needsNewAdmission && this.hasUndergoneTransport(item);

    return {
      ...item,
      sendAttempts: hadPriorTransport ? item.sendAttempts : 0,
      sendError: item.sendState === "failed" ? item.sendError : undefined,
      sendRequestStartedAtMs: hadPriorTransport ? item.sendRequestStartedAtMs : undefined,
      sendRunId: needsNewAdmission ? createCryptographicIdentifier() : item.sendRunId,
      sessionId: needsNewAdmission ? undefined : (item.sessionId ?? targetSession),
      sendState: nextState,
    };
  }

  static async execute(
    host: IChatPresentationHost,
    itemId: string,
    predicate?: () => boolean,
  ): Promise<void> {
    if (
      locateProviderReviewRow(host)?.providerReview ||
      verifyHistoryAccessRestricted(host) ||
      (predicate && !predicate())
    ) {
      return;
    }

    const targetItem = host.chatQueue.find((e) => e.id === itemId);
    if (verifyIncognitoExpiry(host, targetItem?.sessionKey ?? host.sessionKey)) {
      return;
    }

    const isRetryOfFailed = targetItem?.sendState === "failed" && !targetItem.localCommandName;
    const hasPriorTransport = targetItem !== undefined && this.hasUndergoneTransport(targetItem);

    if (verifyActiveInlineEdit(host, itemId)) {
      dispatchErrorMessageToHost(host, ERR_RETRY_CONFLICT);
      return;
    }

    const inFlightStates = new Set(["executing-command", "submitting", "sending", "waiting-model"]);
    if (!targetItem || targetItem.pendingRunId || inFlightStates.has(targetItem.sendState ?? "")) {
      return;
    }

    const manager = resolveOutboxPersistenceManager(host);
    const location = manager.locate(host, targetItem.id);
    if (!location) {
      return;
    }

    const needsBinding =
      hasPriorTransport &&
      !targetItem.sessionId &&
      !targetItem.intent &&
      (targetItem.sendState === "held" || Boolean(targetItem.attachmentStorageError));

    const verifiedSessionId =
      needsBinding && evaluateSessionVisibilityMatch(host, location.scope.sessionKey, location.scope.agentId)
        ? host.currentSessionId?.trim()
        : undefined;

    if (needsBinding && !verifiedSessionId) {
      return;
    }

    if (!location.durable) {
      const wasVolatile = manager.hasVolatile(host, targetItem.id);
      const admissionDescriptor = {
        ...snapshotAdmissionMetadata(host, location.scope.sessionKey, location.scope.agentId),
        scope: location.scope,
      };

      if (manager.admit(host, admissionDescriptor, targetItem) !== "admitted") {
        if (
          wasVolatile &&
          !targetItem.localCommandName &&
          targetItem.sendRunId &&
          (targetItem.sendState === "failed" || targetItem.sendState === "held") &&
          verifyVolatileItemEligibility(host, targetItem)
        ) {
          const directRetryItem = manager.change(host, itemId, (rec) =>
            this.resetPayloadTelemetry(rec, undefined, verifiedSessionId),
          );
          if (!directRetryItem) {
            dispatchErrorMessageToHost(host, buildStorageUnavailableFault());
            return;
          }
          await dispatchMessageThroughPipeline(host, directRetryItem, {
            routingSessionKey: directRetryItem.sessionKey ?? host.sessionKey,
            storageMode: "memory",
            canDispatch: predicate,
          });
          return;
        }
        dispatchErrorMessageToHost(host, buildStorageUnavailableFault());
        return;
      }
    }

    const updatedItem = modifyQueueItem(host, itemId, (rec) =>
      this.resetPayloadTelemetry(rec, calculateSafeRecoveryState(host), verifiedSessionId),
    );
    if (!updatedItem) {
      dispatchErrorMessageToHost(host, buildStorageUnavailableFault());
      return;
    }

    const finalizedLocation = manager.locate(host, updatedItem.id);
    if (!finalizedLocation?.durable) {
      dispatchErrorMessageToHost(host, buildStorageUnavailableFault());
      return;
    }

    const targetScope = finalizedLocation.scope;
    const isExplicitMode = Boolean(updatedItem.queueMode || isRetryOfFailed || hasPriorTransport);
    const drainOptions: IOutboxDispatchOptions | undefined = isExplicitMode
      ? {
          routingSessionKey: host.sessionKey,
          canDispatch: predicate,
          ...(isRetryOfFailed ? { allowActiveRunSend: true } : {}),
        }
      : undefined;

    const connectionGuard = bindConnectionGuard(host);
    const [{ scheduleStoredChatOutboxDrain }, { chatOutboxDrainDependencies }] = await Promise.all([
      import("./chat-outbox-drain.ts"),
      import("./chat-send-delivery.runtime.ts"),
    ]);

    if (!connectionGuard() || (predicate && !predicate())) {
      return;
    }

    const scheduledDrain = scheduleStoredChatOutboxDrain(
      host,
      targetScope,
      chatOutboxDrainDependencies,
      isExplicitMode ? updatedItem.id : undefined,
      drainOptions,
    );

    if (host.chatSending && host.chatSendingScopeKey === computeOutboxScopeIdentity(targetScope)) {
      void scheduledDrain;
      return;
    }

    await scheduledDrain;
    if (!host.chatRunId) {
      void triggerQueueDrainForEvent(host);
    }
  }
}

export function resumeChatQueue(host: IChatPresentationHost): void {
  toggleQueueSuspension(host, false);
  void triggerQueueDrainForEvent(host);
}

export function clearChatQueue(host: IChatPresentationHost): void {
  const parked = queryParkedRows(host);
  for (const item of host.chatQueue) {
    if (
      parked?.has(item.id) &&
      !verifyActiveInlineEdit(host, item.id) &&
      purgeQueueItem(host, item.id, { discard: true }) === "rejected"
    ) {
      dispatchErrorMessageToHost(host, buildStorageUnavailableFault());
    }
  }
}

export function moveQueuedChatMessage(host: IChatPresentationHost, id: string, targetId: string): ChatQueueMoveResult {
  return QueueReorderCommand.execute(host, id, targetId);
}

export async function retryQueuedChatMessage(
  host: IChatPresentationHost,
  id: string,
  canDispatch?: () => boolean,
): Promise<void> {
  return QueueRetryCommand.execute(host, id, canDispatch);
}

export async function steerQueuedChatMessage(host: IChatPresentationHost, id: string): Promise<void> {
  if (locateProviderReviewRow(host)?.providerReview || verifyHistoryAccessRestricted(host)) {
    return;
  }
  if (lookupQueueItemById(host, id)?.intent) {
    dispatchErrorMessageToHost(host, translateI18nToken("chat.goals.admissionImmutable"));
    return;
  }
  if (verifyActiveInlineEdit(host, id)) {
    dispatchErrorMessageToHost(host, ERR_STEER_CONFLICT);
    return;
  }
  const modified = modifyQueueItem(host, id, (entry) => ({ ...entry, queueMode: "steer" }));
  if (!modified) {
    dispatchErrorMessageToHost(host, buildStorageUnavailableFault());
    return;
  }
  await retryQueuedChatMessage(host, id);
}
