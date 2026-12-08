import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, afterEach } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  $sessionDrafts,
  clearSessionDraft,
  getSessionDraft,
  hasSessionDraft,
  resetSessionDraftStoreForTests,
  setSessionDraft,
} from '../src/core/composer/sessionDraftStore';
import {
  ConversationTimelineRail,
  extractTimelineTurns,
  formatTimelineSpan,
} from '../src/presentation/zones/workspace/ConversationTimelineRail';

describe('Desktop UX — Per-Session Draft Pencil & Conversation Timeline Rail', () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  afterEach(async () => {
    resetSessionDraftStoreForTests();
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    if (container) {
      container.remove();
      container = null;
    }
  });

  it('tracks non-empty unsent drafts per session and ignores whitespace-only drafts', () => {
    expect(hasSessionDraft($sessionDrafts.get(), 'sess-a')).toBe(false);

    setSessionDraft('sess-a', '   \n\t ');
    expect(hasSessionDraft($sessionDrafts.get(), 'sess-a')).toBe(false);

    setSessionDraft('sess-a', 'Finish refactoring timeline rail');
    expect(getSessionDraft('sess-a')).toBe('Finish refactoring timeline rail');
    expect(hasSessionDraft($sessionDrafts.get(), 'sess-a')).toBe(true);
    expect(hasSessionDraft($sessionDrafts.get(), 'sess-b')).toBe(false);

    clearSessionDraft('sess-a');
    expect(hasSessionDraft($sessionDrafts.get(), 'sess-a')).toBe(false);
    expect(getSessionDraft('sess-a')).toBe('');
  });

  it('extracts user turns, formats time span, renders hover popover, and jumps on click', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const base = new Date('2026-12-06T13:06:00Z').getTime();
    const messages = [
      { id: 'u1', role: 'user', content: 'Audit sidebar draft indicator', timestamp: base },
      { id: 'a1', role: 'assistant', content: 'Inspecting sidebar...', timestamp: base + 10_000 },
      { id: 'u2', role: 'user', content: 'Add vertical conversation timeline rail', timestamp: base + 39 * 60_000 },
      { id: 'a2', role: 'assistant', content: 'Done!', timestamp: base + 40 * 60_000 },
    ];

    const turns = extractTimelineTurns(messages);
    expect(turns).toHaveLength(2);
    expect(formatTimelineSpan(turns, 'en')).toContain('–');

    const jumpedTo: string[] = [];
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(
        <I18nProvider locale="en">
          <ConversationTimelineRail
            sessionTitle="Refining UI features and Swarm Studio"
            messages={messages}
            activeMessageId="u2"
            locale="en"
            onJumpToMessage={(id) => jumpedTo.push(id)}
          />
        </I18nProvider>,
      );
    });

    const rail = container.querySelector('[data-testid="conversation-timeline-rail"]');
    expect(rail).not.toBeNull();
    expect(container.querySelector('[data-testid="conversation-timeline-popover"]')).toBeNull();

    // Hover the rail to open the rich timeline scrubber card
    await act(async () => {
      rail?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });

    const popover = container.querySelector('[data-testid="conversation-timeline-popover"]');
    expect(popover).not.toBeNull();
    expect(popover?.textContent).toContain('Refining UI features and Swarm Studio');
    expect(popover?.textContent).toContain('2 turns');
    expect(popover?.textContent).toContain('Audit sidebar draft indicator');

    const row1 = container.querySelector<HTMLButtonElement>('[data-testid="timeline-row-u1"]');
    expect(row1).not.toBeNull();
    await act(async () => {
      row1?.click();
    });

    expect(jumpedTo).toEqual(['u1']);
  });
});
