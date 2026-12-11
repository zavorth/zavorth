import { atom, computed } from 'nanostores';
import { rendererLogger } from '../logging/rendererLogger.js';

export const MAX_AUTO_DRAIN_ATTEMPTS = 4;

const SLASH_COMMAND_PATTERN = /^\/[^\s/]*(?:\s|$)/;
const QUEUE_STORAGE_KEY = 'zavorth.composer.queue.v2';
const DEFAULT_PROFILE_KEY = 'default';
const MAX_UNDO_HISTORY = 50;

export interface QueuedPromptAttachment {
  readonly id: string;
  readonly kind: 'file' | 'image' | 'element' | 'context';
  readonly label: string;
  readonly refText: string;
}

export interface QueuedPromptEntry {
  readonly id: string;
  readonly text: string;
  readonly displayText?: string;
  readonly displayKind?: 'hidden';
  readonly attachments: readonly QueuedPromptAttachment[];
  readonly queuedAt: number;
  readonly profileKey: string;
}

export interface QueueEditDraft {
  readonly entryId: string;
  readonly originalText: string;
  readonly originalAttachments: readonly QueuedPromptAttachment[];
}

export type QueueParkReason = 'user-halted' | 'gateway-offline';

export interface QueueUndoSnapshot {
  readonly entries: readonly QueuedPromptEntry[];
  readonly parkReason: QueueParkReason | null;
}

export interface SessionQueueState {
  readonly profileKey: string;
  readonly sessionKey: string;
  readonly entries: readonly QueuedPromptEntry[];
  readonly drainingEntryId: string | null;
  readonly editingEntry: QueueEditDraft | null;
  readonly parkReason: QueueParkReason | null;
  readonly undoStack: readonly QueueUndoSnapshot[];
}

export interface ComposerQueueRootState {
  readonly queuesByScope: Readonly<Record<string, SessionQueueState>>;
}

export type QueueScopeInput =
  | string
  | null
  | undefined
  | {
      readonly profileKey?: string | null;
      readonly sessionKey: string | null | undefined;
    };

export type QueueFailureReason =
  | 'invalid-scope'
  | 'empty-payload'
  | 'empty-queue'
  | 'entry-not-found'
  | 'entry-draining'
  | 'already-draining'
  | 'queue-parked'
  | 'boundary-reached'
  | 'invalid-order'
  | 'nothing-to-undo'
  | 'not-editing'
  | 'not-draining';

export interface QueueMutationResult {
  readonly ok: boolean;
  readonly reason?: QueueFailureReason;
  readonly entry?: QueuedPromptEntry;
}

export interface DrainBeginResult {
  readonly ok: boolean;
  readonly reason?: QueueFailureReason;
  readonly entry?: QueuedPromptEntry;
}

export interface AutoDrainCheckInput {
  readonly isBusy: boolean;
  readonly isOnline: boolean;
  readonly parkReason: QueueParkReason | null;
  readonly queueLength: number;
  readonly drainingEntryId: string | null;
}

export type ComposerQueueAction =
  | {
      readonly type: 'enqueue';
      readonly scopeKey: string;
      readonly profileKey: string;
      readonly sessionKey: string;
      readonly entry: QueuedPromptEntry;
    }
  | { readonly type: 'move-up'; readonly scopeKey: string; readonly entryId: string }
  | { readonly type: 'move-down'; readonly scopeKey: string; readonly entryId: string }
  | { readonly type: 'reorder'; readonly scopeKey: string; readonly orderedIds: readonly string[] }
  | { readonly type: 'begin-edit'; readonly scopeKey: string; readonly entryId: string }
  | {
      readonly type: 'commit-edit';
      readonly scopeKey: string;
      readonly entryId: string;
      readonly text: string;
      readonly attachments?: readonly QueuedPromptAttachment[];
    }
  | { readonly type: 'cancel-edit'; readonly scopeKey: string }
  | { readonly type: 'cancel-entry'; readonly scopeKey: string; readonly entryId: string }
  | { readonly type: 'undo'; readonly scopeKey: string }
  | { readonly type: 'park'; readonly scopeKey: string; readonly reason: QueueParkReason }
  | { readonly type: 'resume'; readonly scopeKey: string }
  | { readonly type: 'begin-drain'; readonly scopeKey: string; readonly preferredEntryId?: string }
  | { readonly type: 'complete-drain'; readonly scopeKey: string; readonly entryId: string }
  | { readonly type: 'fail-drain'; readonly scopeKey: string; readonly entryId: string }
  | { readonly type: 'clear'; readonly scopeKey: string }
  | {
      readonly type: 'migrate';
      readonly fromScopeKey: string;
      readonly toScopeKey: string;
      readonly toProfileKey: string;
      readonly toSessionKey: string;
    };

function cloneAttachments(attachments: readonly QueuedPromptAttachment[]): readonly QueuedPromptAttachment[] {
  return attachments.map((attachment) => ({ ...attachment }));
}

function normalizeProfile(profileKey: string | null | undefined): string {
  const trimmed = profileKey?.trim();
  return trimmed ? trimmed : DEFAULT_PROFILE_KEY;
}

function normalizeSession(sessionKey: string | null | undefined): string | null {
  const trimmed = sessionKey?.trim();
  return trimmed ? trimmed : null;
}

function parseScope(scope: QueueScopeInput): { readonly scopeKey: string; readonly profileKey: string; readonly sessionKey: string } | null {
  if (typeof scope === 'string' || scope === null || scope === undefined) {
    const sessionKey = normalizeSession(scope);
    if (!sessionKey) return null;
    return {
      scopeKey: `${DEFAULT_PROFILE_KEY}::${sessionKey}`,
      profileKey: DEFAULT_PROFILE_KEY,
      sessionKey,
    };
  }
  const sessionKey = normalizeSession(scope.sessionKey);
  if (!sessionKey) return null;
  const profileKey = normalizeProfile(scope.profileKey);
  return {
    scopeKey: `${profileKey}::${sessionKey}`,
    profileKey,
    sessionKey,
  };
}

/** Resolves the canonical composite key for a profile and session queue scope. */
export function resolveQueueScopeKey(scope: QueueScopeInput): string | null {
  return parseScope(scope)?.scopeKey ?? null;
}

/** Creates an empty queue state for a single session scope. */
export function createEmptySessionQueueState(
  profileKey = DEFAULT_PROFILE_KEY,
  sessionKey = '',
): SessionQueueState {
  return {
    profileKey,
    sessionKey,
    entries: [],
    drainingEntryId: null,
    editingEntry: null,
    parkReason: null,
    undoStack: [],
  };
}

/** Creates an empty root state for the composer queue reducer. */
export function createInitialComposerQueueRootState(): ComposerQueueRootState {
  return { queuesByScope: {} };
}

/** Whether an entry can ride a mid-turn steer redirect without attachments or slash commands. */
export function isSteerableEntry(entry: Pick<QueuedPromptEntry, 'attachments' | 'text'>): boolean {
  const text = entry.text.trim();
  return Boolean(text) && entry.attachments.length === 0 && !SLASH_COMMAND_PATTERN.test(text);
}

/** Pure gate deciding whether a session queue is eligible to auto-drain its head entry. */
export function shouldAutoDrain(input: AutoDrainCheckInput): boolean {
  return (
    !input.isBusy &&
    input.isOnline &&
    input.parkReason === null &&
    input.drainingEntryId === null &&
    input.queueLength > 0
  );
}

function pushUndoSnapshot(
  stack: readonly QueueUndoSnapshot[],
  entries: readonly QueuedPromptEntry[],
  parkReason: QueueParkReason | null,
): readonly QueueUndoSnapshot[] {
  const next = [...stack, { entries: [...entries], parkReason }];
  return next.length > MAX_UNDO_HISTORY ? next.slice(next.length - MAX_UNDO_HISTORY) : next;
}

function updateScopeQueue(
  root: ComposerQueueRootState,
  scopeKey: string,
  nextQueue: SessionQueueState,
): ComposerQueueRootState {
  if (nextQueue.entries.length === 0 && nextQueue.drainingEntryId === null && nextQueue.undoStack.length === 0) {
    const { [scopeKey]: _dropped, ...rest } = root.queuesByScope;
    return { queuesByScope: rest };
  }
  return {
    queuesByScope: {
      ...root.queuesByScope,
      [scopeKey]: nextQueue,
    },
  };
}

function fail(
  state: ComposerQueueRootState,
  reason: QueueFailureReason,
): { readonly state: ComposerQueueRootState; readonly result: QueueMutationResult } {
  return { state, result: { ok: false, reason } };
}

function succeed(
  state: ComposerQueueRootState,
  entry?: QueuedPromptEntry,
): { readonly state: ComposerQueueRootState; readonly result: QueueMutationResult } {
  return { state, result: entry ? { ok: true, entry } : { ok: true } };
}

function swapEntries(
  entries: readonly QueuedPromptEntry[],
  fromIndex: number,
  toIndex: number,
): readonly QueuedPromptEntry[] {
  const copy = [...entries];
  const source = copy[fromIndex];
  const target = copy[toIndex];
  if (!source || !target) return entries;
  copy[fromIndex] = target;
  copy[toIndex] = source;
  return copy;
}

function wouldAffectDrainingEntry(
  current: readonly QueuedPromptEntry[],
  candidate: readonly QueuedPromptEntry[],
  drainingEntryId: string,
): boolean {
  const currentIndex = current.findIndex((entry) => entry.id === drainingEntryId);
  const candidateIndex = candidate.findIndex((entry) => entry.id === drainingEntryId);
  if (currentIndex !== candidateIndex) return true;
  if (currentIndex === -1) return false;
  return current[currentIndex] !== candidate[candidateIndex];
}

function entriesEqualByIdAndText(
  left: readonly QueuedPromptEntry[],
  right: readonly QueuedPromptEntry[],
): boolean {
  if (left.length !== right.length) return false;
  return left.every((entry, idx) => entry.id === right[idx]?.id && entry.text === right[idx]?.text);
}

function pruneSentEntryFromUndoStack(
  stack: readonly QueueUndoSnapshot[],
  sentEntryId: string,
  liveEntries: readonly QueuedPromptEntry[],
): readonly QueueUndoSnapshot[] {
  const filtered: QueueUndoSnapshot[] = [];
  for (const snapshot of stack) {
    if (snapshot.entries.some((entry) => entry.id === sentEntryId)) {
      continue;
    }
    if (entriesEqualByIdAndText(snapshot.entries, liveEntries)) {
      continue;
    }
    filtered.push(snapshot);
  }
  return filtered;
}

function reduceMove(
  root: ComposerQueueRootState,
  queue: SessionQueueState,
  scopeKey: string,
  entryId: string,
  delta: -1 | 1,
): { readonly state: ComposerQueueRootState; readonly result: QueueMutationResult } {
  if (queue.drainingEntryId === entryId) return fail(root, 'entry-draining');

  const index = queue.entries.findIndex((entry) => entry.id === entryId);
  if (index < 0) return fail(root, 'entry-not-found');

  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= queue.entries.length) {
    return fail(root, 'boundary-reached');
  }

  const neighbor = queue.entries[targetIndex];
  if (neighbor && neighbor.id === queue.drainingEntryId) {
    return fail(root, 'entry-draining');
  }

  const reordered = swapEntries(queue.entries, index, targetIndex);
  const nextQueue: SessionQueueState = {
    ...queue,
    entries: reordered,
    undoStack: pushUndoSnapshot(queue.undoStack, queue.entries, queue.parkReason),
  };
  return succeed(updateScopeQueue(root, scopeKey, nextQueue), queue.entries[index]);
}

function reduceReorder(
  root: ComposerQueueRootState,
  queue: SessionQueueState,
  scopeKey: string,
  orderedIds: readonly string[],
): { readonly state: ComposerQueueRootState; readonly result: QueueMutationResult } {
  if (orderedIds.length !== queue.entries.length) return fail(root, 'invalid-order');
  const byId = new Map(queue.entries.map((entry) => [entry.id, entry]));
  const reordered: QueuedPromptEntry[] = [];

  for (const id of orderedIds) {
    const found = byId.get(id);
    if (!found || reordered.includes(found)) return fail(root, 'invalid-order');
    reordered.push(found);
  }

  if (queue.drainingEntryId && wouldAffectDrainingEntry(queue.entries, reordered, queue.drainingEntryId)) {
    return fail(root, 'entry-draining');
  }

  const nextQueue: SessionQueueState = {
    ...queue,
    entries: reordered,
    undoStack: pushUndoSnapshot(queue.undoStack, queue.entries, queue.parkReason),
  };
  return succeed(updateScopeQueue(root, scopeKey, nextQueue));
}

function reduceCommitEdit(
  root: ComposerQueueRootState,
  queue: SessionQueueState,
  scopeKey: string,
  entryId: string,
  text: string,
  attachments?: readonly QueuedPromptAttachment[],
): { readonly state: ComposerQueueRootState; readonly result: QueueMutationResult } {
  if (queue.drainingEntryId === entryId) return fail(root, 'entry-draining');

  const index = queue.entries.findIndex((entry) => entry.id === entryId);
  if (index < 0) return fail(root, 'entry-not-found');

  const existing = queue.entries[index];
  if (!existing) return fail(root, 'entry-not-found');

  const nextAttachments = attachments ? cloneAttachments(attachments) : existing.attachments;
  if (!text.trim() && nextAttachments.length === 0) return fail(root, 'empty-payload');

  const { displayText: _droppedDisplay, ...restExisting } = existing;
  const updatedEntry: QueuedPromptEntry = {
    ...restExisting,
    text,
    attachments: nextAttachments,
  };
  const nextEntries = [
    ...queue.entries.slice(0, index),
    updatedEntry,
    ...queue.entries.slice(index + 1),
  ];

  const nextQueue: SessionQueueState = {
    ...queue,
    entries: nextEntries,
    editingEntry: queue.editingEntry?.entryId === entryId ? null : queue.editingEntry,
    undoStack: pushUndoSnapshot(queue.undoStack, queue.entries, queue.parkReason),
  };
  return succeed(updateScopeQueue(root, scopeKey, nextQueue), updatedEntry);
}

function reduceBeginDrain(
  root: ComposerQueueRootState,
  queue: SessionQueueState,
  scopeKey: string,
  preferredEntryId?: string,
): { readonly state: ComposerQueueRootState; readonly result: QueueMutationResult } {
  if (queue.drainingEntryId !== null) return fail(root, 'already-draining');
  if (queue.parkReason !== null) return fail(root, 'queue-parked');
  if (queue.entries.length === 0) return fail(root, 'empty-queue');

  const editingId = queue.editingEntry?.entryId;
  const candidate = preferredEntryId
    ? queue.entries.find((entry) => entry.id === preferredEntryId && entry.id !== editingId)
    : queue.entries.find((entry) => entry.id !== editingId);

  if (!candidate) return fail(root, 'entry-not-found');

  const nextQueue: SessionQueueState = {
    ...queue,
    drainingEntryId: candidate.id,
  };
  return succeed(updateScopeQueue(root, scopeKey, nextQueue), candidate);
}

function reduceUndo(
  root: ComposerQueueRootState,
  queue: SessionQueueState,
  scopeKey: string,
): { readonly state: ComposerQueueRootState; readonly result: QueueMutationResult } {
  if (queue.drainingEntryId !== null) {
    return fail(root, 'entry-draining');
  }

  if (queue.undoStack.length === 0) return fail(root, 'nothing-to-undo');

  const snapshot = queue.undoStack[queue.undoStack.length - 1];
  if (!snapshot) return fail(root, 'nothing-to-undo');

  const nextEditing =
    queue.editingEntry && snapshot.entries.some((entry) => entry.id === queue.editingEntry?.entryId)
      ? queue.editingEntry
      : null;

  const nextQueue: SessionQueueState = {
    ...queue,
    entries: [...snapshot.entries],
    parkReason: snapshot.parkReason,
    editingEntry: nextEditing,
    undoStack: queue.undoStack.slice(0, -1),
  };
  return succeed(updateScopeQueue(root, scopeKey, nextQueue));
}

function reduceMigrate(
  root: ComposerQueueRootState,
  action: Extract<ComposerQueueAction, { type: 'migrate' }>,
): { readonly state: ComposerQueueRootState; readonly result: QueueMutationResult } {
  if (action.fromScopeKey === action.toScopeKey) return fail(root, 'invalid-scope');
  const source = root.queuesByScope[action.fromScopeKey];
  if (!source || source.entries.length === 0) return fail(root, 'empty-queue');
  if (source.drainingEntryId !== null) return fail(root, 'entry-draining');

  const target =
    root.queuesByScope[action.toScopeKey] ??
    createEmptySessionQueueState(action.toProfileKey, action.toSessionKey);

  const migratedEntries = source.entries.map((entry) => ({
    ...entry,
    profileKey: action.toProfileKey,
  }));

  const nextTarget: SessionQueueState = {
    ...target,
    entries: [...target.entries, ...migratedEntries],
    parkReason: target.parkReason ?? source.parkReason,
  };

  const { [action.fromScopeKey]: _removed, ...rest } = root.queuesByScope;
  return succeed({
    queuesByScope: {
      ...rest,
      [action.toScopeKey]: nextTarget,
    },
  });
}

/** Pure atomic state reducer for per-session composer queues and undo snapshots. */
export function reduceComposerQueueState(
  root: ComposerQueueRootState,
  action: ComposerQueueAction,
): { readonly state: ComposerQueueRootState; readonly result: QueueMutationResult } {
  if (action.type === 'migrate') {
    return reduceMigrate(root, action);
  }

  const existing = root.queuesByScope[action.scopeKey];
  const queue =
    existing ??
    createEmptySessionQueueState(
      action.type === 'enqueue' ? action.profileKey : DEFAULT_PROFILE_KEY,
      action.type === 'enqueue' ? action.sessionKey : '',
    );

  switch (action.type) {
    case 'enqueue': {
      const nextQueue: SessionQueueState = {
        ...queue,
        profileKey: action.profileKey,
        sessionKey: action.sessionKey,
        entries: [...queue.entries, action.entry],
        parkReason: queue.parkReason === 'user-halted' ? null : queue.parkReason,
      };
      return succeed(updateScopeQueue(root, action.scopeKey, nextQueue), action.entry);
    }

    case 'move-up':
      return reduceMove(root, queue, action.scopeKey, action.entryId, -1);

    case 'move-down':
      return reduceMove(root, queue, action.scopeKey, action.entryId, 1);

    case 'reorder':
      return reduceReorder(root, queue, action.scopeKey, action.orderedIds);

    case 'begin-edit': {
      if (queue.drainingEntryId === action.entryId) return fail(root, 'entry-draining');
      const target = queue.entries.find((entry) => entry.id === action.entryId);
      if (!target) return fail(root, 'entry-not-found');
      const nextQueue: SessionQueueState = {
        ...queue,
        editingEntry: {
          entryId: target.id,
          originalText: target.text,
          originalAttachments: cloneAttachments(target.attachments),
        },
      };
      return succeed(updateScopeQueue(root, action.scopeKey, nextQueue), target);
    }

    case 'commit-edit':
      return reduceCommitEdit(root, queue, action.scopeKey, action.entryId, action.text, action.attachments);

    case 'cancel-edit': {
      if (!queue.editingEntry) return fail(root, 'not-editing');
      return succeed(updateScopeQueue(root, action.scopeKey, { ...queue, editingEntry: null }));
    }

    case 'cancel-entry': {
      if (queue.drainingEntryId === action.entryId) return fail(root, 'entry-draining');
      const removed = queue.entries.find((entry) => entry.id === action.entryId);
      if (!removed) return fail(root, 'entry-not-found');
      const nextEntries = queue.entries.filter((entry) => entry.id !== action.entryId);
      const nextQueue: SessionQueueState = {
        ...queue,
        entries: nextEntries,
        editingEntry: queue.editingEntry?.entryId === action.entryId ? null : queue.editingEntry,
        parkReason: nextEntries.length === 0 ? null : queue.parkReason,
        undoStack: pushUndoSnapshot(queue.undoStack, queue.entries, queue.parkReason),
      };
      return succeed(updateScopeQueue(root, action.scopeKey, nextQueue), removed);
    }

    case 'undo':
      return reduceUndo(root, queue, action.scopeKey);

    case 'park': {
      if (queue.entries.length === 0) return fail(root, 'empty-queue');
      const nextQueue: SessionQueueState = {
        ...queue,
        parkReason: action.reason,
        drainingEntryId: action.reason === 'gateway-offline' ? null : queue.drainingEntryId,
      };
      return succeed(updateScopeQueue(root, action.scopeKey, nextQueue));
    }

    case 'resume': {
      if (!existing || queue.parkReason === null) return fail(root, 'empty-queue');
      return succeed(updateScopeQueue(root, action.scopeKey, { ...queue, parkReason: null }));
    }

    case 'begin-drain':
      return reduceBeginDrain(root, queue, action.scopeKey, action.preferredEntryId);

    case 'complete-drain': {
      if (queue.drainingEntryId !== action.entryId) return fail(root, 'not-draining');
      const removed = queue.entries.find((entry) => entry.id === action.entryId);
      const nextEntries = queue.entries.filter((entry) => entry.id !== action.entryId);
      const nextQueue: SessionQueueState = {
        ...queue,
        entries: nextEntries,
        drainingEntryId: null,
        parkReason: nextEntries.length === 0 ? null : queue.parkReason,
        undoStack: pruneSentEntryFromUndoStack(queue.undoStack, action.entryId, nextEntries),
      };
      return succeed(updateScopeQueue(root, action.scopeKey, nextQueue), removed);
    }

    case 'fail-drain': {
      if (queue.drainingEntryId !== action.entryId) return fail(root, 'not-draining');
      return succeed(updateScopeQueue(root, action.scopeKey, { ...queue, drainingEntryId: null }));
    }

    case 'clear': {
      if (!existing || queue.entries.length === 0) return succeed(root);
      if (queue.drainingEntryId !== null) return fail(root, 'entry-draining');
      return succeed(
        updateScopeQueue(root, action.scopeKey, {
          ...queue,
          entries: [],
          editingEntry: null,
          parkReason: null,
          undoStack: pushUndoSnapshot(queue.undoStack, queue.entries, queue.parkReason),
        }),
      );
    }
  }
}

function loadPersistedQueueState(): ComposerQueueRootState {
  if (typeof window === 'undefined') return createInitialComposerQueueRootState();
  try {
    const raw = window.localStorage?.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return createInitialComposerQueueRootState();
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createInitialComposerQueueRootState();
    }
    const rawMap = (parsed as { queuesByScope?: unknown }).queuesByScope;
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) {
      return createInitialComposerQueueRootState();
    }
    const sanitized: Record<string, SessionQueueState> = {};
    for (const [scopeKey, value] of Object.entries(rawMap as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const item = value as Partial<SessionQueueState>;
      if (!Array.isArray(item.entries) || item.entries.length === 0) continue;
      sanitized[scopeKey] = {
        profileKey: typeof item.profileKey === 'string' ? item.profileKey : DEFAULT_PROFILE_KEY,
        sessionKey: typeof item.sessionKey === 'string' ? item.sessionKey : '',
        entries: item.entries,
        drainingEntryId: null,
        editingEntry: null,
        parkReason: item.parkReason === 'gateway-offline' ? 'gateway-offline' : null,
        undoStack: [],
      };
    }
    return { queuesByScope: sanitized };
  } catch (err) {
    rendererLogger.warn('[composerQueueStore] Failed to load persisted queue:', err);
    return createInitialComposerQueueRootState();
  }
}

function persistQueueState(state: ComposerQueueRootState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keys = Object.keys(state.queuesByScope);
    if (keys.length === 0) {
      window.localStorage.removeItem(QUEUE_STORAGE_KEY);
      return;
    }
    const serializable: Record<string, SessionQueueState> = {};
    for (const key of keys) {
      const queue = state.queuesByScope[key];
      if (!queue || queue.entries.length === 0) continue;
      serializable[key] = {
        ...queue,
        drainingEntryId: null,
        editingEntry: null,
        undoStack: [],
      };
    }
    window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify({ queuesByScope: serializable }));
  } catch (err) {
    rendererLogger.warn('[composerQueueStore] Failed to persist queue:', err);
  }
}

export const $composerQueueRoot = atom<ComposerQueueRootState>(loadPersistedQueueState());

export const $queuedPromptsBySession = computed($composerQueueRoot, (root) => {
  const mapped: Record<string, readonly QueuedPromptEntry[]> = {};
  for (const [scopeKey, queue] of Object.entries(root.queuesByScope)) {
    mapped[scopeKey] = queue.entries;
    if (queue.sessionKey && !(queue.sessionKey in mapped)) {
      mapped[queue.sessionKey] = queue.entries;
    }
  }
  return mapped;
});

export const $parkedQueueSessions = computed($composerQueueRoot, (root) => {
  const parked: Record<string, QueueParkReason> = {};
  for (const [scopeKey, queue] of Object.entries(root.queuesByScope)) {
    if (queue.parkReason !== null) {
      parked[scopeKey] = queue.parkReason;
      if (queue.sessionKey) parked[queue.sessionKey] = queue.parkReason;
    }
  }
  return parked;
});

function dispatchQueueAction(action: ComposerQueueAction): QueueMutationResult {
  const { state, result } = reduceComposerQueueState($composerQueueRoot.get(), action);
  if (state !== $composerQueueRoot.get()) {
    $composerQueueRoot.set(state);
    persistQueueState(state);
  }
  return result;
}

let entrySequence = 0;
function createEntryId(): string {
  entrySequence += 1;
  return `queued-${Date.now()}-${entrySequence}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Query: reads the full isolated queue state for a scope. */
export function getSessionQueueSnapshot(scope: QueueScopeInput): SessionQueueState {
  const parsed = parseScope(scope);
  if (!parsed) return createEmptySessionQueueState();
  return (
    $composerQueueRoot.get().queuesByScope[parsed.scopeKey] ??
    createEmptySessionQueueState(parsed.profileKey, parsed.sessionKey)
  );
}

/** Query: returns queued entries for a scope in FIFO order. */
export function getQueuedPrompts(scope: QueueScopeInput): readonly QueuedPromptEntry[] {
  return getSessionQueueSnapshot(scope).entries;
}

/** Command: appends a prompt to a session's queue. */
export function enqueueQueuedPrompt(
  scope: QueueScopeInput,
  payload: {
    readonly text: string;
    readonly attachments?: readonly QueuedPromptAttachment[];
    readonly displayText?: string;
    readonly displayKind?: 'hidden';
  },
): QueueMutationResult {
  const parsed = parseScope(scope);
  if (!parsed) return { ok: false, reason: 'invalid-scope' };
  const attachments = cloneAttachments(payload.attachments ?? []);
  if (!payload.text.trim() && attachments.length === 0) {
    return { ok: false, reason: 'empty-payload' };
  }
  const entry: QueuedPromptEntry = {
    id: createEntryId(),
    text: payload.text,
    ...(payload.displayText ? { displayText: payload.displayText } : {}),
    ...(payload.displayKind ? { displayKind: payload.displayKind } : {}),
    attachments,
    queuedAt: Date.now(),
    profileKey: parsed.profileKey,
  };
  return dispatchQueueAction({
    type: 'enqueue',
    scopeKey: parsed.scopeKey,
    profileKey: parsed.profileKey,
    sessionKey: parsed.sessionKey,
    entry,
  });
}

/** Command: moves a queued prompt one slot earlier in FIFO order. */
export function moveQueuedPromptUp(scope: QueueScopeInput, entryId: string): QueueMutationResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({ type: 'move-up', scopeKey, entryId });
}

/** Command: moves a queued prompt one slot later in FIFO order. */
export function moveQueuedPromptDown(scope: QueueScopeInput, entryId: string): QueueMutationResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({ type: 'move-down', scopeKey, entryId });
}

/** Command: reorders queued prompts to match the provided ordered entry ids. */
export function reorderQueuedPrompts(
  scope: QueueScopeInput,
  orderedIds: readonly string[],
): QueueMutationResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({ type: 'reorder', scopeKey, orderedIds });
}

/** Command: enters in-place edit mode for a queued entry. */
export function beginEditQueuedPrompt(scope: QueueScopeInput, entryId: string): QueueMutationResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({ type: 'begin-edit', scopeKey, entryId });
}

/** Command: saves updated text and attachments onto a queued entry. */
export function commitEditQueuedPrompt(
  scope: QueueScopeInput,
  entryId: string,
  update: { readonly text: string; readonly attachments?: readonly QueuedPromptAttachment[] },
): QueueMutationResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({
    type: 'commit-edit',
    scopeKey,
    entryId,
    text: update.text,
    attachments: update.attachments,
  });
}

/** Command: exits queued entry edit mode without altering the queue entry. */
export function cancelEditQueuedPrompt(scope: QueueScopeInput): QueueMutationResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({ type: 'cancel-edit', scopeKey });
}

/** Command: cancels and removes an un-dispatched entry from the queue. */
export function cancelQueuedPrompt(scope: QueueScopeInput, entryId: string): QueueMutationResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({ type: 'cancel-entry', scopeKey, entryId });
}

/** Command: reverts the most recent reversible queue mutation unless it touches a draining entry. */
export function undoLastQueueMutation(scope: QueueScopeInput): QueueMutationResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({ type: 'undo', scopeKey });
}

/** Command: halts auto-draining for a session queue on explicit user stop. */
export function parkSessionQueue(scope: QueueScopeInput): QueueMutationResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({ type: 'park', scopeKey, reason: 'user-halted' });
}

/** Command: resumes a parked session queue so auto-drain may proceed. */
export function resumeSessionQueue(scope: QueueScopeInput): QueueMutationResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({ type: 'resume', scopeKey });
}

/** Command: parks all non-empty queues under a profile when its gateway goes offline. */
export function parkProfileQueuesOffline(profileKey: string): number {
  const normalized = normalizeProfile(profileKey);
  const root = $composerQueueRoot.get();
  let count = 0;

  for (const [scopeKey, queue] of Object.entries(root.queuesByScope)) {
    if (queue.profileKey !== normalized || queue.entries.length === 0) continue;
    if (queue.parkReason === 'user-halted') continue;
    const res = dispatchQueueAction({ type: 'park', scopeKey, reason: 'gateway-offline' });
    if (res.ok) count += 1;
  }
  return count;
}

/** Command: resumes offline-parked queues for a profile when its gateway reconnects. */
export function resumeProfileQueuesOnReconnect(profileKey: string): number {
  const normalized = normalizeProfile(profileKey);
  const root = $composerQueueRoot.get();
  let count = 0;

  for (const [scopeKey, queue] of Object.entries(root.queuesByScope)) {
    if (queue.profileKey !== normalized || queue.parkReason !== 'gateway-offline') continue;
    const res = dispatchQueueAction({ type: 'resume', scopeKey });
    if (res.ok) count += 1;
  }
  return count;
}

/** Command: atomically acquires the draining lock on the next eligible entry before dispatch. */
export function beginDrainQueuedPrompt(
  scope: QueueScopeInput,
  preferredEntryId?: string,
): DrainBeginResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({ type: 'begin-drain', scopeKey, preferredEntryId });
}

/** Command: finalizes a successfully dispatched entry and prunes it from undo history. */
export function completeDrainQueuedPrompt(scope: QueueScopeInput, entryId: string): QueueMutationResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({ type: 'complete-drain', scopeKey, entryId });
}

/** Command: releases the draining lock when dispatch fails, keeping the entry queued. */
export function failDrainQueuedPrompt(scope: QueueScopeInput, entryId: string): QueueMutationResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({ type: 'fail-drain', scopeKey, entryId });
}

/** Command: clears all entries from a session queue. */
export function clearSessionQueue(scope: QueueScopeInput): QueueMutationResult {
  const scopeKey = resolveQueueScopeKey(scope);
  if (!scopeKey) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({ type: 'clear', scopeKey });
}

/** Command: migrates queued entries from a superseded runtime session key onto the live key. */
export function migrateSessionQueue(
  fromScope: QueueScopeInput,
  toScope: QueueScopeInput,
): QueueMutationResult {
  const from = parseScope(fromScope);
  const to = parseScope(toScope);
  if (!from || !to) return { ok: false, reason: 'invalid-scope' };
  return dispatchQueueAction({
    type: 'migrate',
    fromScopeKey: from.scopeKey,
    toScopeKey: to.scopeKey,
    toProfileKey: to.profileKey,
    toSessionKey: to.sessionKey,
  });
}

/** Resets all composer queue state and persisted storage for tests. */
export function resetComposerQueueForTests(): void {
  entrySequence = 0;
  const empty = createInitialComposerQueueRootState();
  $composerQueueRoot.set(empty);
  persistQueueState(empty);
}
