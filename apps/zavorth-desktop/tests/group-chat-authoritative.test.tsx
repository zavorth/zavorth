// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, type BotSummary } from '@zavorth/ui';
import type {
  AgentSummary,
  GatewayClient,
  GroupSummary,
  SessionSummary,
} from '@zavorth/gateway-client-core';
import {
  activeGroupIdStore,
  activeGroupMembersStore,
  botsStore,
  chatMessagesStore,
  chatSessionIdStore,
  chatStreamingStore,
  closeChatSession,
  gatewayGroupsStore,
  gatewaySessionsStore,
  loadGroupsFromGateway,
  openGroupChatSession,
  sendChatMessage,
  sessionUsageTelemetryStore,
} from '../src/core/gateway/GatewayStores';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient';
import { setFeatureFlag } from '../src/core/gateway/FeatureFlags';
import {
  activeSessionIdStore,
  botSessionsStore,
  ensureBotGroupSession,
} from '../src/core/session/SessionBus';
import { selectDirectConversation } from '../src/core/conversation/ConversationStore';
import {
  setStatusStackGroups,
  statusStackGroupsStore,
} from '../src/core/shell/LayoutBus';
import { TwoLineComposer } from '../src/presentation/zones/composer/TwoLineComposer';
import { ChatStreamView } from '../src/presentation/zones/workspace/ChatStreamView';
import { MultiAgentTeamChatView } from '../src/presentation/zones/workspace/MultiAgentTeamChatView';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderNode(ui: React.ReactElement): { container: HTMLElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(ui));
  return {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function makeBot(id: string, name: string): BotSummary {
  return {
    id,
    name,
    role: `${name} role`,
    avatar: 'sparkles',
    composition: 'specialist',
    isolationMode: 'direct',
    presence: 'idle',
    look: 'face',
    shape: 'diamond',
  };
}

function makeSession(id: string, agentId: string): SessionSummary {
  return {
    id: id as SessionSummary['id'],
    title: id,
    kind: 'chat',
    status: 'idle',
    createdAt: 1,
    updatedAt: 2,
    messageCount: 0,
    agentId: agentId as AgentSummary['id'],
  };
}

describe('authoritative gateway-backed group chat', () => {
  beforeEach(() => {
    localStorage.clear();
    setFeatureFlag('FEAT_REAL_BOTS', true);
    closeChatSession();
    botSessionsStore.set([]);
    gatewayGroupsStore.set([]);
    gatewaySessionsStore.set([]);
    botsStore.set([]);
    chatMessagesStore.set([]);
    chatStreamingStore.set(false);
    sessionUsageTelemetryStore.set(null);
    statusStackGroupsStore.set([]);
  });

  afterEach(() => {
    setRendererGatewayClient(null);
    document.body.innerHTML = '';
  });

  it('renders only the matching gateway room, member identities, transcript rows, and authors', () => {
    gatewayGroupsStore.set([
      {
        id: 'room-1',
        title: 'Release Room',
        memberIds: ['session-a', 'session-b'],
        routing: 'everyone',
      },
    ]);
    gatewaySessionsStore.set([
      makeSession('session-a', 'agent-a'),
      makeSession('session-b', 'agent-b'),
    ]);
    botsStore.set([makeBot('agent-a', 'Ada'), makeBot('agent-b', 'Lin')]);
    activeGroupMembersStore.set(['session-a', 'session-b']);
    activeGroupIdStore.set('room-1');
    chatMessagesStore.set([
      {
        id: 'user-row',
        role: 'user',
        content: 'Review the release checklist.',
        timestamp: 10,
      },
      {
        id: 'assistant-row-a',
        role: 'assistant',
        content: 'The release checklist is ready.',
        author: 'session-a',
        timestamp: 11,
      },
      {
        id: 'assistant-row-b',
        role: 'assistant',
        content: 'The compatibility checks are ready.',
        author: 'session-b',
        timestamp: 12,
      },
    ]);

    const view = renderNode(
      <I18nProvider locale="en">
        <MultiAgentTeamChatView channelId="room-1" />
      </I18nProvider>,
    );
    const renderedText = view.container.textContent ?? '';

    expect(view.container.querySelector('[data-testid="group-chat-title"]')?.textContent).toBe(
      'Release Room',
    );
    expect(view.container.querySelector('[data-testid="group-chat-members"]')?.textContent).toBe(
      'Ada · Lin',
    );
    expect(renderedText).toContain('Review the release checklist.');
    expect(renderedText).toContain('The release checklist is ready.');
    expect(renderedText).toContain('The compatibility checks are ready.');
    expect(
      Array.from(view.container.querySelectorAll('[data-testid="group-message-author"]')).map(
        (author) => author.textContent,
      ),
    ).toEqual(['Ada', 'Lin']);

    expect(renderedText).not.toMatch(
      /Team Channel|Atlas|Pulse|Scout|fixture|widget|reaction|Mermaid|pull request|attachment|awaitingReply/i,
    );
    expect(view.container.querySelectorAll('[data-testid="group-chat-header"] button')).toHaveLength(0);

    view.unmount();
  });

  it('shows honest empty and unknown states when room metadata has not hydrated', () => {
    activeGroupMembersStore.set(['missing-session']);
    activeGroupIdStore.set('missing-room');

    const view = renderNode(
      <I18nProvider locale="en">
        <ChatStreamView sessionId="missing-room" />
      </I18nProvider>,
    );
    const renderedText = view.container.textContent ?? '';

    expect(view.container.querySelector('[data-testid="group-chat-title"]')?.textContent).toBe(
      'Unknown',
    );
    expect(view.container.querySelector('[data-testid="group-chat-members"]')?.textContent).toBe(
      'Unknown',
    );
    expect(view.container.querySelector('[data-testid="group-chat-unavailable"]')?.textContent).toBe(
      'Unavailable',
    );
    expect(view.container.querySelector('[data-testid="group-chat-empty"]')?.textContent).toBe(
      'Nothing here yet',
    );
    expect(renderedText).not.toMatch(/Team Channel|Atlas|Pulse|Scout|awaitingReply/i);

    view.unmount();
  });

  it('keeps a real empty group empty without synthesizing a member session transcript', () => {
    const emptyGroup = {
      id: 'empty-room',
      title: 'Empty Room',
      memberIds: [] as readonly string[],
      routing: 'everyone' as const,
    };
    gatewayGroupsStore.set([emptyGroup]);
    activeGroupMembersStore.set([]);
    activeGroupIdStore.set('empty-room');

    expect(ensureBotGroupSession(emptyGroup)).toBe('empty-room');
    expect(botSessionsStore.get()).toEqual([]);

    const view = renderNode(
      <I18nProvider locale="en">
        <ChatStreamView sessionId="empty-room" />
      </I18nProvider>,
    );

    expect(view.container.querySelector('[data-testid="group-chat-empty"]')?.textContent).toBe(
      'Nothing here yet',
    );
    expect(botSessionsStore.get()).toEqual([]);

    view.unmount();
  });

  it('does not claim delivery when the gateway resolves no successful room assignment', async () => {
    const fakeClient = {
      state: 'connected' as const,
      sendRoomMessage: vi.fn(async ({ groupId }: { groupId: string }) => ({
        groupId,
        policy: 'everyone' as const,
        reason: 'the member rejected the message',
        recipients: ['member-session'],
        assignments: [{ sessionId: 'member-session', ok: false, error: 'rejected' }],
      })),
    };
    setRendererGatewayClient(fakeClient as unknown as GatewayClient);
    activeGroupIdStore.set('room-1');

    await expect(sendChatMessage('room request')).rejects.toThrow(
      'The room did not accept delivery to any member session.',
    );
    expect(chatMessagesStore.get()).toEqual([]);
    expect(chatStreamingStore.get()).toBe(false);
  });

  it('sends through the room contract and never through a member-session dispatch', async () => {
    const sendRoomMessage = vi.fn(async ({ groupId, message }: { groupId: string; message: string }) => ({
      groupId,
      policy: 'everyone' as const,
      reason: 'routed to the room',
      recipients: ['member-session'],
      assignments: [{ sessionId: 'member-session', ok: true }],
    }));
    const sendMessage = vi.fn();
    const fakeClient = {
      state: 'connected' as const,
      on: () => () => {},
      sendRoomMessage,
      sendMessage,
      listAgents: async () => ({ agents: [] }),
      listSessions: async () => ({ sessions: [] }),
      listGroups: async () => ({ groups: [] }),
      listApprovals: async () => ({ approvals: [] }),
    };
    setRendererGatewayClient(fakeClient as unknown as GatewayClient);
    activeGroupIdStore.set('room-1');
    activeGroupMembersStore.set(['member-session']);

    const view = renderNode(
      <I18nProvider locale="en">
        <TwoLineComposer initialPrompt="room request" />
      </I18nProvider>,
    );
    const input = view.container.querySelector('[data-testid="composer-input"]') as HTMLInputElement;
    const send = view.container.querySelector('[data-testid="composer-send"]') as HTMLButtonElement;

    await act(async () => {
      send.click();
      await Promise.resolve();
    });

    expect(sendRoomMessage).toHaveBeenCalledTimes(1);
    expect(sendRoomMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        groupId: 'room-1',
        message: 'room request',
      }),
    );
    expect(sendMessage).not.toHaveBeenCalled();
    expect(input.value).toBe('');
    expect(chatMessagesStore.get()).toEqual([
      expect.objectContaining({
        role: 'user',
        content: 'room request',
      }),
    ]);
    expect(view.container.querySelector('[data-testid="composer-session-controls"]')).toBeNull();

    view.unmount();
  });

  function setupDirectConversation() {
    activeGroupIdStore.set(null);
    activeSessionIdStore.set('direct-session');
    chatSessionIdStore.set('direct-session');
    selectDirectConversation({ id: 'direct-session', backend: 'gateway' });
  }

  function fakeDirectGatewayClient(sendMessage: ReturnType<typeof vi.fn<() => Promise<unknown>>>) {
    setRendererGatewayClient({
      state: 'connected' as const,
      on: () => () => {},
      sendMessage,
      listAgents: async () => ({ agents: [] }),
      // The composer mount syncs sessions from the gateway and falls back to
      // an empty active session when its id is absent, which would restore an
      // empty draft mid-test; listing the direct session keeps it stable.
      listSessions: async () => ({ sessions: [makeSession('direct-session', 'agent-1')] }),
      listGroups: async () => ({ groups: [] }),
      listApprovals: async () => ({ approvals: [] }),
    } as unknown as GatewayClient);
  }

  async function clickComposerSend(view: ReturnType<typeof renderNode>) {
    const send = view.container.querySelector('[data-testid="composer-send"]') as HTMLButtonElement;
    await act(async () => {
      send.click();
      for (let tick = 0; tick < 10; tick += 1) {
        await Promise.resolve();
      }
    });
    return view.container.querySelector('[data-testid="composer-input"]') as HTMLInputElement;
  }

  it('clears the direct composer when the backend accepts the send', async () => {
    const sendMessage = vi.fn(async () => ({
      ok: true,
      sessionId: 'direct-session',
      status: 'accepted',
    }));
    fakeDirectGatewayClient(sendMessage);
    setupDirectConversation();

    const view = renderNode(
      <I18nProvider locale="en">
        <TwoLineComposer initialPrompt="direct request" />
      </I18nProvider>,
    );
    const input = await clickComposerSend(view);

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 'direct-session', message: 'direct request' }),
    );
    expect(input.value).toBe('');

    view.unmount();
  });

  it('keeps the direct draft when the backend rejects the send before any bubble is appended', async () => {
    const sendMessage = vi.fn(async () => ({
      ok: false,
      sessionId: 'direct-session',
      status: 'rejected',
    }));
    fakeDirectGatewayClient(sendMessage);
    setupDirectConversation();

    const view = renderNode(
      <I18nProvider locale="en">
        <TwoLineComposer initialPrompt="direct request" />
      </I18nProvider>,
    );
    const input = await clickComposerSend(view);

    expect(sendMessage).toHaveBeenCalledTimes(1);
    // Nothing was appended locally, so the draft survives for a retry.
    expect(chatMessagesStore.get()).toEqual([]);
    expect(input.value).toBe('direct request');

    view.unmount();
  });

  it('does not restore the direct draft after a post-append failure, so resending cannot duplicate the bubble', async () => {
    const sendMessage = vi.fn(async ({ message }: { message: string }) => {
      // Mirror the optimistic append the local delivery path performs before
      // its outcome is known, then fail with a rejected receipt.
      chatMessagesStore.set([
        ...chatMessagesStore.get(),
        { id: 'optimistic-user-1', role: 'user' as const, content: message, timestamp: Date.now() },
      ]);
      return { ok: false, sessionId: 'direct-session', status: 'rejected' };
    });
    fakeDirectGatewayClient(sendMessage);
    setupDirectConversation();

    const view = renderNode(
      <I18nProvider locale="en">
        <TwoLineComposer initialPrompt="direct request" />
      </I18nProvider>,
    );
    const input = await clickComposerSend(view);

    expect(sendMessage).toHaveBeenCalledTimes(1);
    // The bubble already landed in the transcript: the composer clears its
    // draft instead of restoring text a retry would send a second time.
    expect(chatMessagesStore.get().filter((message) => message.role === 'user')).toHaveLength(1);
    expect(input.value).toBe('');

    view.unmount();
  });

  it('clears session telemetry when switching into a room', () => {
    sessionUsageTelemetryStore.set({
      inputTokens: 100,
      outputTokens: 20,
      totalTokens: 120,
      estimatedCostUsd: null,
      tokensPerSecond: null,
      cacheHitRate: null,
    });
    setStatusStackGroups([
      {
        kind: 'todos',
        title: 'Tasks',
        items: [{ id: 'stale-task', label: 'Stale task', status: 'running' }],
      },
    ]);

    openGroupChatSession('room-2', ['member-session']);

    expect(sessionUsageTelemetryStore.get()).toBeNull();
    expect(statusStackGroupsStore.get()).toEqual([]);
    expect(activeGroupIdStore.get()).toBe('room-2');
    expect(activeGroupMembersStore.get()).toEqual(['member-session']);
  });

  it('keeps the room id separate from the first member session when loading gateway groups', async () => {
    const group = {
      id: 'room-loaded' as GroupSummary['id'],
      name: 'Loaded Room',
      routing: 'everyone' as const,
      sessionIds: ['member-session' as SessionSummary['id']],
      leaderSessionId: 'member-session' as SessionSummary['id'],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const fakeClient = {
      state: 'connected' as const,
      listGroups: async () => ({ groups: [group] }),
    };
    setRendererGatewayClient(fakeClient as unknown as GatewayClient);

    await loadGroupsFromGateway();

    expect(gatewayGroupsStore.get()).toEqual([
      expect.objectContaining({
        id: 'room-loaded',
        title: 'Loaded Room',
        memberIds: ['member-session'],
        leaderId: 'member-session',
      }),
    ]);
    expect(gatewayGroupsStore.get()[0]?.sessionId).toBeUndefined();
  });
});
