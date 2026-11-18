// Gateway-Backed Stores
// Replaces mock stores with real gateway data.

import { atom } from 'nanostores';
import type { BotSummary, BotIsolationMode, BotGroupSummary } from '@zavorth/ui';
import type {
  GatewayClient,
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
  RoomRoutedEventPayload,
  RoomAssignmentEventPayload,
  RoomMessageEventPayload,
  RoomMessageDeltaEventPayload,
  ConnectionState,
} from '@zavorth/gateway-client-core';

import { getRendererGatewayClient } from './RendererGatewayClient.js';
import type { RoomRulePatch } from './roomRules.js';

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
  botsLoadingStore.set(true);
  botsErrorStore.set(null);

  try {
    const client = getRendererGatewayClient();
    if (!client) {
      throw new Error('Gateway client not initialized');
    }

    const result = await client.listAgents({});
    const bots = result.agents.map(mapAgentToBot);
    botsStore.set(bots);
  } catch (error) {
    botsErrorStore.set(error instanceof Error ? error.message : 'Failed to load bots');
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
    const client = getRendererGatewayClient();
    if (!client) {
      throw new Error('Gateway client not initialized');
    }

    const result = await client.listSessions({});
    gatewaySessionsStore.set(result.sessions);
  } catch (error) {
    gatewaySessionsErrorStore.set(error instanceof Error ? error.message : 'Failed to load sessions');
    console.error('[GatewayStores] Failed to load sessions:', error);
  } finally {
    gatewaySessionsLoadingStore.set(false);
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

export async function sendMessageToGateway(sessionId: string, content: string): Promise<SessionSendResult> {
  const client = getRendererGatewayClient();
  if (!client) {
    throw new Error('Gateway client not initialized');
  }

  return client.sendMessage({ sessionId: sessionId as SessionId, message: content });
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
export const chatSessionIdStore = atom<string | null>(null);
export const chatStreamingStore = atom<boolean>(false);
/** Member sessions of the open group room; null outside a group. */
export const activeGroupMembersStore = atom<readonly string[] | null>(null);
/** The open group room; null when a plain session is open. */
export const activeGroupIdStore = atom<string | null>(null);

/** One line of the room's own conversation, as the host reported it. */
export interface RoomMessage {
  readonly id: string;
  /** The turn this line belongs to; every event of a delivery shares it. */
  readonly turnId: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly timestamp: number;
  /** The member session that answered; null for the operator's message. */
  readonly author: string | null;
}

/** The routing decision the host made for one room turn. */
export interface RoomRoutingState {
  readonly groupId: string;
  /** The turn this decision belongs to. */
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

/** What a member is writing right now, before the room has the full line. */
export interface RoomPartial {
  /** The turn this answer belongs to. */
  readonly turnId: string;
  /** The member that is writing. */
  readonly sessionId: string;
  /** Everything the member has written so far. */
  readonly text: string;
}

/** How the room's own transcript was read. */
export type RoomHistoryState = 'idle' | 'loading' | 'loaded' | 'error';

export const roomMessagesStore = atom<readonly RoomMessage[]>([]);
/** One entry per turn: the host's decision for each message it routed. */
export const roomRoutingStore = atom<readonly RoomRoutingState[]>([]);
/** The answers that are still being written. */
export const roomPartialsStore = atom<readonly RoomPartial[]>([]);
/** The state of the room's own transcript read. */
export const roomHistoryStateStore = atom<RoomHistoryState>('idle');

/** Leaves the open room: the next message goes to a plain session again. */
export function closeRoomChatSession(): void {
  activeGroupIdStore.set(null);
  activeGroupMembersStore.set(null);
  roomMessagesStore.set([]);
  roomRoutingStore.set([]);
  roomPartialsStore.set([]);
  roomHistoryStateStore.set('idle');
}

/** Opens a group room: the host routes the messages to the members it picks. */
export function openGroupChatSession(groupId: string, memberIds: readonly string[]): void {
  chatSessionIdStore.set(groupId);
  activeGroupIdStore.set(groupId);
  activeGroupMembersStore.set([...memberIds]);
  chatMessagesStore.set([]);
  chatStreamingStore.set(false);
  roomMessagesStore.set([]);
  roomRoutingStore.set([]);
  roomPartialsStore.set([]);
  roomHistoryStateStore.set('loading');
  // The room keeps its own conversation on the host: opening the room reads
  // what the room already said instead of showing an empty screen.
  void loadRoomHistory(groupId);
}

/**
 * Reads the room's own transcript from the host.
 *
 * The lines the host already recorded are merged into the transcript the
 * surface keeps. A line that arrived live is never duplicated by the history.
 */
export async function loadRoomHistory(groupId: string): Promise<void> {
  const client = getRendererGatewayClient();
  if (!client) {
    roomHistoryStateStore.set('error');
    return;
  }

  roomHistoryStateStore.set('loading');
  try {
    const page = await client.getRoomHistory({ groupId: groupId as GroupId, limit: 200 });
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
  } catch (error) {
    roomHistoryStateStore.set('error');
    console.error('[GatewayStores] Failed to load the room history:', error);
  }
}

function appendMessage(message: ChatMessage): void {
  chatMessagesStore.set([...chatMessagesStore.get(), message]);
}

/** Inserts or replaces a transcript row by its gateway id. */
function upsertMessage(message: ChatMessage): void {
  const current = chatMessagesStore.get();
  const index = current.findIndex((item) => item.id === message.id);
  if (index === -1) {
    chatMessagesStore.set([...current, message]);
    return;
  }
  chatMessagesStore.set([...current.slice(0, index), message, ...current.slice(index + 1)]);
}

export function setupChatEventHandlers(): () => void {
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
    return members !== null && members.includes(sessionId);
  };

  // The room's own routing decision, as the host made it. Every decision
  // belongs to a turn, so several deliveries in flight never overwrite one
  // another.
  unsubscribers.push(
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
    })
  );

  // The outcome of one delivery inside the open room.
  unsubscribers.push(
    client.on('room.assignment', (payload) => {
      const event = payload as RoomAssignmentEventPayload;
      const current = roomRoutingStore.get();
      const index = current.findIndex((item) => item.turnId === event.turnId);
      if (index === -1 || current[index]?.groupId !== event.groupId) return;
      const assignment: RoomAssignmentState = {
        sessionId: event.sessionId,
        ok: event.ok,
        ...(event.error === undefined ? {} : { error: event.error }),
      };
      const turn = current[index];
      roomRoutingStore.set([
        ...current.slice(0, index),
        {
          ...turn,
          assignments: [
            ...turn.assignments.filter((item) => item.sessionId !== event.sessionId),
            assignment,
          ],
        },
        ...current.slice(index + 1),
      ]);
    })
  );

  // The room's conversation: the operator's message and the members' replies.
  unsubscribers.push(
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
      // The full line arrived: the answer in progress is no longer a partial.
      if (event.sessionId) {
        roomPartialsStore.set(
          roomPartialsStore.get().filter(
            (partial) =>
              !(partial.turnId === event.turnId && partial.sessionId === event.sessionId),
          ),
        );
      }
    })
  );

  // What a member is writing while it answers. The finished line still
  // arrives as `room.message` and replaces it.
  unsubscribers.push(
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
    })
  );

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
      if ((event.role ?? 'assistant') === 'assistant') {
        chatStreamingStore.set(false);
      }
    })
  );

  // Handle message start
  unsubscribers.push(
    client.on('message.start', (payload) => {
      const event = payload as { sessionId: string };
      if (event.sessionId !== chatSessionIdStore.get()) return;
      chatStreamingStore.set(true);
    })
  );

  // Handle tool events (one row per tool call, updated in place)
  unsubscribers.push(
    client.on('tool.start', (payload) => {
      const event = payload as { sessionId: string; callId: string; name: string; args: Record<string, unknown> };
      if (event.sessionId !== chatSessionIdStore.get()) return;
      upsertMessage({ id: event.callId, role: 'tool', content: event.name, timestamp: Date.now() });
    })
  );

  unsubscribers.push(
    client.on('tool.complete', (payload) => {
      const event = payload as { sessionId: string; callId: string; name: string; result: unknown; summary?: string };
      if (event.sessionId !== chatSessionIdStore.get()) return;
      upsertMessage({
        id: event.callId,
        role: 'tool',
        content: event.summary ?? JSON.stringify(event.result),
        timestamp: Date.now(),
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

  // Hydrate the transcript from the canonical session snapshot
  unsubscribers.push(
    client.on('session.snapshot', (payload) => {
      const event = payload as {
        sessionId: string;
        state?: { snapshot?: { messages?: readonly unknown[] } };
        snapshot?: { messages?: readonly unknown[] };
      };
      if (event.sessionId !== chatSessionIdStore.get()) return;

      const messages = event.snapshot?.messages ?? event.state?.snapshot?.messages;
      if (!Array.isArray(messages)) return;
      chatMessagesStore.set(
        messages.map((row) => {
          const message = row as { id?: string; role?: string; content?: string; createdAt?: string };
          return {
            id: String(message.id ?? ''),
            role: message.role === 'user' || message.role === 'tool' || message.role === 'system' ? message.role : 'assistant',
            content: String(message.content ?? ''),
            timestamp: message.createdAt ? Date.parse(message.createdAt) : Date.now(),
          };
        }),
      );
    })
  );

  // A permission request enters the approval plane — refresh the queue
  unsubscribers.push(
    client.on('permission.request', (payload) => {
      const event = payload as { sessionId: string };
      if (event.sessionId && event.sessionId !== chatSessionIdStore.get()) return;
      void loadApprovalsFromGateway();
    }),
  );

  return () => {
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}

export function openChatSession(sessionId: string): void {
  chatSessionIdStore.set(sessionId);
  activeGroupIdStore.set(null);
  activeGroupMembersStore.set(null);
  chatMessagesStore.set([]);
  chatStreamingStore.set(false);
  roomMessagesStore.set([]);
  roomRoutingStore.set([]);

  // Activating the session on the socket replays its ready/runtime/hydrate
  // frames, which hydrate the transcript through the snapshot event.
  const client = getRendererGatewayClient();
  if (client) {
    void client.subscribeSession({ sessionId: sessionId as SessionId, replayMode: 'full' }).catch((error: unknown) => {
      console.error('[GatewayStores] Failed to activate session:', error);
    });
  }
}

export function closeChatSession(): void {
  chatSessionIdStore.set(null);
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
/** True once the gateway's room list has been read at least once. */
export const groupsLoadedStore = atom<boolean>(false);
export const groupsErrorStore = atom<string | null>(null);

function mapGroupToBotGroup(group: GroupSummary): BotGroupSummary {
  return {
    id: group.id,
    title: group.name,
    memberIds: [...group.sessionIds],
    leaderId: group.leaderSessionId ?? undefined,
    routing: group.routing,
    sessionId: group.sessionIds[0],
    isPinned: false,
  };
}

export async function loadGroupsFromGateway(): Promise<void> {
  const client = getRendererGatewayClient();
  if (!client) {
    groupsErrorStore.set('Gateway client not initialized');
    return;
  }

  groupsLoadingStore.set(true);
  groupsErrorStore.set(null);
  try {
    const result = await client.listGroups({});
    gatewayGroupsStore.set(result.groups.map(mapGroupToBotGroup));
    groupsLoadedStore.set(true);
  } catch (error) {
    groupsErrorStore.set(error instanceof Error ? error.message : 'Failed to load groups');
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
  const client = getRendererGatewayClient();
  if (!client) {
    throw new Error('Gateway client not initialized');
  }

  const group = await client.createGroup({
    name,
    sessionIds: memberIds as unknown as readonly SessionId[],
    routing,
  });
  const mapped = mapGroupToBotGroup(group);
  gatewayGroupsStore.set([...gatewayGroupsStore.get(), mapped]);
  return mapped;
}

/**
 * Changes the rules of a room: who answers and who leads.
 *
 * The host owns both. The patch carries only what the operator changed, and
 * the room list is refreshed with the host's own answer — the surface never
 * guesses the new state.
 */
export async function updateGatewayGroupRules(
  groupId: string,
  patch: RoomRulePatch,
): Promise<BotGroupSummary> {
  const client = getRendererGatewayClient();
  if (!client) {
    throw new Error('Gateway client not initialized');
  }

  const group = await client.updateGroup({
    groupId: groupId as GroupId,
    ...(patch.routing !== undefined ? { routing: patch.routing } : {}),
    ...(patch.leaderSessionId !== undefined
      ? { leaderSessionId: (patch.leaderSessionId ?? null) as SessionId | null }
      : {}),
  });
  const mapped = mapGroupToBotGroup(group);
  gatewayGroupsStore.set(
    gatewayGroupsStore.get().map((item) => (item.id === mapped.id ? mapped : item)),
  );
  return mapped;
}

/** Hands a message to a room; the host decides which members answer. */
export async function sendRoomMessageToGateway(
  groupId: string,
  content: string,
): Promise<RoomSendResult> {
  const client = getRendererGatewayClient();
  if (!client) {
    throw new Error('Gateway client not initialized');
  }

  return client.sendRoomMessage({ groupId: groupId as GroupId, message: content });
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
    // Group room: the host owns the routing and the transcript. The client
    // does not fan out and does not invent a row the host has not sent.
    return sendRoomMessageToGateway(groupId, content);
  }

  return sendMessageToGateway(sessionId, content);
}

// ============================================================================
// Approvals Store (Real Gateway Approval Plane)
// ============================================================================

export const approvalsStore = atom<readonly Record<string, unknown>[]>([]);
export const approvalsLoadingStore = atom<boolean>(false);
export const approvalsErrorStore = atom<string | null>(null);

export async function loadApprovalsFromGateway(sessionId?: string): Promise<void> {
  const client = getRendererGatewayClient();
  if (!client) {
    approvalsErrorStore.set('Gateway client not initialized');
    return;
  }

  approvalsLoadingStore.set(true);
  approvalsErrorStore.set(null);
  try {
    const result = await client.listApprovals({
      sessionId: (sessionId ?? chatSessionIdStore.get()) as SessionId | undefined,
      limit: 50,
    });
    approvalsStore.set(result.pending ?? []);
  } catch (error) {
    approvalsErrorStore.set(error instanceof Error ? error.message : 'Failed to load approvals');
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
  const client = getRendererGatewayClient();
  if (!client) {
    throw new Error('Gateway client not initialized');
  }

  await client.resolveApproval({
    approvalId,
    decision,
    sessionId: (sessionId ?? chatSessionIdStore.get()) as SessionId | null,
  });
  await loadApprovalsFromGateway(sessionId);
}

// ============================================================================
// Connection Status Store
// ============================================================================

/** The transport state of the gateway connection, as the client reports it. */
export const gatewayConnectionStateStore = atom<ConnectionState>('disconnected');

export function setupConnectionStatusHandlers(): () => void {
  const client = getRendererGatewayClient();
  if (!client) return () => {};

  const unsub = client.on('gateway.ready', () => {
    // The client's own state is the truth here: a "ready" event that arrives
    // while the transport is already dropping must not paint the surface
    // green. The connection state mirrors the client, it never latches.
    gatewayConnectionStateStore.set(client.state);
  });

  return () => {
    unsub();
  };
}