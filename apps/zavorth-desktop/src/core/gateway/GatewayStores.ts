// Gateway-Backed Stores
// Replaces mock stores with real gateway data.

import { atom } from 'nanostores';
import type { BotSummary, BotComposition } from '@zavorth/ui';
import type {
  GatewayClient,
  AgentSummary,
  SessionSummary,
  SessionHistoryResult,
  RowId,
  SessionId,
  SessionSendResult,
} from '@zavorth/gateway-client-core';

import { getRendererGatewayClient } from './RendererGatewayClient.js';

// ============================================================================
// Type Mappings (Gateway Protocol -> UI)
// ============================================================================

function mapComposition(gateway: AgentSummary['composition']): BotComposition {
  switch (gateway) {
    case 'swarm':
      return 'swarm';
    case 'researcher':
      return 'researcher';
    case 'verifier':
      return 'verifier';
    default:
      return 'specialist';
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
    role: agent.composition ?? 'assistant',
    avatar: 'sparkles',
    composition: mapComposition(agent.composition),
    isolationMode: 'direct',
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
  readonly toolCalls?: readonly unknown[];
  readonly thoughts?: string;
}

export const chatMessagesStore = atom<readonly ChatMessage[]>([]);
export const chatSessionIdStore = atom<string | null>(null);
export const chatStreamingStore = atom<boolean>(false);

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

  /**
   * Inserts or replaces a transcript row by its gateway id. The control socket
   * streams a message as repeated full-content events with one stable id, so
   * rows are matched by identity — never by position.
   */
  const upsertMessage = (message: ChatMessage): void => {
    const current = chatMessagesStore.get();
    const index = current.findIndex((item) => item.id === message.id);
    if (index === -1) {
      chatMessagesStore.set([...current, message]);
      return;
    }
    chatMessagesStore.set([...current.slice(0, index), message, ...current.slice(index + 1)]);
  };

  // Handle incoming message deltas
  unsubscribers.push(
    client.on('message.delta', (payload) => {
      const event = payload as { text: string; sessionId: string; rowId?: string };
      if (event.sessionId !== chatSessionIdStore.get()) return;

      const rowId = event.rowId ?? `delta-${chatSessionIdStore.get()}`;
      const current = chatMessagesStore.get();
      const existing = current.find((item) => item.id === rowId);
      if (existing) {
        upsertMessage({ ...existing, content: existing.content + event.text });
        return;
      }
      appendMessage({ id: rowId, role: 'assistant', content: event.text, timestamp: Date.now() });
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
      if (event.sessionId !== chatSessionIdStore.get()) return;

      upsertMessage({
        id: event.rowId,
        role: event.role ?? 'assistant',
        content: event.text,
        timestamp: Date.now(),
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

export function sendChatMessage(content: string): Promise<SessionSendResult> {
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