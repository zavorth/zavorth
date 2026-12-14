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
    const isUser = i % 2 === 0;
    messages.push({
      id: `m-${i}`,
      role: isUser ? 'user' : 'assistant',
      content: isUser ? `Question ${i}?` : `Answer ${i} with $x^2$ math.`,
      timestamp: 1_700_000_000_000 + i,
    });
  }
  return messages;
}

function sessionWith(messages: ReturnType<typeof buildMessages>) {
  return {
    id: 'probe-session',
    title: 'Probe',
    isPinned: false,
    createdAt: 1,
    updatedAt: 2,
    subagents: [],
    activeTasks: [],
    messages,
  };
}

/**
 * Phase 5 item 1 (real-functioning): appending one message to a long
 * transcript must not rebuild the settled turns — their DOM nodes stay
 * identical and their KaTeX output stays mounted, while the new turn
 * appears. (Render-count proof for the memo layer itself lives in
 * `rich-message-body-memo` in the UI package.)
 */
describe('ChatStreamView transcript stability', () => {
  it('keeps settled turn nodes identical when a new message is appended', () => {
    const base = buildMessages(60);
    sessionsStore.set([sessionWith(base)]);
    activeSessionIdStore.set('probe-session');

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

    const turnsBefore = container.querySelectorAll('[data-turn-id]');
    const mathBefore = container.querySelectorAll('[data-testid="math-expression-inline"]');
    // Scroll virtualization mounts only the visible slice (bottom-anchored
    // while following), so fewer than all 60 turns are in the DOM.
    expect(turnsBefore.length).toBeGreaterThan(0);
    expect(turnsBefore.length).toBeLessThan(60);
    expect(mathBefore.length).toBeGreaterThan(0);
    const nodeById = new Map<string, Element>();
    turnsBefore.forEach((el) => nodeById.set(el.getAttribute('data-turn-id') || '', el));

    act(() => {
      sessionsStore.set([{
        ...sessionWith(base),
        updatedAt: 3,
        messages: [...base, { id: 'm-new', role: 'user', content: 'One more question?', timestamp: 1_700_000_999_999 }],
      }]);
    });

    const turnsAfter = container.querySelectorAll('[data-turn-id]');
    expect(turnsAfter.length).toBeLessThanOrEqual(61);
    expect(container.querySelector('[data-turn-id="m-new"]')).toBeTruthy();
    // Every settled turn kept its exact DOM node (no remount churn).
    turnsAfter.forEach((el) => {
      const id = el.getAttribute('data-turn-id') || '';
      const previous = nodeById.get(id);
      if (previous) {
        expect(el).toBe(previous);
      }
    });
    // The bottom-anchored slice may drop at most the turns pushed out by
    // the newly appended message; mounted math elsewhere stays mounted.
    expect(container.querySelectorAll('[data-testid="math-expression-inline"]').length)
      .toBeGreaterThanOrEqual(Math.max(0, mathBefore.length - 1));

    act(() => root.unmount());
    container.remove();
  });
});
