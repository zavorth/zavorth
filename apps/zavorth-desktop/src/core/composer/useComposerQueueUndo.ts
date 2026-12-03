import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useStore } from '@nanostores/react';
import {
  $composerQueueRoot,
  MAX_AUTO_DRAIN_ATTEMPTS,
  beginDrainQueuedPrompt,
  beginEditQueuedPrompt,
  cancelEditQueuedPrompt,
  cancelQueuedPrompt,
  commitEditQueuedPrompt,
  completeDrainQueuedPrompt,
  createEmptySessionQueueState,
  enqueueQueuedPrompt,
  failDrainQueuedPrompt,
  moveQueuedPromptDown,
  moveQueuedPromptUp,
  parkSessionQueue,
  reorderQueuedPrompts,
  resolveQueueScopeKey,
  resumeSessionQueue,
  shouldAutoDrain,
  undoLastQueueMutation,
  type QueueMutationResult,
  type QueuedPromptAttachment,
  type QueuedPromptEntry,
  type SessionQueueState,
} from './composerQueueStore.js';

export interface ComposerDraftSnapshot<TAttachment = never, TPickedElement = never> {
  readonly caret: number;
  readonly text: string;
  readonly attachments?: readonly TAttachment[];
  readonly pickedElement?: TPickedElement | null;
}

export interface ComposerUndoHistory<TAttachment = never, TPickedElement = never> {
  readonly reset: () => void;
  readonly redo: (
    current: ComposerDraftSnapshot<TAttachment, TPickedElement>,
  ) => ComposerDraftSnapshot<TAttachment, TPickedElement> | null;
  readonly record: (
    previous: ComposerDraftSnapshot<TAttachment, TPickedElement>,
    options?: { readonly coalesce?: boolean },
  ) => void;
  readonly undo: (
    current: ComposerDraftSnapshot<TAttachment, TPickedElement>,
  ) => ComposerDraftSnapshot<TAttachment, TPickedElement> | null;
}

const COALESCE_WINDOW_MS = 600;
const DEFAULT_UNDO_LIMIT = 200;

/** Creates a bounded coalescing undo/redo history stack for composer draft text. */
export function createComposerDraftUndoHistory<TAttachment = never, TPickedElement = never>(
  limit = DEFAULT_UNDO_LIMIT,
  now: () => number = () => Date.now(),
): ComposerUndoHistory<TAttachment, TPickedElement> {
  let past: Array<ComposerDraftSnapshot<TAttachment, TPickedElement>> = [];
  let future: Array<ComposerDraftSnapshot<TAttachment, TPickedElement>> = [];
  let lastRecordedAt = 0;
  let lastWasCoalescable = false;

  const record: ComposerUndoHistory<TAttachment, TPickedElement>['record'] = (previous, options) => {
    const coalesce = options?.coalesce ?? false;
    const at = now();
    const merges =
      coalesce && lastWasCoalescable && past.length > 0 && at - lastRecordedAt < COALESCE_WINDOW_MS;

    lastRecordedAt = at;
    lastWasCoalescable = coalesce;
    future = [];

    if (merges) return;
    const latest = past[past.length - 1];
    if (
      latest?.text === previous.text &&
      latest.attachments === previous.attachments &&
      latest.pickedElement === previous.pickedElement
    ) {
      return;
    }

    past.push(previous);
    if (past.length > limit) {
      past = past.slice(past.length - limit);
    }
  };

  const step = (
    from: Array<ComposerDraftSnapshot<TAttachment, TPickedElement>>,
    to: Array<ComposerDraftSnapshot<TAttachment, TPickedElement>>,
    current: ComposerDraftSnapshot<TAttachment, TPickedElement>,
  ): ComposerDraftSnapshot<TAttachment, TPickedElement> | null => {
    const next = from.pop();
    if (!next) return null;
    to.push(current);
    lastWasCoalescable = false;
    return next;
  };

  return {
    record,
    redo: (current) => step(future, past, current),
    reset: () => {
      past = [];
      future = [];
      lastRecordedAt = 0;
      lastWasCoalescable = false;
    },
    undo: (current) => step(past, future, current),
  };
}

/** True for Cmd+Z / Ctrl+Z without Shift or Alt. */
export function isUndoShortcut(
  event: Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'key' | 'metaKey' | 'shiftKey'>,
): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === 'z'
  );
}

/** True for Cmd+Shift+Z, Ctrl+Shift+Z, or Ctrl+Y on Windows/Linux. */
export function isRedoShortcut(
  event: Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'key' | 'metaKey' | 'shiftKey'>,
): boolean {
  if (event.altKey) return false;
  const key = event.key.toLowerCase();
  if ((event.metaKey || event.ctrlKey) && event.shiftKey && key === 'z') return true;
  return event.ctrlKey && !event.metaKey && !event.shiftKey && key === 'y';
}

export interface UseComposerQueueUndoOptions<TAttachment = never, TPickedElement = never> {
  readonly sessionKey: string | null | undefined;
  readonly profileKey?: string;
  readonly isBusy: boolean;
  readonly isOnline: boolean;
  readonly onDispatchQueuedEntry: (entry: QueuedPromptEntry) => Promise<boolean>;
  readonly getDraftSnapshot?: () => ComposerDraftSnapshot<TAttachment, TPickedElement>;
  readonly applyDraftSnapshot?: (
    snapshot: ComposerDraftSnapshot<TAttachment, TPickedElement>,
  ) => void;
  readonly editorRef?: RefObject<HTMLElement | null>;
}

export interface UseComposerQueueUndoResult<TAttachment = never, TPickedElement = never> {
  readonly queueState: SessionQueueState;
  readonly queuedPrompts: readonly QueuedPromptEntry[];
  readonly drainingEntryId: string | null;
  readonly editingEntryId: string | null;
  readonly isParked: boolean;
  readonly enqueuePrompt: (payload: {
    readonly text: string;
    readonly attachments?: readonly QueuedPromptAttachment[];
    readonly displayText?: string;
    readonly displayKind?: 'hidden';
  }) => QueueMutationResult;
  readonly moveUp: (entryId: string) => QueueMutationResult;
  readonly moveDown: (entryId: string) => QueueMutationResult;
  readonly reorder: (orderedIds: readonly string[]) => QueueMutationResult;
  readonly beginEdit: (entryId: string) => QueueMutationResult;
  readonly commitEdit: (
    entryId: string,
    update: { readonly text: string; readonly attachments?: readonly QueuedPromptAttachment[] },
  ) => QueueMutationResult;
  readonly cancelEdit: () => QueueMutationResult;
  readonly cancelEntry: (entryId: string) => QueueMutationResult;
  readonly undoQueueMutation: () => QueueMutationResult;
  readonly parkQueue: () => QueueMutationResult;
  readonly resumeQueue: () => QueueMutationResult;
  readonly drainNext: (preferredEntryId?: string) => Promise<boolean>;
  readonly recordDraftUndoPoint: (
    options?: { readonly coalesce?: boolean },
    previousSnapshot?: ComposerDraftSnapshot<TAttachment, TPickedElement>,
  ) => void;
  readonly undoDraft: () => boolean;
  readonly redoDraft: () => boolean;
  readonly resetDraftUndoHistory: () => void;
}

/** Binds atomic per-session queue mutations, draining lock orchestration, and draft undo/redo. */
export function useComposerQueueUndo<TAttachment = never, TPickedElement = never>(
  options: UseComposerQueueUndoOptions<TAttachment, TPickedElement>,
): UseComposerQueueUndoResult<TAttachment, TPickedElement> {
  const {
    sessionKey,
    profileKey = 'default',
    isBusy,
    isOnline,
    onDispatchQueuedEntry,
    getDraftSnapshot,
    applyDraftSnapshot,
    editorRef,
  } = options;

  const root = useStore($composerQueueRoot);
  const scope = useMemo(
    () => ({ profileKey, sessionKey }),
    [profileKey, sessionKey],
  );
  const scopeKey = resolveQueueScopeKey(scope);
  const queueState = useMemo(() => {
    if (!scopeKey) return createEmptySessionQueueState(profileKey, '');
    return root.queuesByScope[scopeKey] ?? createEmptySessionQueueState(profileKey, sessionKey ?? '');
  }, [root, scopeKey, profileKey, sessionKey]);

  const draftHistory = useMemo(
    () => createComposerDraftUndoHistory<TAttachment, TPickedElement>(),
    [],
  );
  const failuresByEntryRef = useRef<Map<string, number>>(new Map());
  const [retryTick, setRetryTick] = useState(0);

  const enqueuePrompt = useCallback(
    (payload: {
      readonly text: string;
      readonly attachments?: readonly QueuedPromptAttachment[];
      readonly displayText?: string;
      readonly displayKind?: 'hidden';
    }) => enqueueQueuedPrompt(scope, payload),
    [scope],
  );

  const moveUp = useCallback(
    (entryId: string) => moveQueuedPromptUp(scope, entryId),
    [scope],
  );

  const moveDown = useCallback(
    (entryId: string) => moveQueuedPromptDown(scope, entryId),
    [scope],
  );

  const reorder = useCallback(
    (orderedIds: readonly string[]) => reorderQueuedPrompts(scope, orderedIds),
    [scope],
  );

  const beginEdit = useCallback(
    (entryId: string) => beginEditQueuedPrompt(scope, entryId),
    [scope],
  );

  const commitEdit = useCallback(
    (
      entryId: string,
      update: { readonly text: string; readonly attachments?: readonly QueuedPromptAttachment[] },
    ) => commitEditQueuedPrompt(scope, entryId, update),
    [scope],
  );

  const cancelEdit = useCallback(() => cancelEditQueuedPrompt(scope), [scope]);

  const cancelEntry = useCallback(
    (entryId: string) => cancelQueuedPrompt(scope, entryId),
    [scope],
  );

  const undoQueueMutation = useCallback(() => undoLastQueueMutation(scope), [scope]);
  const parkQueue = useCallback(() => parkSessionQueue(scope), [scope]);
  const resumeQueue = useCallback(() => resumeSessionQueue(scope), [scope]);

  const drainNext = useCallback(
    async (preferredEntryId?: string): Promise<boolean> => {
      const lock = beginDrainQueuedPrompt(scope, preferredEntryId);
      if (!lock.ok || !lock.entry) return false;

      const entry = lock.entry;
      try {
        const accepted = await onDispatchQueuedEntry(entry);
        if (!accepted) {
          failDrainQueuedPrompt(scope, entry.id);
          return false;
        }
        failuresByEntryRef.current.delete(entry.id);
        completeDrainQueuedPrompt(scope, entry.id);
        return true;
      } catch (err) {
        console.error('[useComposerQueueUndo] Failed to dispatch queued prompt:', err);
        failDrainQueuedPrompt(scope, entry.id);
        return false;
      }
    },
    [scope, onDispatchQueuedEntry],
  );

  useEffect(() => {
    const canDrain = shouldAutoDrain({
      isBusy,
      isOnline,
      parkReason: queueState.parkReason,
      queueLength: queueState.entries.length,
      drainingEntryId: queueState.drainingEntryId,
    });
    if (!canDrain) return;

    const head = queueState.entries.find((e) => e.id !== queueState.editingEntry?.entryId);
    if (!head) return;

    const attempts = failuresByEntryRef.current.get(head.id) ?? 0;
    if (attempts >= MAX_AUTO_DRAIN_ATTEMPTS) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    void drainNext(head.id).then((sent) => {
      if (cancelled || sent) return;
      const nextAttempts = (failuresByEntryRef.current.get(head.id) ?? 0) + 1;
      failuresByEntryRef.current.set(head.id, nextAttempts);
      if (nextAttempts < MAX_AUTO_DRAIN_ATTEMPTS) {
        timer = setTimeout(() => setRetryTick((t) => t + 1), 750 * nextAttempts);
      }
    });

    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [
    drainNext,
    isBusy,
    isOnline,
    queueState.drainingEntryId,
    queueState.editingEntry?.entryId,
    queueState.entries,
    queueState.parkReason,
    retryTick,
  ]);

  const recordDraftUndoPoint = useCallback(
    (
      recordOptions?: { readonly coalesce?: boolean },
      previousSnapshot?: ComposerDraftSnapshot<TAttachment, TPickedElement>,
    ) => {
      const snapshot = previousSnapshot ?? getDraftSnapshot?.();
      if (!snapshot) return;
      draftHistory.record(snapshot, recordOptions);
    },
    [draftHistory, getDraftSnapshot],
  );

  const undoDraft = useCallback((): boolean => {
    if (!getDraftSnapshot || !applyDraftSnapshot) return false;
    const prev = draftHistory.undo(getDraftSnapshot());
    if (!prev) return false;
    applyDraftSnapshot(prev);
    return true;
  }, [applyDraftSnapshot, draftHistory, getDraftSnapshot]);

  const redoDraft = useCallback((): boolean => {
    if (!getDraftSnapshot || !applyDraftSnapshot) return false;
    const next = draftHistory.redo(getDraftSnapshot());
    if (!next) return false;
    applyDraftSnapshot(next);
    return true;
  }, [applyDraftSnapshot, draftHistory, getDraftSnapshot]);

  const resetDraftUndoHistory = useCallback(() => {
    draftHistory.reset();
  }, [draftHistory]);

  useEffect(() => {
    if (!editorRef || typeof document === 'undefined') return;
    const onBeforeInput = (event: Event) => {
      const inputType = (event as InputEvent).inputType;
      if (inputType !== 'historyUndo' && inputType !== 'historyRedo') return;
      if (document.activeElement !== editorRef.current) return;
      const handled = inputType === 'historyUndo' ? undoDraft() : redoDraft();
      if (handled) event.preventDefault();
    };
    document.addEventListener('beforeinput', onBeforeInput, true);
    return () => document.removeEventListener('beforeinput', onBeforeInput, true);
  }, [editorRef, redoDraft, undoDraft]);

  return {
    queueState,
    queuedPrompts: queueState.entries,
    drainingEntryId: queueState.drainingEntryId,
    editingEntryId: queueState.editingEntry?.entryId ?? null,
    isParked: queueState.parkReason !== null,
    enqueuePrompt,
    moveUp,
    moveDown,
    reorder,
    beginEdit,
    commitEdit,
    cancelEdit,
    cancelEntry,
    undoQueueMutation,
    parkQueue,
    resumeQueue,
    drainNext,
    recordDraftUndoPoint,
    undoDraft,
    redoDraft,
    resetDraftUndoHistory,
  };
}
