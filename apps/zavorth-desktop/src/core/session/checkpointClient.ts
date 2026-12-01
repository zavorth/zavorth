import { atom } from 'nanostores';
import type { SessionRewindResult } from '@zavorth/gateway-client-core';
import type { IWorkspaceGatewayPort } from '../gateway/IWorkspaceGatewayPort.js';
import type { SessionSliceState } from './sessionSliceStore.js';
import type { WorkspaceMessage } from './types.js';

export interface RewindableMessage extends WorkspaceMessage {
  readonly rowId?: number;
  readonly hidden?: boolean;
  readonly pending?: boolean;
  readonly error?: string;
  readonly branchGroupId?: string;
  readonly interim?: boolean;
  readonly completedAt?: number;
}

export interface SessionCheckpoint {
  readonly id: string;
  readonly sessionId: string;
  readonly turnIndex: number;
  readonly turnId: string;
  readonly createdAt: number;
  readonly summary?: string;
  readonly messageIds: readonly string[];
  readonly filesModified?: readonly string[];
}

export interface RollbackResult {
  readonly restoredCheckpoint: SessionCheckpoint;
  readonly removedTurnCount: number;
  readonly survivingMessageIds: readonly string[];
}

export interface TurnSnapshotAggregate {
  readonly sessionId: string;
  readonly checkpoints: readonly SessionCheckpoint[];
  readonly activeTurnIndex: number;
  readonly latestTurnId: string;
}

export class CheckpointNotFoundError extends Error {
  constructor(checkpointId: string) {
    super(`Checkpoint "${checkpointId}" was not found in the session ledger.`);
    this.name = 'CheckpointNotFoundError';
  }
}

export class InvalidCheckpointIndexError extends Error {
  constructor(index: number) {
    super(`Checkpoint turn index ${index} is invalid or out of bounds.`);
    this.name = 'InvalidCheckpointIndexError';
  }
}

export const $checkpointsBySession = atom<Readonly<Record<string, readonly SessionCheckpoint[]>>>({});

/** Manages per-session turn checkpoints and deterministic rollback math. */
export class CheckpointLedger {
  private readonly checkpointsBySession = new Map<string, SessionCheckpoint[]>();

  registerCheckpoint(checkpoint: SessionCheckpoint): void {
    const list = this.checkpointsBySession.get(checkpoint.sessionId) ?? [];
    const updated = [...list.filter((item) => item.id !== checkpoint.id), checkpoint].sort(
      (a, b) => a.turnIndex - b.turnIndex,
    );
    this.checkpointsBySession.set(checkpoint.sessionId, updated);
    this.publishSession(checkpoint.sessionId, updated);
  }

  listCheckpoints(sessionId: string): readonly SessionCheckpoint[] {
    const list = this.checkpointsBySession.get(sessionId) ?? [];
    return [...list].sort((a, b) => b.turnIndex - a.turnIndex);
  }

  getCheckpointById(sessionId: string, checkpointId: string): SessionCheckpoint | undefined {
    const list = this.checkpointsBySession.get(sessionId) ?? [];
    return list.find((cp) => cp.id === checkpointId);
  }

  calculateRollback(sessionId: string, targetCheckpointId: string): RollbackResult {
    const list = this.checkpointsBySession.get(sessionId) ?? [];
    const target = list.find((cp) => cp.id === targetCheckpointId);
    if (!target) {
      throw new CheckpointNotFoundError(targetCheckpointId);
    }
    if (target.turnIndex < 0) {
      throw new InvalidCheckpointIndexError(target.turnIndex);
    }

    const surviving = list.filter((cp) => cp.turnIndex <= target.turnIndex);
    const removedCount = list.length - surviving.length;
    this.checkpointsBySession.set(sessionId, surviving);
    this.publishSession(sessionId, surviving);

    return {
      restoredCheckpoint: target,
      removedTurnCount: removedCount,
      survivingMessageIds: target.messageIds,
    };
  }

  rollbackToTurnIndex(sessionId: string, targetTurnIndex: number): RollbackResult {
    if (targetTurnIndex < 0) {
      throw new InvalidCheckpointIndexError(targetTurnIndex);
    }
    const list = this.checkpointsBySession.get(sessionId) ?? [];
    const candidates = list
      .filter((cp) => cp.turnIndex <= targetTurnIndex)
      .sort((a, b) => b.turnIndex - a.turnIndex);

    const target = candidates[0];
    if (!target) {
      throw new InvalidCheckpointIndexError(targetTurnIndex);
    }
    return this.calculateRollback(sessionId, target.id);
  }

  getSnapshotAggregate(sessionId: string): TurnSnapshotAggregate {
    const list = this.checkpointsBySession.get(sessionId) ?? [];
    const latest = list[list.length - 1];
    return {
      sessionId,
      checkpoints: list,
      activeTurnIndex: latest ? latest.turnIndex : 0,
      latestTurnId: latest ? latest.turnId : '',
    };
  }

  clearSession(sessionId: string): void {
    this.checkpointsBySession.delete(sessionId);
    const current = $checkpointsBySession.get();
    if (sessionId in current) {
      const { [sessionId]: _removed, ...rest } = current;
      $checkpointsBySession.set(rest);
    }
  }

  clearAll(): void {
    this.checkpointsBySession.clear();
    $checkpointsBySession.set({});
  }

  private publishSession(sessionId: string, list: readonly SessionCheckpoint[]): void {
    $checkpointsBySession.set({
      ...$checkpointsBySession.get(),
      [sessionId]: list,
    });
  }
}

export const sessionCheckpointLedger = new CheckpointLedger();

export type SurvivorRowIds = readonly (null | number)[] | Map<number, null | number>;

export interface ReloadPlan {
  readonly branchGroupId: string;
  readonly sourceText: string;
  readonly text: string;
  readonly truncateOrdinal: number | undefined;
  readonly truncateMessageId?: string;
  readonly truncateRowId?: number;
  readonly userIndex: number;
}

export interface RestoreTarget {
  readonly text?: string;
  readonly userOrdinal?: null | number;
}

export interface RestorePlan {
  readonly sourceIndex: number;
  readonly sourceText: string;
  readonly text: string;
  readonly truncateOrdinal: number | undefined;
  readonly truncateMessageId?: string;
  readonly truncateRowId?: number;
}

export interface EditPlan {
  readonly editedMessage: RewindableMessage;
  readonly isFailedTurn: boolean;
  readonly sourceIndex: number;
  readonly sourceText: string;
  readonly text: string;
  readonly truncateOrdinal: number | undefined;
  readonly truncateMessageId?: string;
  readonly truncateRowId?: number;
}

function isFailedUserTurn(messages: readonly RewindableMessage[], userIndex: number): boolean {
  const userMessage = messages[userIndex];
  if (!userMessage || userMessage.role !== 'user') return false;
  if (typeof userMessage.error === 'string' && userMessage.error.length > 0) return true;
  const nextMessage = messages[userIndex + 1];
  return Boolean(
    nextMessage &&
      nextMessage.role === 'assistant' &&
      typeof nextMessage.error === 'string' &&
      nextMessage.error.length > 0 &&
      userMessage.rowId === undefined,
  );
}

function visibleUserMessageIndices(messages: readonly RewindableMessage[]): number[] {
  const indices: number[] = [];
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (!msg || msg.role !== 'user' || msg.hidden) continue;
    if (isFailedUserTurn(messages, i)) continue;
    indices.push(i);
  }
  return indices;
}

function visibleUserOrdinal(messages: readonly RewindableMessage[], userIndex: number): number | undefined {
  const pos = visibleUserMessageIndices(messages).indexOf(userIndex);
  return pos >= 0 ? pos : undefined;
}

function visibleUserIndexAtOrdinal(messages: readonly RewindableMessage[], ordinal: number): number {
  const indices = visibleUserMessageIndices(messages);
  return indices[ordinal] ?? -1;
}

/** True when a message id was synthesized by the renderer rather than assigned by the gateway. */
export function isSyntheticRendererId(messageId: string | undefined): boolean {
  if (typeof messageId !== 'string') return false;
  return (
    messageId.startsWith('user-') ||
    messageId.startsWith('assistant-') ||
    messageId.startsWith('msg-') ||
    messageId.includes('-synthetic-') ||
    /^\d+-\d+-(user|assistant|tools)\b/.test(messageId)
  );
}

/** Builds gateway truncation parameters, refusing to emit ordinal cuts without explicit intent. */
export function buildTruncateSubmitParams(input: {
  readonly truncateOrdinal?: number;
  readonly truncateMessageId?: string;
  readonly truncateRowId?: number;
}): Record<string, unknown> {
  const hasOrdinal =
    typeof input.truncateOrdinal === 'number' &&
    Number.isInteger(input.truncateOrdinal) &&
    input.truncateOrdinal >= 0;
  const hasRowId =
    typeof input.truncateRowId === 'number' && Number.isInteger(input.truncateRowId);
  const hasMessageId =
    typeof input.truncateMessageId === 'string' &&
    input.truncateMessageId.length > 0 &&
    !isSyntheticRendererId(input.truncateMessageId);

  if (!hasOrdinal && !hasMessageId && !hasRowId) {
    return {};
  }

  return {
    confirm_truncate: true,
    ...(hasOrdinal ? { truncate_before_user_ordinal: input.truncateOrdinal } : {}),
    ...(hasMessageId ? { truncate_before_message_id: input.truncateMessageId } : {}),
    ...(hasRowId ? { truncate_before_row_id: input.truncateRowId } : {}),
    ...(input.truncateOrdinal === 0 ? { confirm_empty_truncate: true } : {}),
  };
}

/** Extracts post-rewrite durable row id mappings from a gateway prompt submit response. */
export function extractSurvivorRowIds(
  result: { readonly survivor_user_row_ids?: unknown; readonly survivor_row_id_map?: unknown } | undefined,
): SurvivorRowIds | undefined {
  const rawMap = result?.survivor_row_id_map;
  if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
    const parsed = new Map<number, null | number>();
    for (const [oldId, newId] of Object.entries(rawMap)) {
      const previous = Number(oldId);
      if (!Number.isInteger(previous)) continue;
      if (newId === null) parsed.set(previous, null);
      else if (typeof newId === 'number' && Number.isInteger(newId)) parsed.set(previous, newId);
    }
    return parsed;
  }

  const raw = result?.survivor_user_row_ids;
  if (!Array.isArray(raw)) return undefined;
  return raw.map((entry) => (typeof entry === 'number' && Number.isInteger(entry) ? entry : null));
}

/** Rebinds surviving messages to their post-rewind durable row ids, clearing stale ids. */
export function rebindSurvivorRowIds<T extends RewindableMessage>(
  messages: readonly T[],
  survivorRowIds: SurvivorRowIds,
): T[] {
  if (survivorRowIds instanceof Map) {
    return messages.map((message) => {
      if (message.rowId === undefined || !survivorRowIds.has(message.rowId)) {
        return message;
      }
      const next = survivorRowIds.get(message.rowId);
      if (next === null || next === undefined) {
        return { ...message, rowId: undefined };
      }
      return message.rowId === next ? message : { ...message, rowId: next };
    });
  }

  const indices = new Set(visibleUserMessageIndices(messages));
  let ordinal = 0;
  return messages.map((message, index) => {
    if (!indices.has(index)) return message;
    const next = ordinal < survivorRowIds.length ? survivorRowIds[ordinal] : null;
    ordinal += 1;
    if (typeof next === 'number') {
      return message.rowId === next ? message : { ...message, rowId: next };
    }
    return message.rowId === undefined ? message : { ...message, rowId: undefined };
  });
}

/** Plans a turn reload (regenerate) from a message id or the latest user turn. */
export function planReloadTurn(
  messages: readonly RewindableMessage[],
  parentId: null | string,
): ReloadPlan | null {
  const parentIndex = parentId ? messages.findIndex((m) => m.id === parentId) : messages.length - 1;
  if (parentIndex < 0) return null;

  let userIndex = -1;
  for (let i = parentIndex; i >= 0; i--) {
    if (messages[i]?.role === 'user') {
      userIndex = i;
      break;
    }
  }
  if (userIndex < 0) return null;

  const userMessage = messages[userIndex];
  const text = userMessage?.content.trim() ?? '';
  if (!userMessage || !text) return null;

  const targetAssistant =
    parentId && messages[parentIndex]?.role === 'assistant'
      ? messages[parentIndex]
      : messages.slice(userIndex + 1).find((m) => m.role === 'assistant');

  const isFailed = isFailedUserTurn(messages, userIndex);
  return {
    branchGroupId: targetAssistant?.branchGroupId ?? `branch-${userMessage.id}`,
    sourceText: text,
    text,
    truncateOrdinal: isFailed ? undefined : visibleUserOrdinal(messages, userIndex),
    truncateMessageId: isFailed ? undefined : userMessage.id,
    truncateRowId: isFailed ? undefined : userMessage.rowId,
    userIndex,
  };
}

/** Plans a checkpoint restore back to an earlier user turn; throws if target cannot be resolved. */
export function planRestoreTurn(
  messages: readonly RewindableMessage[],
  messageId: string,
  target?: RestoreTarget,
): RestorePlan {
  const idIndex = messages.findIndex((m) => m.id === messageId && m.role === 'user');
  const fallbackIndex =
    target?.userOrdinal === null || target?.userOrdinal === undefined
      ? -1
      : visibleUserIndexAtOrdinal(messages, target.userOrdinal);

  const sourceIndex = idIndex >= 0 ? idIndex : fallbackIndex;
  const source = messages[sourceIndex];
  if (!source || source.role !== 'user') {
    throw new Error('Could not find the message to restore.');
  }

  const sourceText = source.content.trim();
  const text = (sourceText || target?.text?.trim() || '').trim();
  if (!text) {
    throw new Error('Cannot restore an empty message.');
  }

  const isFailed = isFailedUserTurn(messages, sourceIndex);
  const truncateOrdinal =
    target?.userOrdinal === null || target?.userOrdinal === undefined
      ? visibleUserOrdinal(messages, sourceIndex)
      : target.userOrdinal;

  return {
    sourceIndex,
    sourceText: sourceText || text,
    text,
    truncateOrdinal: isFailed ? undefined : truncateOrdinal,
    truncateMessageId: isFailed ? undefined : source.id,
    truncateRowId: isFailed ? undefined : source.rowId,
  };
}

/** Plans an edit-and-resubmit on an earlier user turn, or null if unchanged/invalid. */
export function planEditTurn(
  messages: readonly RewindableMessage[],
  sourceMessageId: string,
  nextText: string,
): EditPlan | null {
  const trimmed = nextText.trim();
  if (!sourceMessageId || !trimmed) return null;

  const sourceIndex = messages.findIndex((m) => m.id === sourceMessageId);
  const source = messages[sourceIndex];
  if (!source || source.role !== 'user' || source.content.trim() === trimmed) {
    return null;
  }

  const isFailed = isFailedUserTurn(messages, sourceIndex);
  return {
    editedMessage: { ...source, content: trimmed },
    isFailedTurn: isFailed,
    sourceIndex,
    sourceText: source.content.trim(),
    text: trimmed,
    truncateOrdinal: isFailed ? undefined : visibleUserOrdinal(messages, sourceIndex),
    truncateMessageId: isFailed ? undefined : source.id,
    truncateRowId: isFailed ? undefined : source.rowId,
  };
}

/** Produces optimistic session slice state for a reload plan. */
export function applyReloadOptimisticSlice(
  slice: SessionSliceState,
  plan: ReloadPlan,
): SessionSliceState {
  const msgs = slice.messages as readonly RewindableMessage[];
  const nextUserOffset = msgs.slice(plan.userIndex + 1).findIndex((m) => m.role === 'user');
  const end = nextUserOffset < 0 ? msgs.length : plan.userIndex + 1 + nextUserOffset;

  return {
    ...slice,
    awaitingResponse: true,
    busy: true,
    turnStartedAt: Date.now(),
    messages: [
      ...msgs.slice(0, plan.userIndex + 1),
      ...msgs
        .slice(plan.userIndex + 1, end)
        .map((m) => (m.role === 'assistant' ? { ...m, branchGroupId: plan.branchGroupId, hidden: true } : m)),
    ],
  };
}

/** Produces optimistic session slice state for a restore or edit plan. */
export function applyRewindOptimisticSlice(
  slice: SessionSliceState,
  sourceIndex: number,
  editedMessage?: RewindableMessage,
): SessionSliceState {
  return {
    ...slice,
    awaitingResponse: true,
    busy: true,
    turnStartedAt: Date.now(),
    messages: editedMessage
      ? [...slice.messages.slice(0, sourceIndex), editedMessage]
      : slice.messages.slice(0, sourceIndex + 1),
  };
}

/** Finalizes interrupted pending/streaming placeholders when a turn is cancelled. */
export function finalizeInterruptedSliceMessages<T extends RewindableMessage>(
  messages: readonly T[],
  streamId?: null | string,
  occurredAt = Date.now(),
): T[] {
  return messages
    .filter((message) => {
      const isLive = Boolean(message.pending) || message.id === streamId;
      const isEmpty = !message.content.trim() && !(message.toolCalls && message.toolCalls.length > 0);
      return !(isLive && isEmpty);
    })
    .map((message) =>
      message.pending || message.id === streamId
        ? { ...message, pending: false, completedAt: occurredAt }
        : message,
    );
}

/** Executes a durable session rewind through the workspace gateway port. */
export async function executeSessionRewind(
  port: IWorkspaceGatewayPort,
  params: {
    readonly sessionId: string;
    readonly targetRowId: string;
    readonly checkpointId?: string;
  },
): Promise<SessionRewindResult> {
  const result = await port.rewindSession({
    sessionId: params.sessionId,
    targetRowId: params.targetRowId,
    confirmTruncate: true,
  });
  if (params.checkpointId) {
    const existing = sessionCheckpointLedger.getCheckpointById(params.sessionId, params.checkpointId);
    if (existing) {
      sessionCheckpointLedger.calculateRollback(params.sessionId, params.checkpointId);
    }
  }
  return result;
}
