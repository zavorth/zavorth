// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  activeSessionIdStore,
  sessionsStore,
} from '../src/core/session/SessionBus';
import { ChatStreamView } from '../src/presentation/zones/workspace/ChatStreamView';

const { sendConversationMessageMock } = vi.hoisted(() => ({
  sendConversationMessageMock: vi.fn(),
}));

vi.mock('../src/core/conversation/DesktopConversationService', () => ({
  sendConversationMessage: sendConversationMessageMock,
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

const RAW_CONTENT = 'Result: $E = mc^2$ and **bold** text.\n\n```ts\nconst x = 1;\n```';

/**
 * Phase 5 item 4 (real-functioning): the per-message "Raw" toggle swaps the
 * rendered body for the exact source and back, through the real menu.
 */
describe('ChatStreamView raw message view', () => {
  it('toggles exact source view from the message more-menu and back', () => {
    sessionsStore.set([{
      id: 'raw-session',
      title: 'Raw view',
      isPinned: false,
      createdAt: 1,
      updatedAt: 2,
      subagents: [],
      activeTasks: [],
      messages: [
        { id: 'm-user', role: 'user', content: 'Show the formula.', timestamp: 1 },
        { id: 'm-assistant', role: 'assistant', content: RAW_CONTENT, timestamp: 2 },
      ],
    }]);
    activeSessionIdStore.set('raw-session');

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <ChatStreamView />
        </I18nProvider>,
      );
    });

    try {
      const turn = container.querySelector('[data-turn-id="m-assistant"]');
      expect(turn).toBeTruthy();
      expect(turn?.querySelector('[data-testid="math-expression-inline"]')).toBeTruthy();
      expect(container.querySelector('[data-testid="chat-msg-raw"]')).toBeNull();

      const moreButton = turn?.querySelector('[data-testid="chat-msg-more-btn"]') as HTMLButtonElement;
      expect(moreButton).toBeTruthy();
      act(() => {
        moreButton.click();
      });

      const rawItem = document.body.querySelector('[data-testid="chat-msg-action-raw"]') as HTMLButtonElement;
      expect(rawItem).toBeTruthy();
      act(() => {
        rawItem.click();
      });

      const raw = container.querySelector('[data-testid="chat-msg-raw"]');
      expect(raw).toBeTruthy();
      expect(raw?.textContent).toBe(RAW_CONTENT);
      expect(turn?.querySelector('[data-testid="math-expression-inline"]')).toBeNull();

      // Toggle back through the same menu.
      act(() => {
        moreButton.click();
      });
      const rawItemAgain = document.body.querySelector('[data-testid="chat-msg-action-raw"]') as HTMLButtonElement;
      act(() => {
        rawItemAgain.click();
      });
      expect(container.querySelector('[data-testid="chat-msg-raw"]')).toBeNull();
      expect(turn?.querySelector('[data-testid="math-expression-inline"]')).toBeTruthy();
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});
