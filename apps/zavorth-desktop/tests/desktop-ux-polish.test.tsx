// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider, PanelLoadingSkeleton } from '@zavorth/ui';
import { extractClipboardFiles } from '@/presentation/zones/composer/composerPasteUtils';
import {
  TipBubble,
  isTipDismissed,
  resetDismissedTips,
} from '@/presentation/components/TipBubble';
import {
  applyDynamicFavicon,
  buildDynamicFaviconDataUrl,
} from '@/core/shell/dynamicFavicon';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Wave 5 — Final Legacy & Cockpit UX Polish', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    window.localStorage.clear();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('deduplicates clipboard files across files and items for WSLg/Windows paste', () => {
    const png = new File(['abc'], 'screenshot.png', { type: 'image/png', lastModified: 100 });
    const mockClipboard = {
      files: [png],
      items: [{ kind: 'file', getAsFile: () => png }],
    } as unknown as DataTransfer;

    const extracted = extractClipboardFiles(mockClipboard);
    expect(extracted).toHaveLength(1);
    expect(extracted[0]?.name).toBe('screenshot.png');
  });

  it('renders and dismisses TipBubble persistently and resets cleanly', async () => {
    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <TipBubble id="composer-shortcuts" message="Use / to trigger skills and commands." />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="tip-bubble-composer-shortcuts"]')).not.toBeNull();
    expect(isTipDismissed('composer-shortcuts')).toBe(false);

    await act(async () => {
      (
        container.querySelector('[data-testid="tip-bubble-dismiss-composer-shortcuts"]') as HTMLButtonElement
      ).click();
    });

    expect(container.querySelector('[data-testid="tip-bubble-composer-shortcuts"]')).toBeNull();
    expect(isTipDismissed('composer-shortcuts')).toBe(true);

    resetDismissedTips();
    expect(isTipDismissed('composer-shortcuts')).toBe(false);
  });

  it('updates dynamic favicon state cleanly across canvas-capable and headless environments', () => {
    const approvalUrl = buildDynamicFaviconDataUrl('approval');
    expect(typeof approvalUrl).toBe('string');
    if (approvalUrl.length > 0) {
      expect(approvalUrl.startsWith('data:image/png;base64,')).toBe(true);
    }

    applyDynamicFavicon('thinking');
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    expect(link).not.toBeNull();
    expect(link?.dataset.faviconState).toBe('thinking');
  });

  it('renders domain-aware PanelLoadingSkeleton without stealing focus', async () => {
    await act(async () => {
      root.render(<PanelLoadingSkeleton domain="board" />);
    });

    const el = container.querySelector('[data-testid="panel-skeleton-board"]');
    expect(el).not.toBeNull();
    expect(el?.getAttribute('aria-busy')).toBe('true');
    expect(el?.className).toContain('pointer-events-none');
  });
});
