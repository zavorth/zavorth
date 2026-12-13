import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  askSideQuery,
  extractLatestAssistantText,
  parseSideQueryCommand,
} from '../src/core/conversation/DesktopConversationService';
import {
  $activeSideQuery,
  resetPreviewOverlayStoreForTests,
  setActiveSideQuery,
} from '../src/core/workspace/previewOverlayStore';
import { I18nProvider } from '@zavorth/ui';
import { SideQueryCard } from '../src/presentation/zones/workspace/SideQueryCard';

describe('/btw side query', () => {
  afterEach(() => {
    resetPreviewOverlayStoreForTests();
  });

  it('parses only a leading /btw command', () => {
    expect(parseSideQueryCommand('/btw what is x?')).toBe('what is x?');
    expect(parseSideQueryCommand('/btw')).toBe('');
    expect(parseSideQueryCommand('hello /btw there')).toBeNull();
    expect(parseSideQueryCommand('/btwxyz')).toBeNull();
  });

  it('extracts the latest assistant text from gateway history shapes', () => {
    expect(extractLatestAssistantText({
      gateway: {
        snapshot: {
          messages: [
            { role: 'user', content: 'q' },
            { role: 'assistant', content: 'first answer' },
            { role: 'assistant', content: 'latest answer' },
          ],
        },
      },
    })).toBe('latest answer');
    expect(extractLatestAssistantText({ gateway: { snapshot: { messages: [{ role: 'user', content: 'q' }] } } })).toBe('');
  });

  it('answers through an ephemeral session and cleans it up', async () => {
    const sendMessage = vi.fn(async () => ({ ok: true }));
    const deleteSession = vi.fn(async () => undefined);
    let historyCalls = 0;
    const result = await askSideQuery('What is x?', {
      createSession: async () => 'eph-1',
      sendMessage,
      deleteSession,
      pollIntervalMs: 1,
      timeoutMs: 5000,
      getHistory: async () => {
        historyCalls += 1;
        if (historyCalls === 1) {
          return { gateway: { snapshot: { messages: [{ role: 'user', content: 'What is x?' }] } } };
        }
        return {
          gateway: {
            snapshot: {
              messages: [
                { role: 'user', content: 'What is x?' },
                { role: 'assistant', content: 'Side answer' },
              ],
            },
          },
        };
      },
    });

    expect(result.status).toBe('ready');
    expect(result.answer).toBe('Side answer');
    expect($activeSideQuery.get()?.status).toBe('ready');
    expect(sendMessage).toHaveBeenCalledWith('eph-1', 'What is x?');
    expect(deleteSession).toHaveBeenCalledWith('eph-1');
  });

  it('records an error state on timeout and still cleans up', async () => {
    const deleteSession = vi.fn(async () => undefined);
    const result = await askSideQuery('What is x?', {
      createSession: async () => 'eph-2',
      sendMessage: async () => ({ ok: true }),
      deleteSession,
      pollIntervalMs: 1,
      timeoutMs: 25,
      getHistory: async () => ({ gateway: { snapshot: { messages: [{ role: 'user', content: 'What is x?' }] } } }),
    });

    expect(result.status).toBe('error');
    expect(result.error).toContain('timed out');
    expect($activeSideQuery.get()?.status).toBe('error');
    expect(deleteSession).toHaveBeenCalledWith('eph-2');
  });

  it('renders the side query card and dismisses it', () => {
    setActiveSideQuery({
      id: 'side-test',
      query: 'What is x?',
      answer: 'Side answer',
      status: 'ready',
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      act(() => {
        root.render(
          <I18nProvider locale="en">
            <SideQueryCard />
          </I18nProvider>,
        );
      });
      expect(container.querySelector('[data-testid="side-query-answer"]')?.textContent).toBe('Side answer');
      const dismiss = container.querySelector('[data-testid="side-query-dismiss"]') as HTMLButtonElement;
      act(() => {
        dismiss.click();
      });
      expect($activeSideQuery.get()).toBeNull();
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });
});
