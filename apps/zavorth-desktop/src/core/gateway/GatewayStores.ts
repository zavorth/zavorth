import { atom } from 'nanostores';
import type { BotGroupSummary, BotSummary } from '@zavorth/ui';
import type {
  ConnectionState,
  GatewayEventMap,
  GroupRoutingPolicy,
  RoomAssignmentEventPayload,
  RoomHistoryResult,
  RoomMessageDeltaEventPayload,
  RoomMessageEventPayload,
  RoomRoutedEventPayload,
  RoomSendResult,
  SessionHistoryResult,
  SessionSendResult,
  SessionSummary,
} from '@zavorth/gateway-client-core';

export type MessageCompletePayload = GatewayEventMap['message.complete'];
export type MessageInterimPayload = GatewayEventMap['message.interim'];
export type RequestCancelPayload = GatewayEventMap['request.cancel'];
export type SessionLiveInfo = GatewayEventMap['session.info'];
export type SessionTitlePayload = GatewayEventMap['session.title'];
export type SessionUsagePayload = GatewayEventMap['session.usage'];
export type StatusUpdatePayload = GatewayEventMap['status.update'];
export type SubagentEventPayload = GatewayEventMap['subagent.start'];
export type ToolCompletePayload = GatewayEventMap['tool.complete'];
export type ToolGeneratingPayload = GatewayEventMap['tool.generating'];
export type ToolStartPayload = GatewayEventMap['tool.start'];
export type ErrorPayload = GatewayEventMap['error'];
import type {
  BackgroundTask,
  SubagentSession,
  ToolCallExecution,
  WorkspaceMessage,
} from '../session/types.js';
import {
  $activeSliceSessionId,
  createInitialSessionSlice,
  getSessionSlice,
  patchSessionSlice,
  publishSessionSlice,
} from '../session/sessionSliceStore.js';
import {
  appendThinkingDelta,
  finishReasoningTurn,
  recordGatewaySessionUsage,
  startReasoningTurn,
  updateReasoningPhase,
} from '../tokens/tokenomicsStore.js';
import {
  getWorkspaceGatewayPort,
  workspaceConnectionStatusStore,
  mapConnectionState,
  type WorkspaceConnectionStatus,
} from './IWorkspaceGatewayPort.js';
import { getRendererGatewayClient } from './RendererGatewayClient.js';
import {
  rejectServerRequest,
  resolveApprovalServerRequest,
  serverRequestsStore,
} from './serverRequestsStore.js';
import type { RoomRulePatch } from './roomRules.js';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function formatError(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

// ============================================================================
// Bots Store (Real Gateway Data)
// ============================================================================

export const botsStore = atom<readonly BotSummary[]>([]);
export const botsLoadingStore = atom<boolean>(false);
export const botsErrorStore = atom<string | null>(null);

export async function loadBotsFromGateway(): Promise<void> {
  botsLoadingStore.set(true);
  botsErrorStore.set(null);

  try {
    const bots = await getWorkspaceGatewayPort().listAgents();
    botsStore.set(bots);
  } catch (error) {
    botsErrorStore.set(formatError(error, 'Failed to load bots'));
    console.error('[GatewayStores] Failed to load bots:', error);
  } finally {
    botsLoadingStore.set(false);
  }
}

// ============================================================================
// Sessions Store (Real Gateway Data)
// ============================================================================

export const gatewaySessionsStore = atom<readonly SessionSummary[]>([]);
export const gatewaySessionsLoadingStore = atom<boolean>(false);
export const gatewaySessionsErrorStore = atom<string | null>(null);

export async function loadSessionsFromGateway(): Promise<void> {
  gatewaySessionsLoadingStore.set(true);
  gatewaySessionsErrorStore.set(null);

  try {
    const sessions = await getWorkspaceGatewayPort().listSessions();
    gatewaySessionsStore.set(sessions);
  } catch (error) {
    gatewaySessionsErrorStore.set(formatError(error, 'Failed to load sessions'));
    console.error('[GatewayStores] Failed to load sessions:', error);
  } finally {
    gatewaySessionsLoadingStore.set(false);
  }
}

export async function createGatewaySession(title: string): Promise<string> {
  return getWorkspaceGatewayPort().createSession({ title, kind: 'chat' });
}

export async function sendMessageToGateway(
  sessionId: string,
  content: string,
): Promise<SessionSendResult> {
  return getWorkspaceGatewayPort().sendSessionMessage(sessionId, content);
}

export async function getSessionHistoryFromGateway(
  sessionId: string,
  limit?: number,
  beforeRowId?: string,
  afterRowId?: string,
): Promise<SessionHistoryResult> {
  return getWorkspaceGatewayPort().getSessionHistory(sessionId, {
    limit,
    beforeRowId,
    afterRowId,
  });
}

// ============================================================================
// Chat & Room Stores (Unified Transcript & Telemetry State)
// ============================================================================

export interface ChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant' | 'system' | 'tool';
  readonly content: string;
  readonly timestamp: number;
  readonly author?: string;
  readonly toolCalls?: readonly unknown[];
  readonly thoughts?: string;
  readonly interim?: boolean;
}

export const chatMessagesStore = atom<readonly ChatMessage[]>([]);
export const chatSessionIdStore = atom<string | null>(null);
export const chatStreamingStore = atom<boolean>(false);
export const activeGroupMembersStore = atom<readonly string[] | null>(null);
export const activeGroupIdStore = atom<string | null>(null);

export interface RoomMessage {
  readonly id: string;
  readonly turnId: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly timestamp: number;
  readonly author: string | null;
}

export interface RoomRoutingState {
  readonly groupId: string;
  readonly turnId: string;
  readonly policy: GroupRoutingPolicy;
  readonly reason: string;
  readonly recipients: readonly string[];
  readonly at: string;
  readonly assignments: readonly RoomAssignmentState[];
}

export interface RoomAssignmentState {
  readonly sessionId: string;
  readonly ok: boolean;
  readonly error?: string;
}

export interface RoomPartial {
  readonly turnId: string;
  readonly sessionId: string;
  readonly text: string;
}

export type RoomHistoryState = 'idle' | 'loading' | 'loaded' | 'error';

export const roomMessagesStore = atom<readonly RoomMessage[]>([]);
export const roomRoutingStore = atom<readonly RoomRoutingState[]>([]);
export const roomPartialsStore = atom<readonly RoomPartial[]>([]);
export const roomHistoryStateStore = atom<RoomHistoryState>('idle');
export const roomHistoryHasMoreStore = atom<boolean>(false);

export const sessionStatusUpdatesStore = atom<Readonly<Record<string, StatusUpdatePayload>>>({});
export const sessionSubagentsStore = atom<Readonly<Record<string, readonly SubagentSession[]>>>({});
export const sessionTasksStore = atom<Readonly<Record<string, readonly BackgroundTask[]>>>({});

export function closeRoomChatSession(): void {
  activeGroupIdStore.set(null);
  activeGroupMembersStore.set(null);
  roomMessagesStore.set([]);
  roomRoutingStore.set([]);
  roomPartialsStore.set([]);
  roomHistoryStateStore.set('idle');
  roomHistoryHasMoreStore.set(false);
}

export function openGroupChatSession(groupId: string, memberIds: readonly string[]): void {
  chatSessionIdStore.set(groupId);
  $activeSliceSessionId.set(groupId);
  activeGroupIdStore.set(groupId);
  activeGroupMembersStore.set([...memberIds]);
  chatMessagesStore.set([]);
  chatStreamingStore.set(false);
  roomMessagesStore.set([]);
  roomRoutingStore.set([]);
  roomPartialsStore.set([]);
  roomHistoryStateStore.set('loading');
  roomHistoryHasMoreStore.set(false);
  void loadRoomHistory(groupId);
}

function isRoomHistoryResult(value: RoomHistoryResult | void): value is RoomHistoryResult {
  return Boolean(value && typeof value === 'object' && Array.isArray(value.entries));
}

export async function loadRoomHistory(groupId: string): Promise<void> {
  roomHistoryStateStore.set('loading');
  try {
    const page = await getWorkspaceGatewayPort().loadRoomHistory(groupId);
    if (!isRoomHistoryResult(page)) {
      roomHistoryStateStore.set('loaded');
      return;
    }
    const current = roomMessagesStore.get();
    const known = new Set(current.map((item) => item.id));
    const fromHistory = page.entries
      .filter((entry) => !known.has(entry.id))
      .map((entry) => ({
        id: entry.id,
        turnId: entry.turnId,
        role: entry.role,
        content: entry.content,
        timestamp: Date.parse(entry.at) || Date.now(),
        author: entry.sessionId,
      }));
    roomMessagesStore.set(
      [...current, ...fromHistory].sort((left, right) => left.timestamp - right.timestamp),
    );
    roomHistoryStateStore.set('loaded');
    roomHistoryHasMoreStore.set(Boolean(page.hasMore));
  } catch (error) {
    roomHistoryStateStore.set('error');
    console.error('[GatewayStores] Failed to load the room history:', error);
  }
}

function appendMessage(message: ChatMessage): void {
  chatMessagesStore.set([...chatMessagesStore.get(), message]);
}

function upsertMessage(message: ChatMessage): void {
  const current = chatMessagesStore.get();
  const index = current.findIndex((item) => item.id === message.id);
  if (index === -1) {
    chatMessagesStore.set([...current, message]);
    return;
  }
  chatMessagesStore.set([...current.slice(0, index), message, ...current.slice(index + 1)]);
}

function removeMessageById(id: string): void {
  const current = chatMessagesStore.get();
  if (!current.some((item) => item.id === id)) return;
  chatMessagesStore.set(current.filter((item) => item.id !== id));
}

function toWorkspaceMessage(message: ChatMessage): WorkspaceMessage {
  return {
    id: message.id,
    role: message.role,
    content: message.content,
    timestamp: message.timestamp,
    ...(message.thoughts ? { thoughts: message.thoughts } : {}),
  };
}

function ensureSessionSlice(sessionId: string) {
  const existing = getSessionSlice(sessionId);
  if (existing) return existing;
  const created = createInitialSessionSlice(sessionId);
  publishSessionSlice(sessionId, created);
  return created;
}

function upsertSliceMessage(sessionId: string, message: WorkspaceMessage): void {
  const slice = ensureSessionSlice(sessionId);
  const existingIdx = slice.messages.findIndex((item) => item.id === message.id);
  const nextMessages =
    existingIdx === -1
      ? [...slice.messages, message]
      : [
          ...slice.messages.slice(0, existingIdx),
          message,
          ...slice.messages.slice(existingIdx + 1),
        ];
  patchSessionSlice(sessionId, { messages: nextMessages });
}

function removeSliceMessageById(sessionId: string, id: string): void {
  const slice = getSessionSlice(sessionId);
  if (!slice || !slice.messages.some((item) => item.id === id)) return;
  patchSessionSlice(sessionId, {
    messages: slice.messages.filter((item) => item.id !== id),
  });
}

function subscribeRoomEvents(
  client: NonNullable<ReturnType<typeof getRendererGatewayClient>>,
): (() => void)[] {
  return [
    client.on('room.routed', (payload) => {
      const event = payload as RoomRoutedEventPayload;
      if (event.groupId !== activeGroupIdStore.get()) return;
      const current = roomRoutingStore.get();
      if (current.some((item) => item.turnId === event.turnId)) return;
      roomRoutingStore.set([
        ...current,
        {
          groupId: event.groupId,
          turnId: event.turnId,
          policy: event.policy,
          reason: event.reason,
          recipients: [...event.recipients],
          at: event.at,
          assignments: [],
        },
      ]);
    }),

    client.on('room.assignment', (payload) => {
      const event = payload as RoomAssignmentEventPayload;
      const current = roomRoutingStore.get();
      const index = current.findIndex((item) => item.turnId === event.turnId);
      const existingTurn = current[index];
      if (!existingTurn || existingTurn.groupId !== event.groupId) return;
      const assignment: RoomAssignmentState = {
        sessionId: event.sessionId,
        ok: event.ok,
        ...(event.error === undefined ? {} : { error: event.error }),
      };
      roomRoutingStore.set([
        ...current.slice(0, index),
        {
          ...existingTurn,
          assignments: [
            ...existingTurn.assignments.filter((item) => item.sessionId !== event.sessionId),
            assignment,
          ],
        },
        ...current.slice(index + 1),
      ]);
    }),

    client.on('room.message', (payload) => {
      const event = payload as RoomMessageEventPayload;
      if (event.groupId !== activeGroupIdStore.get()) return;
      const current = roomMessagesStore.get();
      if (!current.some((item) => item.id === event.messageId)) {
        roomMessagesStore.set([
          ...current,
          {
            id: event.messageId,
            turnId: event.turnId,
            role: event.role,
            content: event.content,
            timestamp: Date.parse(event.at) || Date.now(),
            author: event.sessionId,
          },
        ]);
      }
      if (event.sessionId) {
        roomPartialsStore.set(
          roomPartialsStore.get().filter(
            (partial) =>
              !(partial.turnId === event.turnId && partial.sessionId === event.sessionId),
          ),
        );
      }
    }),

    client.on('room.message.delta', (payload) => {
      const event = payload as RoomMessageDeltaEventPayload;
      if (event.groupId !== activeGroupIdStore.get()) return;
      const delta = String(event.delta ?? '');
      if (!delta) return;
      const current = roomPartialsStore.get();
      const index = current.findIndex(
        (partial) => partial.turnId === event.turnId && partial.sessionId === event.sessionId,
      );
      const previous = index >= 0 ? (current[index]?.text ?? '') : '';
      const partial: RoomPartial = {
        turnId: event.turnId,
        sessionId: event.sessionId,
        text: event.accumulated || previous + delta,
      };
      roomPartialsStore.set(
        index >= 0
          ? [...current.slice(0, index), partial, ...current.slice(index + 1)]
          : [...current, partial],
      );
    }),
  ];
}

function subscribeMessageAndReasoningEvents(
  client: NonNullable<ReturnType<typeof getRendererGatewayClient>>,
  isRelevantSession: (sessionId: string) => boolean,
): (() => void)[] {
  const handleReasoningChunk = (payload: unknown): void => {
    const event = payload as { readonly sessionId: string; readonly text: string };
    if (!event?.sessionId) return;
    const slice = ensureSessionSlice(event.sessionId);
    const nextThinking = slice.thinking + (event.text ?? '');
    patchSessionSlice(event.sessionId, {
      thinking: nextThinking,
      busy: true,
    });
    if (event.sessionId === chatSessionIdStore.get()) {
      updateReasoningPhase('analyzing');
      appendThinkingDelta(event.text ?? '');
      const deltaId = `delta-${event.sessionId}`;
      const existing = chatMessagesStore.get().find((item) => item.id === deltaId);
      if (existing) {
        upsertMessage({ ...existing, thoughts: nextThinking });
      }
    }
  };

  return [
    client.on('message.start', (payload) => {
      const event = asRecord(payload);
      const sessionId = typeof event.sessionId === 'string' ? event.sessionId : chatSessionIdStore.get();
      if (!sessionId) return;
      ensureSessionSlice(sessionId);
      patchSessionSlice(sessionId, {
        busy: true,
        awaitingResponse: true,
        thinking: '',
        turnStartedAt: Date.now(),
      });
      if (sessionId === chatSessionIdStore.get()) {
        chatStreamingStore.set(true);
        startReasoningTurn(`turn-${Date.now()}`, sessionId);
      }
    }),

    client.on('message.interim', (payload) => {
      const event = payload as MessageInterimPayload;
      if (!event?.sessionId) return;
      const interimId = `interim-${event.sessionId}`;
      const interimMsg: WorkspaceMessage = {
        id: interimId,
        role: 'assistant',
        content: event.text,
        timestamp: Date.now(),
      };
      upsertSliceMessage(event.sessionId, interimMsg);
      if (isRelevantSession(event.sessionId)) {
        upsertMessage({
          id: interimId,
          role: 'assistant',
          content: event.text,
          timestamp: interimMsg.timestamp,
          author: event.sessionId,
          interim: true,
        });
      }
    }),

    client.on('message.delta', (payload) => {
      const event = payload as { readonly text: string; readonly sessionId: string; readonly rowId?: string };
      if (!event?.sessionId) return;
      const rowId = event.rowId ?? `delta-${event.sessionId}`;
      const slice = ensureSessionSlice(event.sessionId);
      const existingSliceMsg = slice.messages.find((item) => item.id === rowId);
      const updatedText = (existingSliceMsg?.content ?? '') + (event.text ?? '');
      upsertSliceMessage(event.sessionId, {
        id: rowId,
        role: 'assistant',
        content: updatedText,
        timestamp: existingSliceMsg?.timestamp ?? Date.now(),
      });
      patchSessionSlice(event.sessionId, { busy: true, awaitingResponse: false });

      if (!isRelevantSession(event.sessionId)) return;
      updateReasoningPhase('synthesizing');
      const existingChatMsg = chatMessagesStore.get().find((item) => item.id === rowId);
      if (existingChatMsg) {
        upsertMessage({ ...existingChatMsg, content: existingChatMsg.content + event.text });
        return;
      }
      appendMessage({
        id: rowId,
        role: 'assistant',
        content: event.text,
        timestamp: Date.now(),
        author: event.sessionId,
      });
    }),

    client.on('message.complete', (payload) => {
      const event = payload as MessageCompletePayload;
      if (!event?.sessionId) return;
      const role = event.role ?? 'assistant';
      const deltaId = `delta-${event.sessionId}`;
      const interimId = `interim-${event.sessionId}`;

      if (role === 'assistant') {
        if (event.rowId !== deltaId) removeSliceMessageById(event.sessionId, deltaId);
        removeSliceMessageById(event.sessionId, interimId);
      }

      const slice = ensureSessionSlice(event.sessionId);
      const finalMsg: WorkspaceMessage = {
        id: event.rowId,
        role,
        content: event.text,
        timestamp: Date.now(),
        ...(slice.thinking ? { thoughts: slice.thinking } : {}),
      };
      upsertSliceMessage(event.sessionId, finalMsg);
      patchSessionSlice(event.sessionId, {
        busy: role === 'assistant' ? false : slice.busy,
        awaitingResponse: role === 'assistant' ? false : slice.awaitingResponse,
        ...(event.usage ? { usage: event.usage } : {}),
      });

      if (event.usage) {
        recordGatewaySessionUsage({
          sessionId: event.sessionId,
          model: slice.model || 'default',
          inputTokens: event.usage.inputTokens,
          outputTokens: event.usage.outputTokens,
          totalTokens: event.usage.totalTokens,
          estimatedCostUsd: event.usage.estimatedCostUsd,
        });
      } else if (role === 'assistant' && event.sessionId === chatSessionIdStore.get()) {
        finishReasoningTurn();
      }

      if (!isRelevantSession(event.sessionId)) return;
      if (role === 'assistant') {
        if (event.rowId !== deltaId) removeMessageById(deltaId);
        removeMessageById(interimId);
        chatStreamingStore.set(false);
      }
      upsertMessage({
        id: event.rowId,
        role,
        content: event.text,
        timestamp: finalMsg.timestamp,
        author: event.sessionId,
        toolCalls: undefined,
        thoughts: slice.thinking || undefined,
      });
    }),

    client.on('reasoning.delta', handleReasoningChunk),
    client.on('reasoning.available', handleReasoningChunk),

    client.on('session.title', (payload) => {
      const event = payload as SessionTitlePayload;
      if (!event?.sessionId) return;
      ensureSessionSlice(event.sessionId);
      patchSessionSlice(event.sessionId, { title: event.title });
      gatewaySessionsStore.set(
        gatewaySessionsStore.get().map((session) =>
          session.id === event.sessionId ? { ...session, title: event.title } : session,
        ),
      );
    }),
  ];
}

function mapSubagentStatus(
  eventName: string,
  data: Record<string, unknown>,
): SubagentSession['status'] {
  if (eventName === 'subagent.complete') {
    return data.failed === true || data.error ? 'failed' : 'completed';
  }
  if (eventName === 'subagent.spawn_requested') return 'spawning';
  return 'running';
}

function subscribeToolAndTelemetryEvents(
  client: NonNullable<ReturnType<typeof getRendererGatewayClient>>,
): (() => void)[] {
  const handleSubagentEvent = (eventName: string, payload: unknown): void => {
    const event = payload as SubagentEventPayload;
    if (!event?.sessionId || !event.subagentId) return;
    const data = asRecord(event.data);
    const slice = ensureSessionSlice(event.sessionId);
    const nextItem: SubagentSession = {
      id: event.subagentId,
      parentSessionId: event.sessionId,
      name: event.name,
      role: typeof data.role === 'string' ? data.role : 'subagent',
      branchName: typeof data.branchName === 'string' ? data.branchName : undefined,
      worktreePath: typeof data.worktreePath === 'string' ? data.worktreePath : undefined,
      status: mapSubagentStatus(eventName, data),
      unreadCount: 0,
    };
    const nextList = [
      ...slice.subagents.filter((item) => item.id !== event.subagentId),
      nextItem,
    ];
    patchSessionSlice(event.sessionId, { subagents: nextList });
    sessionSubagentsStore.set({
      ...sessionSubagentsStore.get(),
      [event.sessionId]: nextList,
    });
  };

  return [
    client.on('tool.start', (payload) => {
      const event = payload as ToolStartPayload;
      if (!event?.sessionId) return;
      const slice = ensureSessionSlice(event.sessionId);
      const nextTool: ToolCallExecution = {
        id: event.callId,
        toolName: event.name,
        args: event.args ?? {},
        status: 'running',
      };
      patchSessionSlice(event.sessionId, {
        toolCalls: [...slice.toolCalls.filter((t) => t.id !== event.callId), nextTool],
      });
      if (event.sessionId === chatSessionIdStore.get()) {
        updateReasoningPhase('executing');
        upsertMessage({ id: event.callId, role: 'tool', content: event.name, timestamp: Date.now() });
      }
    }),

    client.on('tool.generating', (payload) => {
      const event = payload as ToolGeneratingPayload;
      if (!event?.sessionId) return;
      const slice = ensureSessionSlice(event.sessionId);
      const updated = slice.toolCalls.map((tool) =>
        tool.id === event.callId
          ? { ...tool, status: 'running' as const, args: { ...tool.args, ...(event.argsDelta ?? {}) } }
          : tool,
      );
      patchSessionSlice(event.sessionId, { toolCalls: updated });
      if (event.sessionId === chatSessionIdStore.get()) {
        updateReasoningPhase('executing');
      }
    }),

    client.on('tool.complete', (payload) => {
      const event = payload as ToolCompletePayload;
      if (!event?.sessionId) return;
      const slice = ensureSessionSlice(event.sessionId);
      const summary = event.summary ?? JSON.stringify(event.result);
      const hasExisting = slice.toolCalls.some((tool) => tool.id === event.callId);
      const nextCalls: readonly ToolCallExecution[] = hasExisting
        ? slice.toolCalls.map((tool) =>
            tool.id === event.callId
              ? { ...tool, status: 'success', result: summary }
              : tool,
          )
        : [
            ...slice.toolCalls,
            {
              id: event.callId,
              toolName: event.name,
              args: {},
              status: 'success',
              result: summary,
            },
          ];
      patchSessionSlice(event.sessionId, { toolCalls: nextCalls });
      if (event.sessionId === chatSessionIdStore.get()) {
        upsertMessage({
          id: event.callId,
          role: 'tool',
          content: summary,
          timestamp: Date.now(),
        });
      }
    }),

    client.on('session.usage', (payload) => {
      const event = payload as SessionUsagePayload;
      if (!event?.sessionId) return;
      const slice = ensureSessionSlice(event.sessionId);
      patchSessionSlice(event.sessionId, {
        usage: {
          inputTokens: event.inputTokens,
          outputTokens: event.outputTokens,
          totalTokens: event.totalTokens,
          estimatedCostUsd: event.estimatedCostUsd,
        },
      });
      recordGatewaySessionUsage({
        sessionId: event.sessionId,
        model: slice.model || 'default',
        inputTokens: event.inputTokens,
        outputTokens: event.outputTokens,
        totalTokens: event.totalTokens,
        estimatedCostUsd: event.estimatedCostUsd,
      });
    }),

    client.on('subagent.start', (p) => handleSubagentEvent('subagent.start', p)),
    client.on('subagent.progress', (p) => handleSubagentEvent('subagent.progress', p)),
    client.on('subagent.thinking', (p) => handleSubagentEvent('subagent.thinking', p)),
    client.on('subagent.tool', (p) => handleSubagentEvent('subagent.tool', p)),
    client.on('subagent.spawn_requested', (p) => handleSubagentEvent('subagent.spawn_requested', p)),
    client.on('subagent.complete', (p) => handleSubagentEvent('subagent.complete', p)),

    client.on('task.update', (payload) => {
      const event = payload as { readonly sessionId: string; readonly task: unknown };
      if (!event?.sessionId) return;
      const taskRecord = asRecord(event.task);
      const id = typeof taskRecord.id === 'string' ? taskRecord.id : `task-${Date.now()}`;
      const rawStatus = taskRecord.status;
      const status: BackgroundTask['status'] =
        rawStatus === 'completed' || rawStatus === 'failed' ? rawStatus : 'running';
      const rawType = taskRecord.type;
      const type: BackgroundTask['type'] =
        rawType === 'subagent' || rawType === 'watch' || rawType === 'build' ? rawType : 'command';
      const task: BackgroundTask = {
        id,
        title: typeof taskRecord.title === 'string' ? taskRecord.title : 'Task',
        type,
        startedAt: typeof taskRecord.startedAt === 'number' ? taskRecord.startedAt : Date.now(),
        status,
        logs: Array.isArray(taskRecord.logs)
          ? taskRecord.logs.filter((entry): entry is string => typeof entry === 'string')
          : undefined,
      };
      const slice = ensureSessionSlice(event.sessionId);
      const nextTasks = [...slice.activeTasks.filter((item) => item.id !== task.id), task];
      patchSessionSlice(event.sessionId, { activeTasks: nextTasks });
      sessionTasksStore.set({
        ...sessionTasksStore.get(),
        [event.sessionId]: nextTasks,
      });
    }),

    client.on('status.update', (payload) => {
      const event = payload as StatusUpdatePayload;
      if (!event?.sessionId) return;
      ensureSessionSlice(event.sessionId);
      patchSessionSlice(event.sessionId, { statusMessage: event.message });
      sessionStatusUpdatesStore.set({
        ...sessionStatusUpdatesStore.get(),
        [event.sessionId]: event,
      });
    }),

    client.on('session.info', (payload) => {
      const event = payload as SessionLiveInfo;
      if (!event?.sessionId) return;
      ensureSessionSlice(event.sessionId);
      patchSessionSlice(event.sessionId, {
        title: event.title,
        model: event.model ?? '',
        busy: event.status === 'streaming' || event.status === 'active',
      });
    }),

    client.on('session.snapshot', (payload) => {
      const event = payload as {
        readonly sessionId: string;
        readonly state?: { readonly snapshot?: { readonly messages?: readonly unknown[] } };
        readonly snapshot?: { readonly messages?: readonly unknown[] };
      };
      if (!event?.sessionId) return;
      const messages = event.snapshot?.messages ?? event.state?.snapshot?.messages;
      if (!Array.isArray(messages)) return;

      const hydrated: ChatMessage[] = messages.map((row) => {
        const message = asRecord(row);
        const rawRole = message.role;
        const role =
          rawRole === 'user' || rawRole === 'tool' || rawRole === 'system' ? rawRole : 'assistant';
        const createdAt = typeof message.createdAt === 'string' ? message.createdAt : undefined;
        return {
          id: String(message.id ?? ''),
          role,
          content: String(message.content ?? ''),
          timestamp: createdAt ? Date.parse(createdAt) || Date.now() : Date.now(),
        };
      });

      const slice = ensureSessionSlice(event.sessionId);
      publishSessionSlice(event.sessionId, {
        ...slice,
        messages: hydrated.map(toWorkspaceMessage),
      });

      if (event.sessionId === chatSessionIdStore.get()) {
        chatMessagesStore.set(hydrated);
      }
    }),

    client.on('permission.request', (payload) => {
      const event = payload as { readonly sessionId?: string };
      if (event.sessionId && event.sessionId !== chatSessionIdStore.get()) return;
      void loadApprovalsFromGateway(event.sessionId);
    }),

    client.on('request.cancel', (payload) => {
      const event = payload as RequestCancelPayload;
      if (!event?.requestId) return;
      rejectServerRequest(event.requestId, event.reason ?? 'Request cancelled');
    }),

    client.on('error', (payload) => {
      const event = payload as ErrorPayload;
      if (!event?.sessionId) return;
      ensureSessionSlice(event.sessionId);
      patchSessionSlice(event.sessionId, {
        statusMessage: event.message,
        ...(event.recoverable ? {} : { busy: false, awaitingResponse: false }),
      });
      if (!event.recoverable && event.sessionId === chatSessionIdStore.get()) {
        chatStreamingStore.set(false);
      }
    }),
  ];
}

/** Subscribes all live gateway chat, room, reasoning, tool, usage, subagent, task, and status events. */
export function setupChatEventHandlers(): () => void {
  const client = getRendererGatewayClient();
  if (!client) {
    console.warn('[GatewayStores] No gateway client for chat events');
    return () => {};
  }

  const isRelevantSession = (sessionId: string): boolean => {
    if (sessionId === chatSessionIdStore.get()) return true;
    const members = activeGroupMembersStore.get();
    return members !== null && members.includes(sessionId);
  };

  const unsubscribers = [
    ...subscribeRoomEvents(client),
    ...subscribeMessageAndReasoningEvents(client, isRelevantSession),
    ...subscribeToolAndTelemetryEvents(client),
  ];

  return () => {
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}

export function openChatSession(sessionId: string): void {
  chatSessionIdStore.set(sessionId);
  $activeSliceSessionId.set(sessionId);
  activeGroupIdStore.set(null);
  activeGroupMembersStore.set(null);
  chatMessagesStore.set([]);
  chatStreamingStore.set(false);
  roomMessagesStore.set([]);
  roomRoutingStore.set([]);

  const slice = getSessionSlice(sessionId);
  if (slice) {
    chatMessagesStore.set(
      slice.messages.map((item) => ({
        id: item.id,
        role: item.role,
        content: item.content,
        timestamp: item.timestamp,
        thoughts: item.thoughts,
      })),
    );
  }

  void getWorkspaceGatewayPort()
    .subscribeSession(sessionId)
    .catch((error: unknown) => {
      console.error('[GatewayStores] Failed to activate session:', error);
    });
}

export function closeChatSession(): void {
  chatSessionIdStore.set(null);
  $activeSliceSessionId.set(null);
  activeGroupIdStore.set(null);
  activeGroupMembersStore.set(null);
  chatMessagesStore.set([]);
  chatStreamingStore.set(false);
  roomMessagesStore.set([]);
  roomRoutingStore.set([]);
}

// ============================================================================
// Groups Store (Real Gateway Session Groups)
// ============================================================================

export const gatewayGroupsStore = atom<readonly BotGroupSummary[]>([]);
export const groupsLoadingStore = atom<boolean>(false);
export const groupsLoadedStore = atom<boolean>(false);
export const groupsErrorStore = atom<string | null>(null);

export async function loadGroupsFromGateway(): Promise<void> {
  groupsLoadingStore.set(true);
  groupsErrorStore.set(null);
  try {
    const groups = await getWorkspaceGatewayPort().listGroups();
    gatewayGroupsStore.set(groups);
    groupsLoadedStore.set(true);
  } catch (error) {
    groupsErrorStore.set(formatError(error, 'Failed to load groups'));
    console.error('[GatewayStores] Failed to load groups:', error);
  } finally {
    groupsLoadingStore.set(false);
  }
}

export async function createGatewayGroup(
  name: string,
  memberIds: readonly string[],
  routing: GroupRoutingPolicy = 'everyone',
): Promise<BotGroupSummary> {
  const mapped = await getWorkspaceGatewayPort().createGroup({ name, memberIds, routing });
  gatewayGroupsStore.set([...gatewayGroupsStore.get(), mapped]);
  return mapped;
}

export async function updateGatewayGroupRules(
  groupId: string,
  patch: RoomRulePatch,
): Promise<BotGroupSummary> {
  const mapped = await getWorkspaceGatewayPort().updateGroupRules(groupId, patch);
  gatewayGroupsStore.set(
    gatewayGroupsStore.get().map((item) => (item.id === mapped.id ? mapped : item)),
  );
  return mapped;
}

export async function sendRoomMessageToGateway(
  groupId: string,
  content: string,
): Promise<RoomSendResult> {
  return getWorkspaceGatewayPort().sendRoomMessage(groupId, content);
}

export function sendChatMessage(
  content: string,
): Promise<SessionSendResult | RoomSendResult | readonly SessionSendResult[]> {
  const sessionId = chatSessionIdStore.get();
  if (!sessionId) {
    throw new Error('No active chat session');
  }
  chatStreamingStore.set(true);

  const groupId = activeGroupIdStore.get();
  if (groupId) {
    return sendRoomMessageToGateway(groupId, content);
  }

  return sendMessageToGateway(sessionId, content);
}

// ============================================================================
// Approvals Store (Unified RPC Approvals + Server Request Approvals)
// ============================================================================

export const approvalsStore = atom<readonly Record<string, unknown>[]>([]);
export const approvalsLoadingStore = atom<boolean>(false);
export const approvalsErrorStore = atom<string | null>(null);

function serverRequestToApprovalRecord(
  request: ReturnType<typeof serverRequestsStore.get>[number],
): Record<string, unknown> | null {
  if (request.kind !== 'approval') return null;
  const raw = asRecord(request.rawParams);
  const nestedApproval = asRecord(raw.approval);
  return {
    id: typeof nestedApproval.id === 'string' ? nestedApproval.id : request.id,
    requestId: request.id,
    sessionId: request.sessionId,
    title: request.title,
    description: request.description,
    toolName: request.toolName,
    command: request.command,
    riskLevel: request.riskLevel,
    scopeOptions: request.scopeOptions,
    defaultScope: request.defaultScope,
    source: 'server-request',
  };
}

function mergeApprovalsWithServerRequests(
  gatewayPending: readonly Record<string, unknown>[],
): readonly Record<string, unknown>[] {
  const fromRequests = serverRequestsStore
    .get()
    .map(serverRequestToApprovalRecord)
    .filter((entry): entry is Record<string, unknown> => entry !== null);

  if (fromRequests.length === 0) return gatewayPending;
  const seenIds = new Set(gatewayPending.map((item) => String(item.id ?? item.requestId ?? '')));
  const uniqueRequests = fromRequests.filter(
    (entry) => !seenIds.has(String(entry.id ?? entry.requestId ?? '')),
  );
  return [...uniqueRequests, ...gatewayPending];
}

export async function loadApprovalsFromGateway(sessionId?: string): Promise<void> {
  approvalsLoadingStore.set(true);
  approvalsErrorStore.set(null);
  try {
    const pending = await getWorkspaceGatewayPort().listApprovals(
      sessionId ?? chatSessionIdStore.get() ?? undefined,
    );
    approvalsStore.set(mergeApprovalsWithServerRequests(pending));
  } catch (error) {
    approvalsErrorStore.set(formatError(error, 'Failed to load approvals'));
    approvalsStore.set(mergeApprovalsWithServerRequests([]));
    console.error('[GatewayStores] Failed to load approvals:', error);
  } finally {
    approvalsLoadingStore.set(false);
  }
}

export async function resolveGatewayApproval(
  approvalId: string,
  decision: 'approve' | 'reject',
  sessionId?: string,
): Promise<void> {
  const matchingServerReq = serverRequestsStore.get().find((item) => {
    if (item.kind !== 'approval') return false;
    if (item.id === approvalId) return true;
    const raw = asRecord(item.rawParams);
    const nested = asRecord(raw.approval);
    return nested.id === approvalId;
  });

  if (matchingServerReq) {
    resolveApprovalServerRequest(matchingServerReq.id, {
      choice: decision === 'approve' ? 'allow' : 'deny',
    });
    approvalsStore.set(
      approvalsStore.get().filter(
        (item) => item.id !== approvalId && item.requestId !== matchingServerReq.id,
      ),
    );
    return;
  }

  await getWorkspaceGatewayPort().resolveApproval({
    approvalId,
    decision,
    sessionId: sessionId ?? chatSessionIdStore.get() ?? undefined,
  });
  await loadApprovalsFromGateway(sessionId);
}

// ============================================================================
// Connection Status Store
// ============================================================================

export const gatewayConnectionStateStore = atom<ConnectionState>('disconnected');

/** Synchronizes raw transport state to both connection stores. */
export function syncGatewayConnectionState(state: ConnectionState): WorkspaceConnectionStatus {
  gatewayConnectionStateStore.set(state);
  const mapped = mapConnectionState(state);
  workspaceConnectionStatusStore.set(mapped);
  return mapped;
}

export function setupConnectionStatusHandlers(): () => void {
  const client = getRendererGatewayClient();
  if (!client) return () => {};

  const unsubReady = client.on('gateway.ready', () => {
    syncGatewayConnectionState(client.state);
  });

  const unsubServerRequests = serverRequestsStore.subscribe(() => {
    const gatewayItems = approvalsStore
      .get()
      .filter((item) => item.source !== 'server-request');
    approvalsStore.set(mergeApprovalsWithServerRequests(gatewayItems));
  });

  return () => {
    unsubReady();
    unsubServerRequests();
  };
}
