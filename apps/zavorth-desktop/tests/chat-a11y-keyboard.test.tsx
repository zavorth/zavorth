// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';
import { $desktopWidgets, upsertDesktopWidget } from '@/core/prism/widgetsStore';
import { QuizRenderer } from '@/presentation/zones/workspace/prism/native/QuizRenderer';
import { ChoiceRenderer } from '@/presentation/zones/workspace/prism/native/ChoiceRenderer';
import { PrismWidgetCard } from '@/presentation/zones/workspace/prism/PrismWidgetCard';
import {
  buildAssistantCompletionAnnouncement,
  ChatStreamView,
} from '@/presentation/zones/workspace/ChatStreamView';
import {
  activeSessionIdStore,
  sessionsStore,
} from '../src/core/session/SessionBus';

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

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

function render(ui: React.ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(<I18nProvider locale="en">{ui}</I18nProvider>);
  });
  return container;
}

function buildWidget(overrides: Partial<DesktopWidgetSpec> = {}): DesktopWidgetSpec {
  return {
    id: 'a11y-widget',
    title: 'Model output',
    createdAt: 0,
    updatedAt: 0,
    state: {},
    ...overrides,
  };
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    act(() => root.unmount());
  }
  document.body.innerHTML = '';
  $desktopWidgets.set({});
});

function pressKey(target: Element, key: string): void {
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
}

describe('assistant completion announcement (aria-live)', () => {
  it('summarizes the last assistant message as plain speech text', () => {
    const announcement = buildAssistantCompletionAnnouncement([
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: '**Done.** All `contracts` are $ready$.' },
    ]);
    expect(announcement).toBeTruthy();
    expect(announcement).toContain('Done.');
    expect(announcement).not.toContain('**');
  });

  it('returns null when there is no assistant reply to announce', () => {
    expect(buildAssistantCompletionAnnouncement([])).toBeNull();
    expect(buildAssistantCompletionAnnouncement([{ role: 'user', content: 'hi' }])).toBeNull();
    expect(buildAssistantCompletionAnnouncement([{ role: 'assistant', content: '  ' }])).toBeNull();
  });

  it('truncates very long replies for the announcer', () => {
    const announcement = buildAssistantCompletionAnnouncement([
      { role: 'assistant', content: 'word '.repeat(200) },
    ]);
    expect(announcement).toBeTruthy();
    expect((announcement as string).length).toBeLessThanOrEqual(180);
    expect((announcement as string).endsWith('…')).toBe(true);
  });

  it('mounts a polite live region in the transcript', () => {
    sessionsStore.set([{
      id: 'a11y-session',
      title: 'A11y',
      isPinned: false,
      createdAt: 1,
      updatedAt: 2,
      subagents: [],
      activeTasks: [],
      messages: [
        { id: 'm1', role: 'user', content: 'Hello?', timestamp: 1 },
        { id: 'm2', role: 'assistant', content: 'Hello there.', timestamp: 2 },
      ],
    }]);
    activeSessionIdStore.set('a11y-session');

    const container = render(<ChatStreamView />);
    const announcer = container.querySelector('[data-testid="chat-live-announcer"]');
    expect(announcer).toBeTruthy();
    expect(announcer?.getAttribute('aria-live')).toBe('polite');
    expect(announcer?.getAttribute('aria-atomic')).toBe('true');
  });
});

describe('prism widget keyboard navigation', () => {
  it('moves focus between quiz options with arrow keys and Home/End', () => {
    const widget = buildWidget({
      template: 'quiz',
      report: {
        questions: [{
          id: 'q1',
          question: 'Pick one',
          options: [
            { id: 'a', title: 'Alpha' },
            { id: 'b', title: 'Beta' },
            { id: 'g', title: 'Gamma' },
          ],
        }],
      },
    });
    const container = render(<QuizRenderer widget={widget} onSendIntent={vi.fn()} />);
    const options = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-prism-option]'));
    expect(options).toHaveLength(3);

    act(() => {
      options[0]?.focus();
    });
    expect(document.activeElement).toBe(options[0]);

    pressKey(options[0]!, 'ArrowDown');
    expect(document.activeElement).toBe(options[1]);

    pressKey(options[1]!, 'ArrowDown');
    expect(document.activeElement).toBe(options[2]);

    pressKey(options[2]!, 'ArrowUp');
    expect(document.activeElement).toBe(options[1]);

    pressKey(options[1]!, 'End');
    expect(document.activeElement).toBe(options[2]);

    pressKey(options[2]!, 'Home');
    expect(document.activeElement).toBe(options[0]);
  });

  it('moves focus between choice options with arrow keys', () => {
    const widget = buildWidget({
      template: 'interactive-choice',
      report: {
        question: 'Choose',
        options: [
          { id: 'x', title: 'Xray' },
          { id: 'y', title: 'Yankee' },
        ],
      },
    });
    const container = render(<ChoiceRenderer widget={widget} onSendIntent={vi.fn()} />);
    const options = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-prism-option]'));
    expect(options).toHaveLength(2);

    act(() => {
      options[0]?.focus();
    });
    pressKey(options[0]!, 'ArrowDown');
    expect(document.activeElement).toBe(options[1]);
  });

  it('expands a collapsed widget card with Enter on its header', () => {
    const widget = buildWidget({
      id: 'a11y-card',
      template: 'metric-card',
      report: { title: 'Score', value: '42' },
    });
    upsertDesktopWidget(widget);
    const container = render(<PrismWidgetCard spec={widget} variant="inline" onIntent={vi.fn()} />);

    const trigger = container.querySelector('[data-testid="prism-widget-actions-trigger"]') as HTMLButtonElement;
    expect(trigger).toBeTruthy();
    act(() => {
      trigger.click();
    });
    const collapseButton = container.querySelector('[data-testid="prism-widget-collapse"]') as HTMLButtonElement;
    expect(collapseButton).toBeTruthy();
    act(() => {
      collapseButton.click();
    });

    const collapsedHeader = container.querySelector('[role="button"][aria-expanded="false"]') as HTMLElement;
    expect(collapsedHeader).toBeTruthy();
    expect(collapsedHeader.tabIndex).toBe(0);

    pressKey(collapsedHeader, 'Enter');
    expect(container.querySelector('[role="button"][aria-expanded="false"]')).toBeNull();
  });
});
