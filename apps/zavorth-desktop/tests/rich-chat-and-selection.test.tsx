// @vitest-environment jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import React, { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  I18nProvider,
  computeNextRevealedLength,
  snapToWordBoundary,
  computeSelectionBarPosition,
  SelectionActionsBar,
  RichMessageBody,
} from '@zavorth/ui';

describe('useStreamingReveal pure helpers', () => {
  it('advances revealed count proportionally to elapsedMs and clamps to targetLength', () => {
    expect(computeNextRevealedLength(0, 20, 100, 120)).toBe(12);
    expect(computeNextRevealedLength(0, 100, 100, 120)).toBe(26);
    expect(computeNextRevealedLength(95, 100, 500, 120)).toBe(100);
    expect(computeNextRevealedLength(10, 10, 100, 120)).toBe(10);
    expect(computeNextRevealedLength(10, 50, 0, 120)).toBe(10);
  });

  it('snaps forward to the next whitespace boundary when near a word end', () => {
    const sample = 'Hello streaming world';
    expect(snapToWordBoundary(sample, 7)).toBe(15);
    expect(snapToWordBoundary(sample, 5)).toBe(5);
    expect(snapToWordBoundary(sample, sample.length)).toBe(sample.length);
  });
});

describe('computeSelectionBarPosition', () => {
  it('centers horizontally and places below when viewport has room', () => {
    const pos = computeSelectionBarPosition(
      { left: 400, right: 600, top: 200, bottom: 224, width: 200, height: 24 },
      { width: 1280, height: 800 },
      { width: 320, height: 40 },
    );
    expect(pos.placement).toBe('below');
    expect(pos.top).toBe(232);
    expect(pos.left).toBe(340);
  });

  it('flips above selection when bottom overflows viewport', () => {
    const pos = computeSelectionBarPosition(
      { left: 400, right: 600, top: 750, bottom: 774, width: 200, height: 24 },
      { width: 1280, height: 800 },
      { width: 320, height: 40 },
    );
    expect(pos.placement).toBe('above');
    expect(pos.top).toBe(702);
  });

  it('clamps horizontal position inside viewport margins', () => {
    const leftEdge = computeSelectionBarPosition(
      { left: 0, right: 40, top: 100, bottom: 120, width: 40, height: 20 },
      { width: 1280, height: 800 },
      { width: 320, height: 40 },
    );
    expect(leftEdge.left).toBe(12);
  });
});

describe('SelectionActionsBar & RichMessageBody', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    host?.remove();
    host = null;
    vi.restoreAllMocks();
  });

  it('renders rich markdown links and masked secrets in RichMessageBody', () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);

    act(() => {
      root?.render(
        <I18nProvider locale="en">
          <RichMessageBody content="Visit [Zavorth](https://zavorth.dev) with sk-test1234567890abcdef" />
        </I18nProvider>,
      );
    });

    expect(host.textContent).toContain('Zavorth');
    expect(host.querySelector('[data-testid="secret-text-masked"]')).not.toBeNull();
  });

  it('opens SelectionActionsBar on message selection and expands extra presets', () => {
    const onSubmit = vi.fn();

    const Harness: React.FC = () => {
      const ref = useRef<HTMLDivElement | null>(null);
      return (
        <div ref={ref}>
          <div data-selection-message-id="msg-1">Selectable response text</div>
          <SelectionActionsBar containerRef={ref} onSubmitInstruction={onSubmit} />
        </div>
      );
    };

    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);

    act(() => {
      root?.render(
        <I18nProvider locale="en">
          <Harness />
        </I18nProvider>,
      );
    });

    const msgEl = host.querySelector('[data-selection-message-id="msg-1"]') as HTMLElement;
    const textNode = msgEl.firstChild!;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 10);
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ left: 200, right: 300, top: 150, bottom: 170, width: 100, height: 20 }),
    });

    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });

    act(() => {
      msgEl.dispatchEvent(new Event('pointerup', { bubbles: true }));
    });

    const toolbar = document.body.querySelector('[data-testid="selection-actions-bar"]');
    expect(toolbar).not.toBeNull();

    const expandBtn = document.body.querySelector('[data-testid="selection-actions-expand"]') as HTMLButtonElement;
    act(() => {
      expandBtn.click();
    });
    expect(document.body.textContent).toContain('Shorten');
    expect(document.body.textContent).toContain('Tone');
    expect(document.body.textContent).toContain('Grammar');

    const explainBtn = Array.from(document.body.querySelectorAll('button')).find(
      (btn) => btn.textContent === 'Explain',
    ) as HTMLButtonElement;
    act(() => {
      explainBtn.click();
    });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
      messageId: 'msg-1',
      preset: 'explain',
    });
  });
});
