// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { reasoningDisplayStore } from '../src/core/settings/DomainRuntimeConsumers';
import {
  activeSessionIdStore,
  botSessionsStore,
  legacyBotsStore,
  sessionsStore,
  streamingSessionIdsStore,
} from '../src/core/session/SessionBus';
import {
  activeGroupIdStore,
  activeGroupMembersStore,
  botsStore as gatewayBotsStore,
  chatMessagesStore,
  chatSessionIdStore,
  chatStreamingStore,
  gatewayGroupsStore,
  gatewaySessionsStore,
} from '../src/core/gateway/GatewayStores';
import type { WorkspaceSession } from '../src/core/session/types';
import { ChatStreamView } from '../src/presentation/zones/workspace/ChatStreamView';

const { sendConversationMessageMock, refreshAssistantAvatarMock } = vi.hoisted(() => ({
  sendConversationMessageMock: vi.fn(),
  refreshAssistantAvatarMock: vi.fn(),
}));

vi.mock('../src/core/conversation/DesktopConversationService', () => ({
  sendConversationMessage: sendConversationMessageMock,
}));

vi.mock('../src/core/personalization/AssistantAvatarStore', () => ({
  refreshAssistantAvatar: refreshAssistantAvatarMock,
}));

vi.mock('../src/core/personalization/useAssistantAvatar', () => ({
  useAssistantAvatar: () => ({
    value: null,
    name: 'Zavorth',
    status: 'ready',
    error: null,
    imageUrl: null,
    resolveImage: () => null,
    setAvatar: async () => true,
    reset: async () => true,
  }),
}));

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

const suppliedRecordsSession: WorkspaceSession = {
  id: 'eng-400',
  title: 'Authoritative runtime records',
  isPinned: false,
  createdAt: 1,
  updatedAt: 2,
  subagents: [],
  activeTasks: [],
  messages: [
    {
      id: 'supplied-user-record',
      role: 'user',
      content: 'Inspect the supplied project record.',
      timestamp: 1,
    },
    {
      id: 'supplied-assistant-record',
      role: 'assistant',
      content: 'The supplied record is ready.',
      thoughts: 'Supplied runtime reasoning trace.',
      thinkingDurationMs: 2400,
      timestamp: 2,
      toolCalls: [
        {
          id: 'supplied-tool-record',
          toolName: 'inspect_supplied_record',
          args: { path: 'controlled.txt' },
          status: 'success',
          result: 'controlled result',
        },
      ],
    },
  ],
};

const reasoningWithoutDurationSession: WorkspaceSession = {
  ...suppliedRecordsSession,
  messages: [
    {
      id: 'reasoning-without-duration',
      role: 'assistant',
      content: 'Reasoning is available without a duration measurement.',
      thoughts: 'Runtime reasoning without fabricated timing.',
      timestamp: 4,
    },
  ],
};

const suppliedTokenomicsSession: WorkspaceSession = {
  ...suppliedRecordsSession,
  messages: [
    {
      id: 'supplied-tokenomics-record',
      role: 'assistant',
      content: 'The supplied telemetry response is ready.',
      timestamp: 3,
      tokenomics: {
        promptTokens: 1200,
        reasoningTokens: 300,
        completionTokens: 200,
        cacheReadTokens: 100,
        costCents: 0.42,
        modelName: 'supplied-model-v1',
      },
    },
  ],
};

const approvalFeedbackSession: WorkspaceSession = {
  ...suppliedRecordsSession,
  messages: [
    {
      id: 'approval-feedback-record',
      role: 'assistant',
      content: 'The runtime is waiting for an approval decision.',
      timestamp: 5,
      approvalRequest: {
        id: 'approval-feedback',
        toolName: 'apply_patch',
        title: 'Apply the proposed patch',
        commandOrDetails: 'Update the controlled file.',
        riskLevel: 'medium',
        blastRadius: 'One controlled file',
        status: 'pending',
      },
    },
  ],
};

const delegatedAgentSession: WorkspaceSession = {
  ...suppliedRecordsSession,
  messages: [
    {
      id: 'delegated-agent-record',
      role: 'assistant',
      content: 'The delegated agent is inspecting the regression.',
      thoughts: 'Delegating the investigation to a specialist.',
      thinkingDurationMs: 1200,
      timestamp: 6,
      toolCalls: [
        {
          id: 'delegated-agent-tool',
          toolName: 'spawn_agent',
          args: {
            agent: 'Researcher',
            task: 'Investigate the regression in the renderer',
          },
          status: 'running',
        },
      ],
    },
  ],
};

describe('ChatStreamView authoritative runtime records', () => {
  beforeEach(() => {
    sendConversationMessageMock.mockReset();
    sendConversationMessageMock.mockResolvedValue({ status: 'dispatched' });
    refreshAssistantAvatarMock.mockReset();
    sessionsStore.set([]);
    botSessionsStore.set([]);
    legacyBotsStore.set([]);
    gatewayBotsStore.set([]);
    gatewayGroupsStore.set([]);
    gatewaySessionsStore.set([]);
    chatMessagesStore.set([]);
    chatSessionIdStore.set(null);
    chatStreamingStore.set(false);
    activeGroupIdStore.set(null);
    activeGroupMembersStore.set(null);
    activeSessionIdStore.set('eng-400');
    streamingSessionIdsStore.set([]);
    reasoningDisplayStore.set(true);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders only store-backed records and tools for eng-400 without demo or invented usage content', () => {
    sessionsStore.set([suppliedRecordsSession]);
    const view = renderNode(
      <I18nProvider locale="en">
        <ChatStreamView sessionId="eng-400" />
      </I18nProvider>,
    );
    const renderedText = () => view.container.textContent ?? '';

    expect(renderedText()).toContain('Inspect the supplied project record.');
    expect(renderedText()).toContain('The supplied record is ready.');
    expect(renderedText()).not.toMatch(/duck|higgsfield|simulator/i);
    expect(renderedText()).not.toContain('Usage 185K tok');
    expect(renderedText()).not.toContain('Usage 454K tok');
    expect(renderedText()).not.toMatch(/\bUsage\b/i);

    const thoughtButton = Array.from(view.container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Thought for'),
    );
    expect(thoughtButton).toBeDefined();
    act(() => thoughtButton?.click());

    expect(renderedText()).toContain('Supplied runtime reasoning trace.');
    expect(renderedText()).toContain('Used inspect_supplied_record');
    expect(renderedText()).toContain('controlled.txt');
    expect(renderedText()).not.toMatch(/duck|higgsfield|simulator/i);

    view.unmount();
  });

  it('renders delegated tool calls as handoff steps with the target and brief', () => {
    sessionsStore.set([delegatedAgentSession]);
    const view = renderNode(
      <I18nProvider locale="en">
        <ChatStreamView sessionId="eng-400" />
      </I18nProvider>,
    );
    const renderedText = () => view.container.textContent ?? '';

    const thoughtButton = Array.from(view.container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Thought for'),
    );
    expect(thoughtButton).toBeDefined();
    act(() => thoughtButton?.click());

    expect(renderedText()).toContain('Handed off');
    expect(renderedText()).toContain('Researcher');
    expect(renderedText()).toContain('Investigate the regression in the renderer');
    expect(renderedText()).not.toContain('Used spawn_agent');

    view.unmount();
  });

  it('refreshes the assistant avatar only after an avatar_set call succeeds, once per call', () => {
    const avatarSession = (status: 'running' | 'success'): WorkspaceSession => ({
      ...suppliedRecordsSession,
      messages: [
        {
          id: 'avatar-user-record',
          role: 'user',
          content: 'Give yourself a fox face.',
          timestamp: 1,
        },
        {
          id: 'avatar-assistant-record',
          role: 'assistant',
          content: 'The avatar is applied.',
          timestamp: 2,
          toolCalls: [
            {
              id: 'avatar-set-call',
              toolName: 'avatar_set',
              args: { action: 'apply', value: 'emoji:🦊' },
              status,
              ...(status === 'success' ? { result: 'Avatar applied.' } : {}),
            },
          ],
        },
      ],
    });

    sessionsStore.set([avatarSession('running')]);
    const view = renderNode(
      <I18nProvider locale="en">
        <ChatStreamView sessionId="eng-400" />
      </I18nProvider>,
    );

    expect(refreshAssistantAvatarMock).not.toHaveBeenCalled();
    expect(view.container.querySelector('[data-testid="assistant-message-avatar"]')).not.toBeNull();

    act(() => {
      sessionsStore.set([avatarSession('success')]);
    });
    expect(refreshAssistantAvatarMock).toHaveBeenCalledTimes(1);

    // The same completed call arriving in a fresh array must not trigger a refetch loop.
    act(() => {
      sessionsStore.set([avatarSession('success')]);
    });
    expect(refreshAssistantAvatarMock).toHaveBeenCalledTimes(1);

    view.unmount();
  });

  it('renders token telemetry when supplied tokenomics exists', () => {
    sessionsStore.set([suppliedTokenomicsSession]);
    const view = renderNode(
      <I18nProvider locale="en">
        <ChatStreamView sessionId="eng-400" />
      </I18nProvider>,
    );
    const renderedText = () => view.container.textContent ?? '';

    expect(renderedText()).toContain('The supplied telemetry response is ready.');
    expect(renderedText()).toContain('supplied-model-v1');
    expect(renderedText()).toContain('1,800 tokens');
    expect(renderedText()).not.toMatch(/\bUsage\b/i);
    expect(renderedText()).not.toMatch(/duck|higgsfield|simulator/i);

    view.unmount();
  });

  it.each([false, true])(
    'does not invent a reasoning duration when streaming=%s and none is supplied',
    (streaming) => {
      sessionsStore.set([reasoningWithoutDurationSession]);
      streamingSessionIdsStore.set(streaming ? ['eng-400'] : []);
      const view = renderNode(
        <I18nProvider locale="en">
          <ChatStreamView sessionId="eng-400" />
        </I18nProvider>,
      );
      const renderedText = view.container.textContent ?? '';

      expect(renderedText).toContain('Thinking Process');
      expect(renderedText).not.toContain('Thought for');
      expect(renderedText).not.toMatch(/\d+(?:\.\d+)?s/);
      expect(renderedText).not.toContain('1.2s');
      expect(renderedText).not.toContain('1.8s');
      expect(renderedText).not.toContain('3.4s');
      const reasoningIcon = view.container.querySelector('svg[viewBox="0 0 100 100"]');
      expect(reasoningIcon?.getAttribute('aria-hidden')).toBe('true');
      expect(reasoningIcon?.getAttribute('aria-label')).toBeNull();

      view.unmount();
    },
  );

  it('does not leak gateway room rows into an ordinary session stream', () => {
    sessionsStore.set([suppliedRecordsSession]);
    gatewayGroupsStore.set([
      {
        id: 'room-stale',
        title: 'Stale room',
        memberIds: ['session-stale'],
        routing: 'everyone',
      },
    ]);
    chatMessagesStore.set([
      {
        id: 'stale-room-row',
        role: 'assistant',
        content: 'This room row belongs to another conversation.',
        author: 'session-stale',
        timestamp: 5,
      },
    ]);

    const view = renderNode(
      <I18nProvider locale="en">
        <ChatStreamView sessionId="eng-400" />
      </I18nProvider>,
    );
    const renderedText = view.container.textContent ?? '';

    expect(renderedText).toContain('The supplied record is ready.');
    expect(renderedText).not.toContain('This room row belongs to another conversation.');
    expect(renderedText).not.toContain('Stale room');

    view.unmount();
  });

  it('sends approval feedback to its originating session through the unified conversation service', async () => {
    sessionsStore.set([approvalFeedbackSession]);
    const view = renderNode(
      <I18nProvider locale="en">
        <ChatStreamView sessionId="eng-400" />
      </I18nProvider>,
    );
    const adjust = Array.from(view.container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Adjust instructions'),
    );
    expect(adjust).toBeDefined();
    act(() => adjust?.click());

    const feedback = view.container.querySelector('#feedback-approval-feedback') as HTMLTextAreaElement;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        feedback,
        'Use the existing approval path.',
      );
      feedback.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const send = Array.from(view.container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Send Instructions'),
    );
    expect(send).toBeDefined();

    await act(async () => {
      send?.click();
      await Promise.resolve();
    });

    expect(sendConversationMessageMock).toHaveBeenCalledExactlyOnceWith({
      message: 'Use the existing approval path.',
      target: expect.objectContaining({
        id: 'eng-400',
        sessionId: 'eng-400',
        kind: 'direct',
        backend: 'local',
      }),
    });
    expect(sessionsStore.get()[0]?.messages[0]?.approvalRequest).toMatchObject({
      status: 'rejected',
      decisionReason: 'Use the existing approval path.',
    });
    view.unmount();
  });
});
