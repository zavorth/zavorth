// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { GatewayCanvasStudioView } from '../src/presentation/zones/studio/GatewayCanvasStudioView';
import { $studioDocument } from '../src/store/studioDocument';
import { $studioActiveTab } from '../src/store/studio';

describe('GatewayCanvasStudioView populated document and open-in-window', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    window.localStorage.clear();
    $studioActiveTab.set('preview');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    $studioDocument.set({ status: 'empty', sessionId: null });
    vi.restoreAllMocks();
  });

  it('shows empty state without redundant toolbar when no document is loaded', () => {
    $studioDocument.set({ status: 'empty', sessionId: null });
    act(() => {
      root.render(
        <I18nProvider locale="pt">
          <GatewayCanvasStudioView />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="studio-canvas-view"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="studio-open-in-window-btn"]')).toBeNull();
    expect(container.querySelector('[data-testid="studio-tab-preview"]')).toBeNull();
  });

  it('renders Preview/Editor controls and opens artifact window with persisted HTML payload', () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);

    act(() => {
      root.render(
        <I18nProvider locale="pt">
          <GatewayCanvasStudioView />
        </I18nProvider>,
      );
    });

    act(() => {
      $studioDocument.set({
        status: 'ready',
        document: {
          sessionId: 'sess-1',
          fileName: 'dashboard.html',
          html: '<!doctype html><html><body><h1>Live Studio</h1></body></html>',
          updatedAt: '2026-12-04T12:00:00Z',
        },
      });
    });

    expect(container.querySelector('[data-testid="studio-tab-preview"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="studio-tab-editor"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="studio-picker-btn"]')).toBeTruthy();

    const boardBtn = container.querySelector('[data-testid="studio-board-btn"]') as HTMLButtonElement;
    expect(boardBtn).toBeTruthy();
    act(() => {
      boardBtn.click();
    });
    expect(container.querySelector('[data-testid="studio-design-board"]')).toBeTruthy();

    const openBtn = container.querySelector('[data-testid="studio-open-in-window-btn"]') as HTMLButtonElement;
    expect(openBtn).toBeTruthy();
    expect(openBtn.disabled).toBe(false);

    act(() => {
      openBtn.click();
    });

    expect(openSpy).toHaveBeenCalledTimes(1);
    const [urlArg] = openSpy.mock.calls[0] as [string];
    expect(urlArg).toContain('surface=artifact-app');

    const keys = Object.keys(window.localStorage).filter((k) =>
      k.startsWith('zavorth:artifact-window:v1:'),
    );
    expect(keys.length).toBe(1);
    const saved = JSON.parse(window.localStorage.getItem(keys[0]!) || '{}');
    expect(saved.html).toContain('Live Studio');
  });
});
