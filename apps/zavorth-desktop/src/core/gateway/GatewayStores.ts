// Gateway-Backed Stores
// Replaces mock stores with real gateway data.

import { atom } from 'nanostores';
import type { BotSummary, BotComposition, BotIsolationMode, BotPresence } from '@zavorth/ui';
import type {
  GatewayClient,
  AgentSummary,
  SessionSummary,
  SessionHistoryResult,
  TranscriptRow,
  TranscriptRowKind,
  RowId,
  SessionId,
} from '@zavorth/gateway-client-core';

import { getRendererGatewayClient } from './RendererGatewayClient.js';

// ============================================================================
// Type Mappings (Gateway Protocol -> UI)
// ============================================================================

function mapComposition(gateway: AgentSummary['composition']): BotComposition {
  switch (gateway) {
    case 'solo':
      return 'specialist';
    case 'swarm':
      return 'swarm';
    case 'specialist':
      return 'specialist';
    case 'researcher':
      return 'researcher';
    case 'verifier':
      return 'verifier';
    default:
      return 'specialist';
  }
}

function mapIsolationMode(gateway: AgentSummary['isolationMode']): BotIsolationMode {
  switch (gateway) {
    case 'direct':
      return 'direct';
    case 'temp-worktree':
      return 'temp-worktree';
    case 'container':
      return 'docker';
    default:
      return 'direct';
  }
}

function mapPresence(gateway: AgentSummary['presence']): BotPresence {
  switch (gateway) {
    case 'active':
      return 'active';
    case 'idle':
      return 'idle';
    case 'busy':
      return 'busy';
    case 'offline':
      return 'idle';
    default:
      return 'idle';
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
    composition: mapComposition(agent.composition),
    isolationMode: mapIsolationMode(agent.isolationMode),
    presence: mapPresence(agent.presence),
    modelPreference: agent.model,
    allowedTools: agent.tools,
    mandate: agent.mandate,
    look: 'face',
    shape: 'diamond',
    group: agent.group,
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

export async function sendMessageToGateway(sessionId: string, content: string): Promise<string> {
  const client = getRendererGatewayClient();
  if (!client) {
    throw new Error('Gateway client not initialized');
  }

  const result = await client.sendMessage({ sessionId: sessionId as SessionId, content });
  return result.rowId as string;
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
  readonly toolCalls?: readonly unknown[];
  readonly thoughts?: string;
}

export const chatMessagesStore = atom<readonly ChatMessage[]>([]);
export const chatSessionIdStore = atom<string | null>(null);
export const chatStreamingStore = atom<boolean>(false);

function mapTranscriptRowToMessage(row: TranscriptRow): ChatMessage {
  return {
    id: row.rowId as string,
    role: mapRole(row.kind),
    content: row.content,
    timestamp: row.timestamp,
    toolCalls: row.toolName ? [{ name: row.toolName, args: row.toolArgs }] : undefined,
    thoughts: row.reasoning,
  };
}

function mapRole(kind: TranscriptRowKind): 'user' | 'assistant' | 'system' | 'tool' {
  switch (kind) {
    case 'user':
      return 'user';
    case 'assistant':
      return 'assistant';
    case 'tool':
      return 'tool';
    case 'system':
      return 'system';
    case 'reasoning':
      return 'assistant';
    case 'interim':
      return 'assistant';
    default:
      return 'system';
  }
}

export function setupChatEventHandlers(): () => void {
  const client = getRendererGatewayClient();
  if (!client) {
    console.warn('[GatewayStores] No gateway client for chat events');
    return () => {};
  }

  const unsubscribers: (() => void)[] = [];

  // Helper to append a message
  const appendMessage = (message: ChatMessage): void => {
    const current = chatMessagesStore.get();
    chatMessagesStore.set([...current, message]);
  };

  // Helper to update the last message if it's from assistant
  const updateLastAssistantMessage = (updater: (msg: ChatMessage) => ChatMessage): void => {
    const current = chatMessagesStore.get();
    const last = current[current.length - 1];
    if (last && last.role === 'assistant') {
      chatMessagesStore.set([...current.slice(0, -1), updater(last)]);
    } else {
      chatMessagesStore.set([...current, updater({ id: `delta-${Date.now()}`, role: 'assistant', content: '', timestamp: Date.now() })]);
    }
  };

  // Handle incoming message deltas
  unsubscribers.push(
    client.on('message.delta', (payload) => {
      const event = payload as { text: string; sessionId: string };
      if (event.sessionId !== chatSessionIdStore.get()) return;

      updateLastAssistantMessage((msg) => ({ ...msg, content: msg.content + event.text }));
    })
  );

  // Handle message complete
  unsubscribers.push(
    client.on('message.complete', (payload) => {
      const event = payload as {
        sessionId: string;
        rowId: string;
        text: string;
        usage?: { inputTokens: number; outputTokens: number; totalTokens: number; estimatedCostUsd?: number };
        outcome: 'success' | 'error' | 'interrupted' | 'stopped';
      };
      if (event.sessionId !== chatSessionIdStore.get()) return;

      updateLastAssistantMessage((msg) => ({ ...msg, content: event.text, id: event.rowId }));
      chatStreamingStore.set(false);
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

  // Handle tool events
  unsubscribers.push(
    client.on('tool.start', (payload) => {
      const event = payload as { sessionId: string; callId: string; name: string; args: Record<string, unknown> };
      if (event.sessionId !== chatSessionIdStore.get()) return;
      appendMessage({ id: event.callId, role: 'tool', content: event.name, timestamp: Date.now() });
    })
  );

  unsubscribers.push(
    client.on('tool.complete', (payload) => {
      const event = payload as { sessionId: string; callId: string; name: string; result: unknown; summary?: string };
      if (event.sessionId !== chatSessionIdStore.get()) return;
      appendMessage({ id: `${event.callId}-result`, role: 'tool', content: event.summary ?? JSON.stringify(event.result), timestamp: Date.now() });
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

  return () => {
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}

export function openChatSession(sessionId: string): void {
  chatSessionIdStore.set(sessionId);
  chatMessagesStore.set([]);
  chatStreamingStore.set(false);
}

export function closeChatSession(): void {
  chatSessionIdStore.set(null);
  chatMessagesStore.set([]);
  chatStreamingStore.set(false);
}

export function sendChatMessage(content: string): Promise<string> {
  const sessionId = chatSessionIdStore.get();
  if (!sessionId) {
    throw new Error('No active chat session');
  }
  chatStreamingStore.set(true);
  return sendMessageToGateway(sessionId, content);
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