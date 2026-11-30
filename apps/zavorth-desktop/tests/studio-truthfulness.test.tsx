// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import type { DesignExportRequest, GatewayClient } from '@zavorth/gateway-client-core';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient';
import { sessionUsageTelemetryStore } from '../src/core/gateway/GatewayStores';
import { $studioActiveTab } from '../src/store/studio';
import { ZavorthStudioPane } from '../src/presentation/zones/studio/ZavorthStudioPane';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderStudio(): { container: HTMLElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(
    <I18nProvider locale="en">
      <ZavorthStudioPane />
    </I18nProvider>,
  ));
  return {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function installObjectUrlMock(): void {
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(() => 'blob:studio-export'),
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
}

function installGateway(exportDesign: (request: DesignExportRequest) => Promise<unknown>): void {
  const client = {
    listDesignFormats: vi.fn(async () => ({
      formats: [{ format: 'pdf', label: 'PDF', description: 'Print-ready document' }],
    })),
    exportDesign: vi.fn(exportDesign),
  };
  setRendererGatewayClient(client as unknown as GatewayClient);
}

describe('Zavorth Studio pane', () => {
  beforeEach(() => {
    $studioActiveTab.set('preview');
    sessionUsageTelemetryStore.set(null);
  });

  afterEach(() => {
    setRendererGatewayClient(null);
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('renders the design canvas without seeded files, a score, or an auto-fix', () => {
    const view = renderStudio();
    const text = view.container.textContent ?? '';

    const iframe = view.container.querySelector('iframe');
    expect(iframe?.getAttribute('srcdoc')).toContain(EN_MESSAGES['studio.empty.title']);
    expect(iframe?.getAttribute('srcdoc')).toContain(EN_MESSAGES['studio.empty.description']);

    expect(text).toContain(EN_MESSAGES['studio.footer.hint']);
    expect(text).not.toMatch(/index\.html|README\.md|styles\.css|app\.js/);
    expect(text).not.toMatch(/98|Auto-Fix|WCAG|compliance/i);

    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe?.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(iframe?.getAttribute('title')).toBe(EN_MESSAGES['studio.preview.title']);

    view.unmount();
  });

  it('accepts a direct edit only from the preview frame and records it in the canvas', () => {
    const view = renderStudio();
    const iframe = view.container.querySelector('iframe');
    const previewWindow = iframe?.contentWindow;

    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          type: 'zavorth:design:direct-edit',
          previousText: EN_MESSAGES['studio.empty.title'],
          newText: 'Hijacked title',
        },
        source: window,
      }));
    });

    expect(view.container.textContent).not.toContain('Hijacked title');
    expect(iframe?.getAttribute('srcdoc')).toContain(EN_MESSAGES['studio.empty.title']);

    expect(previewWindow).not.toBeNull();
    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          type: 'zavorth:design:direct-edit',
          previousText: EN_MESSAGES['studio.empty.title'],
          newText: 'My Studio',
        },
        source: previewWindow,
      }));
    });

    expect(view.container.textContent).toContain('Edited "My Studio"');
    expect(iframe?.getAttribute('srcdoc')).toContain('My Studio');

    view.unmount();
  });

  it('exports through the live registry and never invents a format', async () => {
    installObjectUrlMock();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const exportDesign = vi.fn(async () => ({
      ok: true as const,
      format: 'pdf',
      fileName: 'design.pdf',
      mimeType: 'application/pdf',
      byteLength: 4,
      base64: 'dGVzdA==',
      exportedAt: '2026-11-30T12:00:00.000Z',
    }));
    installGateway(exportDesign);

    const view = renderStudio();
    const trigger = view.container.querySelector<HTMLButtonElement>(
      `button[aria-label="${EN_MESSAGES['studio.export.hint']}"]`,
    );
    expect(trigger).not.toBeNull();

    await act(async () => {
      trigger?.click();
      await Promise.resolve();
    });

    const items = [...view.container.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    expect(items).toHaveLength(1);
    expect(items[0]?.textContent).toContain('PDF');

    await act(async () => {
      items[0]?.click();
      await Promise.resolve();
    });

    expect(exportDesign).toHaveBeenCalledTimes(1);
    const request = exportDesign.mock.calls[0]?.[0] as unknown as DesignExportRequest;
    expect(request.format).toBe('pdf');
    expect(request.title).toBe(EN_MESSAGES['studio.export.title']);
    expect(request.markdownText).toContain(EN_MESSAGES['studio.empty.badge']);
    expect(request).not.toHaveProperty('snapshotDataUrl');
    expect(click).toHaveBeenCalledTimes(1);
    expect(view.container.textContent).toContain('Exported design.pdf');

    view.unmount();
  });

  it('names a disconnected Gateway instead of offering a fake download', async () => {
    setRendererGatewayClient(null);
    const view = renderStudio();
    const trigger = view.container.querySelector<HTMLButtonElement>(
      `button[aria-label="${EN_MESSAGES['studio.export.hint']}"]`,
    );

    await act(async () => {
      trigger?.click();
      await Promise.resolve();
    });

    expect(view.container.textContent).toContain(EN_MESSAGES['studio.notice.exportUnavailable']);
    expect(view.container.textContent).toContain(EN_MESSAGES['studio.export.noFormats']);
    expect(view.container.querySelectorAll('[role="menuitem"]')).toHaveLength(1);

    view.unmount();
  });

  it('renders the real usage domain and reports unavailable telemetry as unavailable', () => {
    const view = renderStudio();

    const activityTab = [...view.container.querySelectorAll<HTMLButtonElement>('button')]
      .find((tab) => tab.textContent === EN_MESSAGES['studio.tab.activity']);
    act(() => activityTab?.click());

    expect(view.container.querySelector('[data-testid="setting-input-usage.cost_alert_usd"]')).not.toBeNull();
    expect(view.container.textContent).toContain(EN_MESSAGES['statusbar.state.unavailable']);
    expect(view.container.textContent).not.toContain('Active session tokens: 0');

    act(() => {
      sessionUsageTelemetryStore.set({
        inputTokens: 900,
        outputTokens: 334,
        totalTokens: 1234,
        estimatedCostUsd: null,
        tokensPerSecond: null,
        cacheHitRate: null,
      });
    });

    expect(view.container.textContent).toContain('Active session tokens: 1234');

    view.unmount();
  });
});
