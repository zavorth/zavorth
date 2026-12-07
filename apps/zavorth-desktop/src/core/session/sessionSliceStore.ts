import { atom, computed, type ReadableAtom } from 'nanostores';
import type {
  BackgroundTask,
  SubagentSession,
  ToolCallExecution,
  WorkspaceMessage,
} from './types.js';

export interface SessionUsageSnapshot {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly estimatedCostUsd?: number;
}

export type SessionStepStatus = 'pending' | 'in_progress' | 'completed' | 'failed' | 'skipped';

export interface SessionStepItem {
  readonly id: string;
  readonly title: string;
  readonly status: SessionStepStatus;
  readonly detail?: string;
}

export interface SessionLiveSteps {
  readonly steps: readonly SessionStepItem[];
  readonly summary?: string;
  readonly startedAt: number;
  readonly completedAt: number | null;
  readonly updatedAt: number;
}

export interface SessionSliceState {
  readonly sessionId: string;
  readonly storedSessionId: string | null;
  readonly title: string;
  readonly messages: readonly WorkspaceMessage[];
  readonly busy: boolean;
  readonly awaitingResponse: boolean;
  readonly thinking: string;
  readonly toolCalls: readonly ToolCallExecution[];
  readonly subagents: readonly SubagentSession[];
  readonly activeTasks: readonly BackgroundTask[];
  readonly liveSteps: SessionLiveSteps | null;
  readonly statusMessage: string | null;
  readonly usage: SessionUsageSnapshot | null;
  readonly model: string;
  readonly provider: string;
  readonly effort: string;
  readonly cwd: string;
  readonly turnStartedAt: number | null;
  readonly updatedAt: number;
}

export interface SessionSliceView {
  readonly kind: 'primary' | 'split';
  readonly $runtimeId: ReadableAtom<string | null>;
  readonly $storedId: ReadableAtom<string | null>;
  readonly $messages: ReadableAtom<readonly WorkspaceMessage[]>;
  readonly $busy: ReadableAtom<boolean>;
  readonly $awaitingResponse: ReadableAtom<boolean>;
  readonly $messagesEmpty: ReadableAtom<boolean>;
  readonly $lastVisibleIsUser: ReadableAtom<boolean>;
  readonly $thinking: ReadableAtom<string>;
  readonly $toolCalls: ReadableAtom<readonly ToolCallExecution[]>;
  readonly $subagents: ReadableAtom<readonly SubagentSession[]>;
  readonly $activeTasks: ReadableAtom<readonly BackgroundTask[]>;
  readonly $liveSteps: ReadableAtom<SessionLiveSteps | null>;
  readonly $statusMessage: ReadableAtom<string | null>;
  readonly $usage: ReadableAtom<SessionUsageSnapshot | null>;
  readonly $turnStartedAt: ReadableAtom<number | null>;
  readonly $model: ReadableAtom<string>;
  readonly $provider: ReadableAtom<string>;
  readonly $effort: ReadableAtom<string>;
  readonly $cwd: ReadableAtom<string>;
}

export const $sessionSlices = atom<Readonly<Record<string, SessionSliceState>>>({});
export const $activeSliceSessionId = atom<string | null>(null);
export const $selectedStoredSliceId = atom<string | null>(null);

export const $draftMessages = atom<readonly WorkspaceMessage[]>([]);
export const $draftBusy = atom<boolean>(false);
export const $draftAwaitingResponse = atom<boolean>(false);
export const $draftThinking = atom<string>('');
export const $draftToolCalls = atom<readonly ToolCallExecution[]>([]);
export const $draftSubagents = atom<readonly SubagentSession[]>([]);
export const $draftActiveTasks = atom<readonly BackgroundTask[]>([]);
export const $draftLiveSteps = atom<SessionLiveSteps | null>(null);
export const $draftStatusMessage = atom<string | null>(null);
export const $draftUsage = atom<SessionUsageSnapshot | null>(null);
export const $draftTurnStartedAt = atom<number | null>(null);
export const $draftModel = atom<string>('');
export const $draftProvider = atom<string>('');
export const $draftEffort = atom<string>('high');
export const $draftCwd = atom<string>('');

function lastMessageIsUser(messages: readonly WorkspaceMessage[]): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (!msg) continue;
    if (msg.role === 'user') return true;
    if (msg.role === 'assistant') return false;
  }
  return false;
}

function selectSliceField<T>(
  $slice: ReadableAtom<SessionSliceState | undefined>,
  select: (state: SessionSliceState) => T,
  $draft: ReadableAtom<T>,
): ReadableAtom<T> {
  return computed([$slice, $draft], (slice, draft) => (slice ? select(slice) : draft));
}

/**
 * Builds an isolated reactive view bound to one runtime session id.
 * Background sessions writing to their own slices never bleed into this view.
 */
export function createSessionSliceView(
  runtimeIdStore: ReadableAtom<string | null>,
  storedIdStore: ReadableAtom<string | null> = atom<string | null>(null),
  kind: 'primary' | 'split' = 'primary',
): SessionSliceView {
  const $slice = computed([runtimeIdStore, $sessionSlices], (runtimeId, slices) =>
    runtimeId ? slices[runtimeId] : undefined,
  );

  const $messages = selectSliceField($slice, (s) => s.messages, $draftMessages);
  const $busy = computed([$slice, $draftBusy, storedIdStore], (slice, draftBusy, storedId) =>
    slice ? slice.busy : storedId ? false : draftBusy,
  );

  return {
    kind,
    $runtimeId: runtimeIdStore,
    $storedId: storedIdStore,
    $messages,
    $busy,
    $awaitingResponse: selectSliceField($slice, (s) => s.awaitingResponse, $draftAwaitingResponse),
    $messagesEmpty: computed($messages, (messages) => messages.length === 0),
    $lastVisibleIsUser: computed($messages, lastMessageIsUser),
    $thinking: selectSliceField($slice, (s) => s.thinking, $draftThinking),
    $toolCalls: selectSliceField($slice, (s) => s.toolCalls, $draftToolCalls),
    $subagents: selectSliceField($slice, (s) => s.subagents, $draftSubagents),
    $activeTasks: selectSliceField($slice, (s) => s.activeTasks, $draftActiveTasks),
    $liveSteps: selectSliceField($slice, (s) => s.liveSteps, $draftLiveSteps),
    $statusMessage: selectSliceField($slice, (s) => s.statusMessage, $draftStatusMessage),
    $usage: selectSliceField($slice, (s) => s.usage, $draftUsage),
    $turnStartedAt: selectSliceField($slice, (s) => s.turnStartedAt, $draftTurnStartedAt),
    $model: selectSliceField($slice, (s) => s.model, $draftModel),
    $provider: selectSliceField($slice, (s) => s.provider, $draftProvider),
    $effort: selectSliceField($slice, (s) => s.effort, $draftEffort),
    $cwd: selectSliceField($slice, (s) => s.cwd, $draftCwd),
  };
}

export const PRIMARY_SESSION_VIEW: SessionSliceView = createSessionSliceView(
  $activeSliceSessionId,
  $selectedStoredSliceId,
  'primary',
);

/** Creates a fresh empty slice state for a session. */
export function createInitialSessionSlice(
  sessionId: string,
  overrides: Partial<SessionSliceState> = {},
): SessionSliceState {
  return {
    sessionId,
    storedSessionId: overrides.storedSessionId ?? null,
    title: overrides.title ?? 'Session',
    messages: overrides.messages ?? [],
    busy: overrides.busy ?? false,
    awaitingResponse: overrides.awaitingResponse ?? false,
    thinking: overrides.thinking ?? '',
    toolCalls: overrides.toolCalls ?? [],
    subagents: overrides.subagents ?? [],
    activeTasks: overrides.activeTasks ?? [],
    liveSteps: overrides.liveSteps ?? null,
    statusMessage: overrides.statusMessage ?? null,
    usage: overrides.usage ?? null,
    model: overrides.model ?? '',
    provider: overrides.provider ?? '',
    effort: overrides.effort ?? 'high',
    cwd: overrides.cwd ?? '',
    turnStartedAt: overrides.turnStartedAt ?? null,
    updatedAt: overrides.updatedAt ?? Date.now(),
  };
}

/** Reads the current slice for a session id, if one exists. */
export function getSessionSlice(sessionId: string): SessionSliceState | undefined {
  return $sessionSlices.get()[sessionId];
}

/** Publishes a full slice snapshot for a session. */
export function publishSessionSlice(sessionId: string, state: SessionSliceState): void {
  if (!sessionId) return;
  const current = $sessionSlices.get();
  if (current[sessionId] === state) return;
  $sessionSlices.set({ ...current, [sessionId]: state });
}

/** Updates one session's slice in place via an immutable updater function or partial patch. */
export function patchSessionSlice(
  sessionId: string,
  patchOrUpdater: Partial<SessionSliceState> | ((slice: SessionSliceState) => SessionSliceState),
): SessionSliceState {
  const current = $sessionSlices.get();
  const base = current[sessionId] ?? createInitialSessionSlice(sessionId);
  const next =
    typeof patchOrUpdater === 'function'
      ? patchOrUpdater(base)
      : {
          ...base,
          ...patchOrUpdater,
          updatedAt: patchOrUpdater.updatedAt ?? Math.max(Date.now(), base.updatedAt + 1),
        };
  if (next !== base || !(sessionId in current)) {
    $sessionSlices.set({ ...current, [sessionId]: next });
  }
  return next;
}

/** Removes one session slice from the store. */
export function dropSessionSlice(sessionId: string): void {
  const current = $sessionSlices.get();
  if (!(sessionId in current)) return;
  const { [sessionId]: _removed, ...rest } = current;
  $sessionSlices.set(rest);
}

/** Clears all per-session slices. */
export function clearAllSessionSlices(): void {
  $sessionSlices.set({});
}

/** Downgrades stale busy/awaiting states across slices after gateway reconnect. */
export function reconcileBusySlicesOnReconnect(runningSessionIds?: ReadonlySet<string>): void {
  const current = $sessionSlices.get();
  let changed = false;
  const next: Record<string, SessionSliceState> = {};

  for (const [id, slice] of Object.entries(current)) {
    const isRunning = runningSessionIds ? runningSessionIds.has(id) : false;
    if (!isRunning && (slice.busy || slice.awaitingResponse)) {
      changed = true;
      next[id] = {
        ...slice,
        busy: false,
        awaitingResponse: false,
      };
    } else {
      next[id] = slice;
    }
  }

  if (changed) {
    $sessionSlices.set(next);
  }
  $draftBusy.set(false);
  $draftAwaitingResponse.set(false);
}

/** Resets all session slice and draft atoms for unit tests. */
export function resetSessionSliceStoreForTests(): void {
  $sessionSlices.set({});
  $activeSliceSessionId.set(null);
  $selectedStoredSliceId.set(null);
  $draftMessages.set([]);
  $draftBusy.set(false);
  $draftAwaitingResponse.set(false);
  $draftThinking.set('');
  $draftToolCalls.set([]);
  $draftSubagents.set([]);
  $draftActiveTasks.set([]);
  $draftStatusMessage.set(null);
  $draftUsage.set(null);
  $draftTurnStartedAt.set(null);
  $draftModel.set('');
  $draftProvider.set('');
  $draftEffort.set('high');
  $draftCwd.set('');
}
