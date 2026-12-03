// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  activeProfileIdStore,
  setActiveProfileId,
  writeScopedSetting,
} from '../src/core/settings/ScopedSettingsStore';
import {
  reasoningDisplayStore,
  startReasoningDisplayPreferenceSync,
} from '../src/core/settings/DomainRuntimeConsumers';
import {
  activeSessionIdStore,
  botGroupsStore,
  botSessionsStore,
  botsStore,
  isStreamingStore,
  sessionsStore,
} from '../src/core/session/SessionBus';
import type { WorkspaceSession } from '../src/core/session/types';
import { ChatStreamView } from '../src/presentation/zones/workspace/ChatStreamView';
import {
  DOMAIN_PANEL_DEFINITIONS,
  ManagedDomainPanel,
} from '../src/presentation/zones/settings/panels/ManagedDomainPanels';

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

const reasoningSession: WorkspaceSession = {
  id: 'reasoning-session',
  title: 'Reasoning preference',
  isPinned: false,
  createdAt: 1,
  updatedAt: 2,
  subagents: [],
  activeTasks: [],
  messages: [
    {
      id: 'reasoning-only',
      role: 'assistant',
      content: 'Visible reasoning answer',
      thoughts: 'Private reasoning trace',
      timestamp: 1,
    },
    {
      id: 'reasoning-with-tool',
      role: 'assistant',
      content: 'Visible tool answer',
      thoughts: 'Tool reasoning trace',
      timestamp: 2,
      toolCalls: [
        {
          id: 'read-call',
          toolName: 'read_file',
          args: { path: 'src/example.ts' },
          status: 'success',
          result: 'file contents',
        },
      ],
    },
  ],
};

describe('Chat reasoning display preference', () => {
  beforeEach(() => {
    localStorage.clear();
    setActiveProfileId('default');
    reasoningDisplayStore.set(true);
    sessionsStore.set([reasoningSession]);
    botSessionsStore.set([]);
    botsStore.set([]);
    botGroupsStore.set([]);
    activeSessionIdStore.set(reasoningSession.id);
    isStreamingStore.set(false);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('applies the real Settings control to reasoning without hiding tool execution or answers', async () => {
    const chatDefinition = DOMAIN_PANEL_DEFINITIONS.find((definition) => definition.id === 'chat');
    expect(chatDefinition).toBeDefined();
    const view = renderNode(
      <I18nProvider locale="en">
        <ManagedDomainPanel definition={chatDefinition!} />
        <ChatStreamView sessionId={reasoningSession.id} />
      </I18nProvider>,
    );

    const thoughtButtons = () => Array.from(view.container.querySelectorAll('button'))
      .filter((button) => button.textContent?.includes('Thinking Process'));
    expect(thoughtButtons()).toHaveLength(2);
    act(() => thoughtButtons().forEach((button) => button.click()));
    expect(view.container.textContent).toContain('Private reasoning trace');
    expect(view.container.textContent).toContain('Tool reasoning trace');
    expect(view.container.textContent).toContain('Used read_file');

    const preference = view.container.querySelector(
      '[data-testid="setting-input-chat.show_reasoning"]',
    ) as HTMLInputElement;
    expect(preference.checked).toBe(true);
    await act(async () => {
      preference.click();
      await Promise.resolve();
    });

    expect(preference.checked).toBe(false);
    expect(reasoningDisplayStore.get()).toBe(false);
    expect(thoughtButtons()).toHaveLength(1);
    expect(view.container.textContent).not.toContain('Private reasoning trace');
    expect(view.container.textContent).not.toContain('Tool reasoning trace');
    expect(view.container.textContent).toContain('Used read_file');
    expect(view.container.textContent).toContain('Visible reasoning answer');
    expect(view.container.textContent).toContain('Visible tool answer');
    expect(localStorage.getItem('zavorth.profile.default.settings.chat.show_reasoning')).toBe('false');
    view.unmount();
  }, 30_000);

  it('rehydrates the active profile preference and follows authoritative profile switches', () => {
    writeScopedSetting('chat.show_reasoning', false, { scope: 'profile', profileId: 'default' });
    writeScopedSetting('chat.show_reasoning', true, { scope: 'profile', profileId: 'other' });
    reasoningDisplayStore.set(true);

    const stop = startReasoningDisplayPreferenceSync();
    expect(reasoningDisplayStore.get()).toBe(false);

    setActiveProfileId('other');
    expect(activeProfileIdStore.get()).toBe('other');
    expect(reasoningDisplayStore.get()).toBe(true);

    setActiveProfileId('default');
    expect(reasoningDisplayStore.get()).toBe(false);
    stop();

    setActiveProfileId('other');
    expect(reasoningDisplayStore.get()).toBe(false);
  });
});
