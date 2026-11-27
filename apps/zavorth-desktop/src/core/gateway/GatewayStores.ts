// Gateway-Backed Stores
// Replaces mock stores with real gateway data.

import { atom } from 'nanostores';
import type { BotSummary, BotIsolationMode, BotGroupSummary } from '@zavorth/ui';
import type {
  GatewayLifecycleSnapshot,
  StatusStackItem,
} from '@zavorth/core';
import type {
  ClientId,
  ConversationTarget,
  GatewayClient,
  GatewayEventMap,
  AgentSummary,
  SessionSummary,
  SessionHistoryResult,
  GroupSummary,
  GroupId,
  GroupRoutingPolicy,
  RowId,
  SessionId,
  SessionSendResult,
  RoomSendResult,
  RoomMember,
} from '@zavorth/gateway-client-core';

import { getRendererGatewayClient } from './RendererGatewayClient.js';
import { notifyTurnCompleted } from '../notifications/NativeNotificationsBus';
import {
  applyGatewayLifecycle,
  setStatusStackGroups,
  updateStatusStackGroup,
  resetSessionTelemetryAndLifecycle,
  compactionNoticeStore,
} from '../shell/LayoutBus.js';
import {
  activeGroupIdStore,
  activeGroupMembersStore,
  chatSessionIdStore,
  clearConversationSelection,
  selectedConversationStore,
  selectDirectConversation,
  selectRoomConversation,
} from '../conversation/ConversationStore.js';
import { conversationMessageId } from '../conversation/ConversationRecordFactory.js';
import {
  loadOlderConversationHistory,
  recordConversationHistoryPage,
} from '../conversation/ConversationHistoryStore.js';
import {
  loadGatewayMessagePage,
  messageFromPersistence,
  queueGatewayGroupPersistence,
  queueGatewayMessagePersistence,
  queueGatewaySnapshotPersistence,
} from '../conversation/GatewayConversationPersistence.js';

export { activeGroupIdStore, activeGroupMembersStore, chatSessionIdStore };

// ============================================================================
// Type Mappings (Gateway Protocol -> UI)
// ============================================================================

// Personas carry no composition class on the wire — the registry owns the
// role, the model preference and the isolation mode. The sidebar still needs
// a display class, so a real persona renders as a specialist.
function mapIsolationMode(mode: string): BotIsolationMode {
  switch (mode) {
    case 'temp-worktree':
    case 'docker':
    case 'wsl':
    case 'external-sandbox':
      return mode;
    default:
      return 'direct';
  }
}

// ============================================================================
// Bots Store (Real Gateway Data)
// ============================================================================

export const botsStore = atom<readonly BotSummary[]>([]);
export const botsLoadingStore = atom<boolean>(false);
export const botsErrorStore = atom<string | null>(null);

let gatewayProfileScopeVersion = 0;
let botsLoadVersion = 0;
let sessionsLoadVersion = 0;
let groupsLoadVersion = 0;
let approvalsLoadVersion = 0;

function mapAgentToBot(agent: AgentSummary): BotSummary {
  return {
    id: agent.id,
    name: agent.name,
    role: agent.role,
    avatar: 'sparkles',
    composition: 'specialist',
    isolationMode: mapIsolationMode(agent.isolationMode),
    presence: 'idle',
    modelPreference: agent.modelProfile ?? undefined,
    allowedTools: undefined,
    mandate: undefined,
    look: 'face',
    shape: 'diamond',
    group: undefined,
  };
}

export async function loadBotsFromGateway(): Promise<void> {
  const scopeVersion = gatewayProfileScopeVersion;
  const loadVersion = ++botsLoadVersion;
  const isCurrent = () => scopeVersion === gatewayProfileScopeVersion && loadVersion === botsLoadVersion;
  botsLoadingStore.set(true);
  botsErrorStore.set(null);

  try {
    const client = getRendererGatewayClient();
    if (!client) {
      throw new Error('Gateway client not initialized');
    }

    const result = await client.listAgents({});
    if (!isCurrent()) return;
    botsStore.set(Array.isArray(result?.agents) ? result.agents.map(mapAgentToBot) : []);
  } catch (error) {
    if (isCurrent()) {
      botsErrorStore.set(error instanceof Error ? error.message : 'Failed to load bots');
    }
    console.error('[GatewayStores] Failed to load bots:', error);
  } finally {
    if (isCurrent()) botsLoadingStore.set(false);
  }
}

// ============================================================================
// Sessions Store (Real Gateway Data)
// ============================================================================

export const gatewaySessionsStore = atom<readonly SessionSummary[]>([]);
export const gatewaySessionsLoadingStore = atom<boolean>(false);
export const gatewaySessionsErrorStore = atom<string | null>(null);

export async function loadSessionsFromGateway(): Promise<void> {
  const scopeVersion = gatewayProfileScopeVersion;
  const loadVersion = ++sessionsLoadVersion;
  const isCurrent = () => scopeVersion === gatewayProfileScopeVersion && loadVersion === sessionsLoadVersion;
  gatewaySessionsLoadingStore.set(true);
  gatewaySessionsErrorStore.set(null);

  try {
    const client = getRendererGatewayClient();
    if (!client) {
      throw new Error('Gateway client not initialized');
    }

    const result = await client.listSessions({});
    if (!isCurrent()) return;
    gatewaySessionsStore.set(Array.isArray(result?.sessions) ? result.sessions : []);
  } catch (error) {
    if (isCurrent()) {
      gatewaySessionsErrorStore.set(error instanceof Error ? error.message : 'Failed to load sessions');
    }
    console.error('[GatewayStores] Failed to load sessions:', error);
  } finally {
    if (isCurrent()) gatewaySessionsLoadingStore.set(false);
  }
}

export async function createGatewaySession(title: string): Promise<string> {
  const client = getRendererGatewayClient();
  if (!client) {
    throw new Error('Gateway client not initialized');
  }

  const result = await client.createSession({ title, kind: 'chat' });
  return result.sessionId;
}

export async function sendMessageToGateway(
  sessionId: string,
  content: string,
  clientId?: ClientId,
  attachments?: readonly Record<string, unknown>[],
): Promise<SessionSendResult> {
  const client = getRendererGatewayClient();
  if (!client) {
    throw new Error('Gateway client not initialized');
  }

  return client.sendMessage({
    sessionId: sessionId as SessionId,
    message: content,
    ...(clientId ? { clientId } : {}),
    ...(attachments?.length ? { attachments } : {}),
  });
}

export async function getSessionHistoryFromGateway(
  sessionId: string,
  limit?: number,
  beforeRowId?: string,
  afterRowId?: string
): Promise<SessionHistoryResult> {
  const client = getRendererGatewayClient();
  if (!client) {
    throw new Error('Gateway client not initialized');
  }

  return client.getSessionHistory({
    sessionId: sessionId as SessionId,
    limit,
    beforeRowId: beforeRowId as RowId | undefined,
    afterRowId: afterRowId as RowId | undefined,
  });
}

// ============================================================================
// Chat Store (Real Gateway Events)
// ============================================================================

export interface ChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant' | 'system' | 'tool';
  readonly content: string;
  readonly timestamp: number;
  /** Session that produced the row in a multi-bot room (member id). */
  readonly author?: string;
  readonly toolCalls?: readonly unknown[];
  readonly thoughts?: string;
}

export const chatMessagesStore = atom<readonly ChatMessage[]>([]);
export const chatStreamingStore = atom<boolean>(false);

export interface SessionUsageTelemetry {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly estimatedCostUsd: number | null;
  readonly tokensPerSecond: number | null;
  readonly cacheHitRate: number | null;
}

export const sessionUsageTelemetryStore = atom<SessionUsageTelemetry | null>(null);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

let lastUsageTimestampMs: number | null = null;
const activeSubagentItems = new Map<string, StatusStackItem>();
const activeTaskItems = new Map<string, StatusStackItem>();

function clearActiveSessionTelemetry(): void {
  activeSubagentItems.clear();
  activeTaskItems.clear();
  sessionUsageTelemetryStore.set(null);
  lastUsageTimestampMs = null;
  resetSessionTelemetryAndLifecycle();
}

function subscribeSessionOnClient(client: GatewayClient, sessionId: string): void {
  void client.subscribeSession({ sessionId: sessionId as SessionId, replayMode: 'full' }).catch((error: unknown) => {
    console.error('[GatewayStores] Failed to activate session:', error);
  });
}
/**
 * Opens a group room without inventing a room session.
 *
 * A group id addresses the room; its member session ids address the agents.
 * The room therefore has no `chatSessionId`, and the transcript remains empty
 * until the gateway supplies rows for the active room or one of its members.
 */
export function openGroupChatSession(groupId: string, memberIds: readonly string[]): void {
  const target = selectRoomConversation({ id: groupId, memberSessionIds: memberIds });
  chatMessagesStore.set([]);
  chatStreamingStore.set(false);
  clearActiveSessionTelemetry();
  restorePersistedTranscript(target);

  const client = getRendererGatewayClient();
  if (client?.state === 'connected') {
    for (const memberSessionId of memberIds) {
      subscribeSessionOnClient(client, memberSessionId);
    }
  }
}

let transcriptRevision = 0;

function appendMessage(message: ChatMessage, clientId?: ClientId): void {
  transcriptRevision += 1;
  chatMessagesStore.set([...chatMessagesStore.get(), message]);
  const target = selectedConversationStore.get();
  if (target) void queueGatewayMessagePersistence(target, message, clientId);
}

/** Inserts or replaces a transcript row by its gateway id. */
function upsertMessage(message: ChatMessage): void {
  transcriptRevision += 1;
  const current = chatMessagesStore.get();
  const index = current.findIndex((item) => item.id === message.id);
  if (index === -1) {
    chatMessagesStore.set([...current, message]);
  } else {
    chatMessagesStore.set([...current.slice(0, index), message, ...current.slice(index + 1)]);
  }
  const target = selectedConversationStore.get();
  if (target) void queueGatewayMessagePersistence(target, message);
}

function restorePersistedTranscript(target: NonNullable<ReturnType<typeof selectedConversationStore.get>>): void {
  const revision = ++transcriptRevision;
  void loadGatewayMessagePage(target).then((page) => {
    if (revision !== transcriptRevision || !isSameConversation(selectedConversationStore.get(), target)) return;
    recordConversationHistoryPage(target, page);
    chatMessagesStore.set(page.messages.map(messageFromPersistence));
    transcriptRevision += 1;
  }).catch((error: unknown) => {
    console.error(`[GatewayStores] Failed to restore conversation "${target.id}":`, error);
  });
}

export async function loadOlderGatewayMessages(target: ConversationTarget): Promise<void> {
  const page = await loadOlderConversationHistory(target);
  if (!page || !isSameConversation(selectedConversationStore.get(), target)) return;
  const current = chatMessagesStore.get();
  const existingIds = new Set(current.map((message) => message.id));
  const older = page.messages
    .map(messageFromPersistence)
    .filter((message) => !existingIds.has(message.id));
  chatMessagesStore.set([...older, ...current]);
  transcriptRevision += 1;
}

function isSameConversation(
  left: ReturnType<typeof selectedConversationStore.get>,
  right: ReturnType<typeof selectedConversationStore.get>,
): boolean {
  if (!left || !right) return false;
  return left.id === right.id && left.orgId === right.orgId;
}

let activeChatHandlersCleanup: (() => void) | null = null;

export function setupChatEventHandlers(): () => void {
  activeChatHandlersCleanup?.();
  activeChatHandlersCleanup = null;

  const client = getRendererGatewayClient();
  if (!client) {
    console.warn('[GatewayStores] No gateway client for chat events');
    return () => {};
  }

  const unsubscribers: (() => void)[] = [];

  /** A row belongs to the open conversation or to a member of the open group room. */
  const isRelevantSession = (sessionId: string): boolean => {
    if (sessionId === chatSessionIdStore.get()) return true;
    const members = activeGroupMembersStore.get();
    return members !== null && members.some((memberId) => memberId === sessionId);
  };

  // Handle incoming message deltas
  unsubscribers.push(
    client.on('message.delta', (payload) => {
      const event = payload as { text: string; sessionId: string; rowId?: string };
      if (!isRelevantSession(event.sessionId)) return;

      const rowId = event.rowId ?? `delta-${event.sessionId}`;
      const current = chatMessagesStore.get();
      const existing = current.find((item) => item.id === rowId);
      if (existing) {
        upsertMessage({ ...existing, content: existing.content + event.text });
        return;
      }
      appendMessage({ id: rowId, role: 'assistant', content: event.text, timestamp: Date.now(), author: event.sessionId });
    })
  );

  // Handle message complete (the control socket repeats the full content per id)
  unsubscribers.push(
    client.on('message.complete', (payload) => {
      const event = payload as {
        sessionId: string;
        rowId: string;
        text: string;
        role?: 'user' | 'assistant' | 'system';
        usage?: { inputTokens: number; outputTokens: number; totalTokens: number; estimatedCostUsd?: number };
        outcome: 'success' | 'error' | 'interrupted' | 'stopped';
      };
      if (!isRelevantSession(event.sessionId)) return;

      upsertMessage({
        id: event.rowId,
        role: event.role ?? 'assistant',
        content: event.text,
        timestamp: Date.now(),
        author: event.sessionId,
        toolCalls: undefined,
        thoughts: undefined,
      });
      void notifyTurnCompleted(event, chatSessionIdStore.get() ?? '');
      if ((event.role ?? 'assistant') === 'assistant') {
        chatStreamingStore.set(false);
      }
    })
  );

  // Handle message start
  unsubscribers.push(
    client.on('message.start', (payload) => {
      const event = payload as { sessionId: string };
      if (!isRelevantSession(event.sessionId)) return;
      chatStreamingStore.set(true);
    })
  );

  // Handle tool events (one row per tool call, updated in place)
  unsubscribers.push(
    client.on('tool.start', (payload) => {
      const event = payload as { sessionId: string; callId: string; name: string; args: Record<string, unknown> };
      if (!isRelevantSession(event.sessionId)) return;
      upsertMessage({ id: event.callId, role: 'tool', content: event.name, timestamp: Date.now(), author: event.sessionId });
    })
  );

  unsubscribers.push(
    client.on('tool.complete', (payload) => {
      const event = payload as { sessionId: string; callId: string; name: string; result: unknown; summary?: string };
      if (!isRelevantSession(event.sessionId)) return;
      upsertMessage({
        id: event.callId,
        role: 'tool',
        content: event.summary ?? JSON.stringify(event.result),
        timestamp: Date.now(),
        author: event.sessionId,
      });
    })
  );

  // Handle session info updates
  unsubscribers.push(
    client.on('session.info', (payload) => {
      const event = payload as { sessionId: string; title: string; status: string };
      if (event.sessionId === chatSessionIdStore.get()) {
        // Could update session title, status, etc.
      }
    })
  );

  // Re-subscribe active session if gateway becomes ready after session selection
  unsubscribers.push(
    client.on('gateway.ready', () => {
      const activeId = chatSessionIdStore.get();
      if (activeId) {
        subscribeSessionOnClient(client, activeId);
        return;
      }
      for (const memberSessionId of activeGroupMembersStore.get() ?? []) {
        subscribeSessionOnClient(client, memberSessionId);
      }
    }),
  );

  // Hydrate the transcript and lifecycle from the canonical session snapshot
  unsubscribers.push(
    client.on('session.snapshot', (payload) => {
      const event = payload as {
        sessionId: string;
        replayMode?: string;
        state?: unknown;
        snapshot?: unknown;
      };
      if (event.sessionId !== chatSessionIdStore.get()) return;

      const snapshotObj = isRecord(event.snapshot) ? event.snapshot : isRecord(event.state) ? event.state : null;
      const nestedSnapshot = snapshotObj && isRecord(snapshotObj.snapshot) ? snapshotObj.snapshot : snapshotObj;

      if (nestedSnapshot && Array.isArray(nestedSnapshot.messages)) {
        const messages = nestedSnapshot.messages.map((row): ChatMessage => {
          const message = isRecord(row) ? row : {};
          const roleRaw = message.role;
          return {
            id: String(message.id ?? ''),
            role: roleRaw === 'user' || roleRaw === 'tool' || roleRaw === 'system' ? roleRaw : 'assistant',
            content: String(message.content ?? ''),
            timestamp: typeof message.createdAt === 'string' ? Date.parse(message.createdAt) : Date.now(),
          };
        });
        transcriptRevision += 1;
        chatMessagesStore.set(messages);
        const target = selectedConversationStore.get();
        if (target) void queueGatewaySnapshotPersistence(target, messages);
      }

      if (snapshotObj) {
        const compactionSource = isRecord(snapshotObj.compaction)
          ? snapshotObj.compaction
          : nestedSnapshot && isRecord(nestedSnapshot.compaction)
            ? nestedSnapshot.compaction
            : null;
        const checkpointsSource = Array.isArray(snapshotObj.checkpoints)
          ? snapshotObj.checkpoints
          : nestedSnapshot && Array.isArray(nestedSnapshot.checkpoints)
            ? nestedSnapshot.checkpoints
            : undefined;
        const normalizedCompaction =
          compactionSource &&
          typeof compactionSource.active === 'boolean' &&
          typeof compactionSource.tokensSummarized === 'number'
            ? { active: compactionSource.active, tokensSummarized: compactionSource.tokensSummarized }
            : undefined;
        const lifecycleCandidate: GatewayLifecycleSnapshot = {
          ...(checkpointsSource ? { checkpoints: checkpointsSource } : {}),
          ...(normalizedCompaction ? { compaction: normalizedCompaction } : {}),
          ...(isRecord(snapshotObj.lifecycle) ? (snapshotObj.lifecycle as GatewayLifecycleSnapshot) : {}),
        };
        if (lifecycleCandidate.checkpoints || lifecycleCandidate.compaction) {
          applyGatewayLifecycle(lifecycleCandidate);
        }
      }
    }),
  );

  // Status and lifecycle updates from session telemetry
  unsubscribers.push(
    client.on('status.update', (payload) => {
      const event = payload as GatewayEventMap['status.update'];
      if (!isRelevantSession(event.sessionId)) return;

      if (event.kind === 'compacting') {
        compactionNoticeStore.set({
          active: true,
          tokensSummarized: typeof event.progress === 'number' ? event.progress : 0,
        });
      } else if (event.kind === 'lifecycle') {
        applyGatewayLifecycle({
          compaction: {
            active: true,
            tokensSummarized: typeof event.progress === 'number' ? event.progress : 0,
          },
        });
      } else if (event.message) {
        updateStatusStackGroup({
          kind: 'queue',
          title: 'Activity',
          items: [
            {
              id: `status-${event.kind}`,
              label: event.message,
              status: typeof event.progress === 'number' && event.progress >= 100 ? 'done' : 'running',
            },
          ],
        });
      }
    }),
  );

  // Todo updates from telemetry
  unsubscribers.push(
    client.on('todo.updated', (payload) => {
      const event = payload as GatewayEventMap['todo.updated'];
      if (!isRelevantSession(event.sessionId)) return;
      const items: StatusStackItem[] = [];
      for (const entry of event.todos) {
        if (!isRecord(entry)) continue;
        const id = typeof entry.id === 'string' ? entry.id : String(items.length);
        const label =
          (typeof entry.text === 'string' && entry.text) ||
          (typeof entry.title === 'string' && entry.title) ||
          'Task';
        const statusRaw = entry.status;
        const status: StatusStackItem['status'] =
          statusRaw === 'completed' || statusRaw === 'done'
            ? 'done'
            : statusRaw === 'running' || statusRaw === 'in_progress'
              ? 'running'
              : statusRaw === 'error' || statusRaw === 'failed'
                ? 'error'
                : 'pending';
        items.push({
          id,
          label,
          status,
          depth: typeof entry.depth === 'number' ? entry.depth : 0,
        });
      }
      updateStatusStackGroup({
        kind: 'todos',
        title: 'Tasks',
        items,
      });
    }),
  );

  // Task updates from telemetry
  unsubscribers.push(
    client.on('task.update', (payload) => {
      const event = payload as { sessionId: string; task: unknown };
      if (!isRelevantSession(event.sessionId) || !isRecord(event.task)) return;
      const id = typeof event.task.id === 'string' ? event.task.id : `task-${activeTaskItems.size}`;
      const label =
        (typeof event.task.title === 'string' && event.task.title) ||
        (typeof event.task.label === 'string' && event.task.label) ||
        (typeof event.task.name === 'string' && event.task.name) ||
        id;
      const statusRaw = event.task.status;
      const status: StatusStackItem['status'] =
        statusRaw === 'completed' || statusRaw === 'done'
          ? 'done'
          : statusRaw === 'running' || statusRaw === 'in_progress'
            ? 'running'
            : statusRaw === 'error' || statusRaw === 'failed'
              ? 'error'
              : 'pending';
      activeTaskItems.set(id, { id, label, status });
      updateStatusStackGroup({
        kind: 'todos',
        title: 'Tasks',
        items: Array.from(activeTaskItems.values()),
      });
    }),
  );

  // Subagent lifecycle updates from telemetry
  const handleSubagentEvent = (payload: unknown, status: StatusStackItem['status']) => {
    const event = payload as GatewayEventMap['subagent.start'];
    if (!isRelevantSession(event.sessionId)) return;
    activeSubagentItems.set(event.subagentId, {
      id: event.subagentId,
      label: event.name || event.subagentId,
      status,
    });
    updateStatusStackGroup({
      kind: 'subagents',
      title: 'Subagents',
      items: Array.from(activeSubagentItems.values()),
    });
  };

  unsubscribers.push(client.on('subagent.spawn_requested', (p) => handleSubagentEvent(p, 'pending')));
  unsubscribers.push(client.on('subagent.start', (p) => handleSubagentEvent(p, 'running')));
  unsubscribers.push(client.on('subagent.progress', (p) => handleSubagentEvent(p, 'running')));
  unsubscribers.push(client.on('subagent.thinking', (p) => handleSubagentEvent(p, 'running')));
  unsubscribers.push(client.on('subagent.tool', (p) => handleSubagentEvent(p, 'running')));
  unsubscribers.push(client.on('subagent.complete', (p) => handleSubagentEvent(p, 'done')));

  // Session usage telemetry (tokens/sec & cache hit rate if provided by runtime)
  unsubscribers.push(
    client.on('session.usage', (payload) => {
      const event = payload as GatewayEventMap['session.usage'] & {
        readonly tokensPerSecond?: number;
        readonly cacheHitRate?: number;
        readonly cachedTokens?: number;
      };
      if (!isRelevantSession(event.sessionId)) return;
      const now = Date.now();
      const prev = sessionUsageTelemetryStore.get();
      let tokensPerSecond: number | null =
        typeof event.tokensPerSecond === 'number' ? event.tokensPerSecond : null;
      if (tokensPerSecond === null && lastUsageTimestampMs !== null && prev) {
        const elapsedSec = (now - lastUsageTimestampMs) / 1000;
        const deltaOutput = Math.max(0, event.outputTokens - prev.outputTokens);
        if (elapsedSec > 0.05 && deltaOutput > 0) {
          tokensPerSecond = Math.round((deltaOutput / elapsedSec) * 10) / 10;
        }
      }
      lastUsageTimestampMs = now;
      const cacheHitRate =
        typeof event.cacheHitRate === 'number'
          ? event.cacheHitRate
          : typeof event.cachedTokens === 'number' && event.inputTokens > 0
            ? Math.round((event.cachedTokens / event.inputTokens) * 100)
            : null;
      sessionUsageTelemetryStore.set({
        inputTokens: event.inputTokens,
        outputTokens: event.outputTokens,
        totalTokens: event.totalTokens,
        estimatedCostUsd: event.estimatedCostUsd ?? null,
        tokensPerSecond,
        cacheHitRate,
      });
    }),
  );

  // Error updates from telemetry
  unsubscribers.push(
    client.on('error', (payload) => {
      const event = payload as GatewayEventMap['error'];
      if (event.sessionId && !isRelevantSession(event.sessionId)) return;
      if (event.message) {
        updateStatusStackGroup({
          kind: 'error',
          title: 'Gateway Error',
          items: [
            {
              id: `err-${Date.now()}`,
              label: event.message,
              status: 'error',
            },
          ],
        });
      }
    }),
  );

  // A permission request enters the approval plane — refresh the queue
  unsubscribers.push(
    client.on('permission.request', (payload) => {
      const event = payload as { sessionId: string };
      if (event.sessionId && event.sessionId !== chatSessionIdStore.get()) return;
      void loadApprovalsFromGateway();
    }),
  );

  const cleanup = (): void => {
    for (const unsub of unsubscribers) {
      unsub();
    }
    if (activeChatHandlersCleanup === cleanup) {
      activeChatHandlersCleanup = null;
    }
  };
  activeChatHandlersCleanup = cleanup;
  return cleanup;
}

export function openChatSession(sessionId: string): void {
  const target = selectDirectConversation({ id: sessionId, backend: 'gateway' });
  chatMessagesStore.set([]);
  chatStreamingStore.set(false);
  clearActiveSessionTelemetry();
  restorePersistedTranscript(target);

  // Activating the session on the socket replays its ready/runtime/hydrate
  // frames, which hydrate the transcript through the snapshot event.
  // If the gateway is not yet connected, the 'gateway.ready' listener in
  // setupChatEventHandlers will subscribe this active session once connected.
  const client = getRendererGatewayClient();
  if (client && client.state === 'connected') {
    subscribeSessionOnClient(client, sessionId);
  }
}

export function resetGatewayBoundStoresForProfileSwitch(): void {
  gatewayProfileScopeVersion += 1;
  botsLoadVersion += 1;
  sessionsLoadVersion += 1;
  groupsLoadVersion += 1;
  approvalsLoadVersion += 1;
  closeChatSession();
  botsStore.set([]);
  botsLoadingStore.set(false);
  botsErrorStore.set(null);
  gatewaySessionsStore.set([]);
  gatewaySessionsLoadingStore.set(false);
  gatewaySessionsErrorStore.set(null);
  gatewayGroupsStore.set([]);
  groupsLoadingStore.set(false);
  groupsErrorStore.set(null);
  approvalsStore.set([]);
  approvalsLoadingStore.set(false);
  approvalsErrorStore.set(null);
}

export async function reloadGatewayBoundStoresForProfileSwitch(): Promise<void> {
  resetGatewayBoundStoresForProfileSwitch();
  await Promise.all([
    loadBotsFromGateway(),
    loadSessionsFromGateway(),
    loadGroupsFromGateway(),
  ]);
}

export function closeChatSession(): void {
  transcriptRevision += 1;
  clearConversationSelection();
  chatMessagesStore.set([]);
  chatStreamingStore.set(false);
  clearActiveSessionTelemetry();
}

// ============================================================================
// Groups Store (Real Gateway Session Groups)
// ============================================================================

export const gatewayGroupsStore = atom<readonly BotGroupSummary[]>([]);
export const groupsLoadingStore = atom<boolean>(false);
export const groupsErrorStore = atom<string | null>(null);

function mapGroupToBotGroup(group: GroupSummary): BotGroupSummary {
  return {
    id: group.id,
    title: group.name,
    // These are member session ids, not room ids. The room keeps its own id.
    memberIds: [...group.sessionIds],
    leaderId: group.leaderSessionId ?? undefined,
    routing: group.routing,
    isPinned: false,
  };
}

export async function loadGroupsFromGateway(): Promise<void> {
  const scopeVersion = gatewayProfileScopeVersion;
  const loadVersion = ++groupsLoadVersion;
  const isCurrent = () => scopeVersion === gatewayProfileScopeVersion && loadVersion === groupsLoadVersion;
  groupsLoadingStore.set(true);
  groupsErrorStore.set(null);
  try {
    const client = getRendererGatewayClient();
    if (!client) {
      throw new Error('Gateway client not initialized');
    }
    const result = await client.listGroups({});
    if (!isCurrent()) return;
    gatewayGroupsStore.set(result.groups.map(mapGroupToBotGroup));
    await Promise.all(result.groups.map((group) => queueGatewayGroupPersistence(group)));
  } catch (error) {
    if (isCurrent()) {
      groupsErrorStore.set(error instanceof Error ? error.message : 'Failed to load groups');
    }
    console.error('[GatewayStores] Failed to load groups:', error);
  } finally {
    if (isCurrent()) groupsLoadingStore.set(false);
  }
}

export async function createGatewayGroup(
  name: string,
  memberIds: readonly string[],
  routing: GroupRoutingPolicy = 'everyone',
): Promise<BotGroupSummary> {
  const client = getRendererGatewayClient();
  if (!client) {
    throw new Error('Gateway client not initialized');
  }

  const sessionIds = memberIds as unknown as readonly SessionId[];
  const group = await client.createGroup({
    name,
    sessionIds,
    routing,
    members: roomMemberProfiles(sessionIds),
  });
  const mapped = mapGroupToBotGroup(group);
  gatewayGroupsStore.set([...gatewayGroupsStore.get(), mapped]);
  await queueGatewayGroupPersistence(group);
  return mapped;
}

function roomMemberProfiles(sessionIds: readonly SessionId[]): readonly RoomMember[] {
  const agents = botsStore.get();
  return sessionIds.map((sessionId) => {
    const agent = agents.find((candidate) =>
      candidate.id === sessionId || `bot-session-${candidate.id}` === sessionId,
    );
    return {
      sessionId,
      ...(agent ? { agentId: agent.id, name: agent.name, role: agent.role } : {}),
    } as RoomMember;
  });
}

/** Changes the routing policy of a room; the host owns who answers. */
export async function updateGatewayGroupRouting(
  groupId: string,
  routing: GroupRoutingPolicy,
): Promise<BotGroupSummary> {
  const client = getRendererGatewayClient();
  if (!client) {
    throw new Error('Gateway client not initialized');
  }

  const group = await client.updateGroup({ groupId: groupId as GroupId, routing });
  const mapped = mapGroupToBotGroup(group);
  gatewayGroupsStore.set(
    gatewayGroupsStore.get().map((item) => (item.id === mapped.id ? mapped : item)),
  );
  await queueGatewayGroupPersistence(group);
  return mapped;
}

/** Hands a message to a room; the host decides which members answer. */
export async function sendRoomMessageToGateway(
  groupId: string,
  content: string,
  clientId?: ClientId,
  attachments?: readonly Record<string, unknown>[],
): Promise<RoomSendResult> {
  const client = getRendererGatewayClient();
  if (!client) {
    throw new Error('Gateway client not initialized');
  }

  return client.sendRoomMessage({
    groupId: groupId as GroupId,
    message: content,
    ...(clientId ? { clientId } : {}),
    ...(attachments?.length ? { attachments } : {}),
  });
}

export async function sendChatMessage(
  content: string,
  clientId?: ClientId,
  attachments?: readonly Record<string, unknown>[],
): Promise<SessionSendResult | RoomSendResult | readonly SessionSendResult[]> {
  const groupId = activeGroupIdStore.get();
  if (groupId) {
    // Group room: the host owns the routing. The client does not fan out.
    chatStreamingStore.set(true);
    try {
      const result = await sendRoomMessageToGateway(groupId, content, clientId, attachments);
      if (!result.assignments.some((assignment) => assignment.ok)) {
        chatStreamingStore.set(false);
        throw new Error('The room did not accept delivery to any member session.');
      }
      appendMessage({
        id: clientId ? conversationMessageId(clientId) : `user-${Date.now()}`,
        role: 'user',
        content,
        timestamp: Date.now(),
      }, clientId);
      return result;
    } catch (error) {
      chatStreamingStore.set(false);
      throw error;
    }
  }

  const sessionId = chatSessionIdStore.get();
  if (!sessionId) {
    throw new Error('No active chat session');
  }
  chatStreamingStore.set(true);
  return sendMessageToGateway(sessionId, content, clientId, attachments);
}

// ============================================================================
// Approvals Store (Real Gateway Approval Plane)
// ============================================================================

export const approvalsStore = atom<readonly Record<string, unknown>[]>([]);
export const approvalsLoadingStore = atom<boolean>(false);
export const approvalsErrorStore = atom<string | null>(null);

export async function loadApprovalsFromGateway(sessionId?: string): Promise<void> {
  const scopeVersion = gatewayProfileScopeVersion;
  const loadVersion = ++approvalsLoadVersion;
  const isCurrent = () => scopeVersion === gatewayProfileScopeVersion && loadVersion === approvalsLoadVersion;
  approvalsLoadingStore.set(true);
  approvalsErrorStore.set(null);
  try {
    const client = getRendererGatewayClient();
    if (!client) {
      throw new Error('Gateway client not initialized');
    }
    const result = await client.listApprovals({
      sessionId: (sessionId ?? chatSessionIdStore.get()) as SessionId | undefined,
      limit: 50,
    });
    if (!isCurrent()) return;
    approvalsStore.set(result.pending ?? []);
  } catch (error) {
    if (isCurrent()) {
      approvalsErrorStore.set(error instanceof Error ? error.message : 'Failed to load approvals');
    }
    console.error('[GatewayStores] Failed to load approvals:', error);
  } finally {
    if (isCurrent()) approvalsLoadingStore.set(false);
  }
}

export async function resolveGatewayApproval(
  approvalId: string,
  decision: 'approve' | 'reject',
  sessionId?: string,
): Promise<void> {
  const client = getRendererGatewayClient();
  if (!client) {
    throw new Error('Gateway client not initialized');
  }

  const result = await client.resolveApproval({
    approvalId,
    decision,
    sessionId: (sessionId ?? chatSessionIdStore.get()) as SessionId | null,
  });
  if (!result.ok) throw new Error('Gateway rejected the approval decision');
  await loadApprovalsFromGateway(sessionId);
}

// ============================================================================
// Connection Status Store
// ============================================================================

export const gatewayConnectionStateStore = atom<'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'failed'>('disconnected');

export function setupConnectionStatusHandlers(): () => void {
  const client = getRendererGatewayClient();
  if (!client) return () => {};

  const unsub = client.on('gateway.ready', () => {
    gatewayConnectionStateStore.set('connected');
  });

  // Note: The transport state is not directly exposed, but we can infer from events
  return () => {
    unsub();
  };
}