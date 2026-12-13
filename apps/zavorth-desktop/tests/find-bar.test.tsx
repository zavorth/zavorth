// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import type { FindInPagePort, FindInPageResult } from '@zavorth/core';
import { FindBar } from '../src/presentation/zones/chrome/FindBar';
import { findBarOpenStore, findBarQueryStore } from '../src/core/shell/LayoutBus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const originalDesktop = window.zavorthDesktop;
const roots: Root[] = [];
let foundListener: ((result: FindInPageResult) => void) | undefined;

function render(ui: React.ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => root.render(ui));
  return container;
}

beforeEach(() => {
  foundListener = undefined;
  findBarOpenStore.set(true);
  findBarQueryStore.set('zavorth');
  window.zavorthDesktop = {
    platform: 'win32',
    version: 'test',
    ipcInvoke: async () => null,
    ipcSend: async () => {},
    ipcOn: () => () => {},
    ipcOff: () => {},
    onFoundInPage: (listener) => {
      foundListener = listener;
      return () => {
        foundListener = undefined;
      };
    },
  };
});

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = '';
  window.zavorthDesktop = originalDesktop;
  findBarOpenStore.set(false);
  findBarQueryStore.set('');
  vi.restoreAllMocks();
});

describe('FindBar match counter and race-safe inert lifecycle', () => {
  it('stays neutral for a cleared query even when a stale result arrives', async () => {
    let startSeq = 0;
    const port: FindInPagePort = {
      start: vi.fn(async () => ++startSeq),
      next: vi.fn(async () => 2),
      previous: vi.fn(async () => 3),
      stop: vi.fn(async () => {}),
    };
    const container = render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <FindBar port={port} />
      </I18nProvider>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    const count = container.querySelector('[data-testid="find-bar-count"]')!;
    const previous = container.querySelector('[data-testid="find-bar-prev"]') as HTMLButtonElement;
    const next = container.querySelector('[data-testid="find-bar-next"]') as HTMLButtonElement;

    act(() => {
      foundListener?.({ requestId: 1, activeMatchOrdinal: 2, matches: 3, finalUpdate: true });
    });
    expect(count.textContent).toBe('2/3');
    expect(previous.disabled).toBe(false);
    expect(next.disabled).toBe(false);

    await act(async () => {
      findBarQueryStore.set('');
      await Promise.resolve();
    });
    expect(count.textContent).toBe('');
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(true);
    expect(port.stop).toHaveBeenCalledWith('clearSelection');

    act(() => {
      foundListener?.({ requestId: 1, activeMatchOrdinal: 1, matches: 1, finalUpdate: true });
    });
    expect(count.textContent).toBe('');
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(true);

    await act(async () => {
      findBarQueryStore.set('next query');
      await Promise.resolve();
    });
    expect(count.textContent).toBe('0/0');
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(true);

    act(() => next.click());
    expect(port.next).not.toHaveBeenCalled();

    act(() => {
      foundListener?.({ requestId: 2, activeMatchOrdinal: 1, matches: 4, finalUpdate: true });
    });
    expect(count.textContent).toBe('1/4');
    expect(previous.disabled).toBe(false);
    expect(next.disabled).toBe(false);
  });

  it('keeps the input inert past synchronous requestId return until native found-in-page finalUpdate settles', async () => {
    let resolveStart: ((id: number) => void) | undefined;
    const startSpy = vi.fn(
      () =>
        new Promise<number>((resolve) => {
          resolveStart = resolve;
        }),
    );
    const port: FindInPagePort = {
      start: startSpy,
      next: vi.fn(async () => 2),
      previous: vi.fn(async () => 3),
      stop: vi.fn(async () => {}),
    };
    const container = render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <FindBar port={port} />
      </I18nProvider>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    const input = container.querySelector('[data-testid="find-bar-input"]') as HTMLInputElement;
    input.focus();
    input.setSelectionRange(2, 5);

    await act(async () => {
      findBarQueryStore.set('NO_MATCH_SENTINEL_XYZ_987');
      await Promise.resolve();
    });
    expect(input.inert).toBe(true);

    // Resolving requestId alone MUST NOT clear inert before native found-in-page settles!
    await act(async () => {
      resolveStart?.(99);
      await Promise.resolve();
    });
    expect(input.inert).toBe(true);

    // Intermediate non-final update also keeps input inert.
    act(() => {
      foundListener?.({ requestId: 99, activeMatchOrdinal: 0, matches: 0, finalUpdate: false });
    });
    expect(input.inert).toBe(true);

    // Actual finalUpdate settles the native find boundary and restores inert=false + focus.
    act(() => {
      foundListener?.({ requestId: 99, activeMatchOrdinal: 0, matches: 0, finalUpdate: true });
    });
    expect(input.inert).toBe(false);
    expect(document.activeElement).toBe(input);
  });

  it('wraps both previous/next button clicks and keyboard navigation in the inert lifecycle until settled', async () => {
    let nextId = 10;
    const port: FindInPagePort = {
      start: vi.fn(async () => 1),
      next: vi.fn(async () => ++nextId),
      previous: vi.fn(async () => ++nextId),
      stop: vi.fn(async () => {}),
    };
    const container = render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <FindBar port={port} />
      </I18nProvider>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    const input = container.querySelector('[data-testid="find-bar-input"]') as HTMLInputElement;
    const previousBtn = container.querySelector('[data-testid="find-bar-prev"]') as HTMLButtonElement;
    const nextBtn = container.querySelector('[data-testid="find-bar-next"]') as HTMLButtonElement;
    const count = container.querySelector('[data-testid="find-bar-count"]')!;

    act(() => {
      foundListener?.({ requestId: 1, activeMatchOrdinal: 1, matches: 4, finalUpdate: true });
    });
    expect(input.inert).toBe(false);
    expect(count.textContent).toBe('1/4');

    // Click Next button -> input becomes inert until requestId 11 settles.
    await act(async () => {
      nextBtn.click();
      await Promise.resolve();
    });
    expect(port.next).toHaveBeenCalledWith('zavorth');
    expect(input.inert).toBe(true);

    act(() => {
      foundListener?.({ requestId: 11, activeMatchOrdinal: 2, matches: 4, finalUpdate: true });
    });
    expect(input.inert).toBe(false);
    expect(count.textContent).toBe('2/4');

    // Click Previous button -> input becomes inert until requestId 12 settles.
    await act(async () => {
      previousBtn.click();
      await Promise.resolve();
    });
    expect(port.previous).toHaveBeenCalledWith('zavorth');
    expect(input.inert).toBe(true);

    act(() => {
      foundListener?.({ requestId: 12, activeMatchOrdinal: 1, matches: 4, finalUpdate: true });
    });
    expect(input.inert).toBe(false);
    expect(count.textContent).toBe('1/4');

    // Keyboard Enter while input focused -> inert until requestId 13 settles, then restores focus.
    input.focus();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
      await Promise.resolve();
    });
    expect(input.inert).toBe(true);

    act(() => {
      foundListener?.({ requestId: 13, activeMatchOrdinal: 2, matches: 4, finalUpdate: true });
    });
    expect(input.inert).toBe(false);
    expect(document.activeElement).toBe(input);
    expect(count.textContent).toBe('2/4');

    // Keyboard Shift+Enter -> previous inert until requestId 14 settles, then restores focus.
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', shiftKey: true, bubbles: true }),
      );
      await Promise.resolve();
    });
    expect(input.inert).toBe(true);

    act(() => {
      foundListener?.({ requestId: 14, activeMatchOrdinal: 1, matches: 4, finalUpdate: true });
    });
    expect(input.inert).toBe(false);
    expect(document.activeElement).toBe(input);
    expect(count.textContent).toBe('1/4');
  });

  it('correlates requestId so late non-blank results from query A cannot overwrite query B', async () => {
    let resolveB!: (id: number) => void;
    let callCount = 0;
    const port: FindInPagePort = {
      start: vi.fn(() => {
        callCount += 1;
        if (callCount === 1) return Promise.resolve(101);
        return new Promise<number>((resolve) => {
          resolveB = resolve;
        });
      }),
      next: vi.fn(async () => 200),
      previous: vi.fn(async () => 201),
      stop: vi.fn(async () => {}),
    };

    const container = render(
      <I18nProvider locale="en" catalog={EN_MESSAGES}>
        <FindBar port={port} />
      </I18nProvider>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    const input = container.querySelector('[data-testid="find-bar-input"]') as HTMLInputElement;
    const count = container.querySelector('[data-testid="find-bar-count"]')!;

    // Switch quickly to non-blank query B before query A finishes.
    await act(async () => {
      findBarQueryStore.set('query-b');
      await Promise.resolve();
    });
    expect(input.inert).toBe(true);

    // Late result from query A (requestId 101) arrives while query B's start is still in flight.
    act(() => {
      foundListener?.({ requestId: 101, activeMatchOrdinal: 3, matches: 9, finalUpdate: true });
    });
    expect(count.textContent).toBe('0/0');
    expect(input.inert).toBe(true);

    // Query B gets requestId 102; another stale result from 101 arrives -> still rejected!
    await act(async () => {
      resolveB(102);
      await Promise.resolve();
    });
    act(() => {
      foundListener?.({ requestId: 101, activeMatchOrdinal: 4, matches: 9, finalUpdate: true });
    });
    expect(count.textContent).toBe('0/0');
    expect(input.inert).toBe(true);

    // Actual result for query B (requestId 102) arrives -> commits and clears inert!
    act(() => {
      foundListener?.({ requestId: 102, activeMatchOrdinal: 1, matches: 2, finalUpdate: true });
    });
    expect(count.textContent).toBe('1/2');
    expect(input.inert).toBe(false);
  });

  it('electron find-in-page handlers suppress stale requestId events and stop-cleared results', async () => {
    vi.resetModules();
    const ipcHandlers = new Map<string, (...args: unknown[]) => unknown>();
    const sent: Array<{ channel: string; payload: unknown }> = [];
    let onFoundCb: ((event: unknown, result: FindInPageResult) => void) | undefined;
    let nextNativeId = 0;

    const mockWebContents = {
      id: 77,
      isDestroyed: () => false,
      findInPage: vi.fn(() => ++nextNativeId),
      stopFindInPage: vi.fn(),
      send: (channel: string, payload: unknown) => {
        sent.push({ channel, payload });
      },
      on: vi.fn((ev: string, cb: (event: unknown, result: FindInPageResult) => void) => {
        if (ev === 'found-in-page') onFoundCb = cb;
      }),
      removeListener: vi.fn(),
    };
    const mockWindow = {
      isDestroyed: () => false,
      webContents: mockWebContents,
      once: vi.fn(),
    };

    vi.doMock('electron', () => ({
      BrowserWindow: {
        fromWebContents: () => mockWindow,
      },
      ipcMain: {
        handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
          ipcHandlers.set(channel, fn);
        },
        removeHandler: (channel: string) => {
          ipcHandlers.delete(channel);
        },
      },
    }));

    const { registerFindInPageHandlers, registerFindInPageWindow } = await import(
      '../electron/find-in-page.js'
    );
    const { IPC_CHANNELS } = await import('../src/core/contracts/IpcContracts.js');

    const cleanupWindow = registerFindInPageWindow(mockWindow as never);
    const cleanupHandlers = registerFindInPageHandlers();

    try {
      const startHandler = ipcHandlers.get(IPC_CHANNELS.FIND_IN_PAGE_START)!;
      const nextHandler = ipcHandlers.get(IPC_CHANNELS.FIND_IN_PAGE_NEXT)!;
      const stopHandler = ipcHandlers.get(IPC_CHANNELS.FIND_IN_PAGE_STOP)!;
      const fakeEvent = { sender: mockWebContents };

      const id1 = startHandler(fakeEvent, 'alpha') as number;
      const id2 = startHandler(fakeEvent, 'beta') as number;
      expect(id1).toBe(1);
      expect(id2).toBe(2);

      // Stale event from requestId=1 is dropped in main process before forwarding.
      onFoundCb?.({}, { requestId: 1, activeMatchOrdinal: 1, matches: 5, finalUpdate: true });
      expect(sent).toHaveLength(0);

      // Active event for requestId=2 is forwarded.
      onFoundCb?.({}, { requestId: 2, activeMatchOrdinal: 1, matches: 2, finalUpdate: true });
      expect(sent).toHaveLength(1);
      expect(sent[0].payload).toEqual({
        requestId: 2,
        activeMatchOrdinal: 1,
        matches: 2,
        finalUpdate: true,
      });

      const id3 = nextHandler(fakeEvent) as number;
      expect(id3).toBe(3);
      stopHandler(fakeEvent, 'clearSelection');
      onFoundCb?.({}, { requestId: 3, activeMatchOrdinal: 2, matches: 2, finalUpdate: true });
      expect(sent).toHaveLength(1);
    } finally {
      cleanupHandlers();
      cleanupWindow();
      vi.doUnmock('electron');
    }
  });
});
