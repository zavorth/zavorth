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

function buildMessages(count: number) {
  const messages = [];
  for (let i = 0; i < count; i += 1) {
    messages.push({
      id: `m-${i}`,
      role: i % 2 === 0 ? 'user' : 'assistant',
      content: `Message ${i} body.`,
      timestamp: 1_700_000_000_000 + i,
    });
  }
  return messages;
}

/**
 * Phase 5 item 1 (real-functioning): a 200-message transcript mounts only
 * the visible window (the tail, while following), preserves total scroll
 * height with spacers, and mounts a jumped-to turn that was virtualized out.
 */
describe('ChatStreamView scroll virtualization', () => {
  it('mounts only the tail window and can jump to a virtualized turn', async () => {
    sessionsStore.set([{
      id: 'virt-session',
      title: 'Virtualized',
      isPinned: false,
      createdAt: 1,
      updatedAt: 2,
      subagents: [],
      activeTasks: [],
      messages: buildMessages(200),
    }]);
    activeSessionIdStore.set('virt-session');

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
      const mounted = container.querySelectorAll('[data-turn-id]');
      // The whole visible window is 120 turns; virtualization mounts a slice.
      expect(mounted.length).toBeLessThan(40);
      expect(mounted.length).toBeGreaterThan(0);
      // Bottom anchored while following: the last turn is mounted...
      expect(container.querySelector('[data-turn-id="m-199"]')).toBeTruthy();
      // ...and earlier window turns are represented by the top spacer.
      expect(container.querySelector('[data-turn-id="m-80"]')).toBeNull();
      const spacers = Array.from(container.querySelectorAll<HTMLElement>('[aria-hidden="true"]'))
        .filter((el) => el.style.height.endsWith('px'));
      expect(spacers.length).toBeGreaterThan(0);
      expect(Math.max(...spacers.map((el) => parseFloat(el.style.height)))).toBeGreaterThan(0);

      // Jump to a turn inside the window but outside the mounted slice.
      await act(async () => {
        window.dispatchEvent(new CustomEvent('zavorth:focus-message', {
          detail: { sessionId: 'virt-session', messageId: 'm-85' },
        }));
        await new Promise((resolve) => setTimeout(resolve, 60));
      });
      expect(container.querySelector('[data-turn-id="m-85"]')).toBeTruthy();
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});
