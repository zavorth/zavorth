// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EN_MESSAGES, I18nProvider } from '@zavorth/ui';
import type { DesignExportRequest, GatewayClient } from '@zavorth/gateway-client-core';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient';
import { sessionUsageTelemetryStore } from '../src/core/gateway/GatewayStores';
import { activeSessionIdStore } from '../src/core/session/SessionBus';
import { $studioActiveTab } from '../src/store/studio';
import { resetStudioDocument } from '../src/store/studioDocument';
import { ZavorthStudioPane } from '../src/presentation/zones/studio/ZavorthStudioPane';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SESSION_ID = 'session-1';
const DOCUMENT_CONTENT =
  '<!doctype html><html lang="en"><body><h1>Saved design</h1><p>Real bytes</p></body></html>';

function wireDocument(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sessionId: SESSION_ID,
    attemptId: 'attempt-1',
    fileName: 'index.html',
    mimeType: 'text/html',
    content: DOCUMENT_CONTENT,
    updatedAt: '2026-11-30T12:00:00.000Z',
    ...overrides,
  };
}

interface GatewayHarness {
  readonly client: {
    readCanvasDocument: ReturnType<typeof vi.fn>;
    writeCanvasDocument: ReturnType<typeof vi.fn>;
    listDesignFormats: ReturnType<typeof vi.fn>;
    exportDesign: ReturnType<typeof vi.fn>;
  };
}

function installGateway(
  overrides: Partial<GatewayHarness['client']> = {},
): GatewayHarness['client'] {
  const client = {
    readCanvasDocument: vi.fn(async () => ({ document: wireDocument() })),
    writeCanvasDocument: vi.fn(async (params: { content: string }) => ({
      document: wireDocument({ content: params.content }),
    })),
    listDesignFormats: vi.fn(async () => ({
      formats: [{ format: 'pdf', label: 'PDF', description: 'Print-ready document' }],
    })),
    exportDesign: vi.fn(async () => ({
      ok: true as const,
      format: 'pdf',
      fileName: 'design.pdf',
      mimeType: 'application/pdf',
      byteLength: 4,
      base64: 'dGVzdA==',
      exportedAt: '2026-11-30T12:00:00.000Z',
    })),
    ...overrides,
  };
  setRendererGatewayClient(client as unknown as GatewayClient);
  return client;
}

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

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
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

describe('Zavorth Studio pane', () => {
  beforeEach(() => {
    $studioActiveTab.set('preview');
    sessionUsageTelemetryStore.set(null);
    activeSessionIdStore.set('');
    resetStudioDocument();
  });

  afterEach(() => {
    activeSessionIdStore.set('');
    setRendererGatewayClient(null);
    resetStudioDocument();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('shows an honest empty state when the session has no saved document', async () => {
    const client = installGateway({
      readCanvasDocument: vi.fn(async () => ({ document: null })),
    });
    activeSessionIdStore.set(SESSION_ID);

    const view = renderStudio();
    await flush();

    expect(client.readCanvasDocument).toHaveBeenCalledWith({ sessionId: SESSION_ID });
    expect(view.container.textContent).toContain(EN_MESSAGES['studio.empty.title']);
    expect(view.container.textContent).toContain(EN_MESSAGES['studio.empty.description']);
    expect(view.container.textContent).toContain(EN_MESSAGES['studio.status.noDocument']);
    // The edit hint belongs to a loaded document; with nothing loaded it is noise.
    expect(view.container.textContent).not.toContain(EN_MESSAGES['studio.footer.hint']);
    expect(view.container.querySelector('iframe')).toBeNull();
    expect(view.container.textContent).not.toMatch(/index\.html|README\.md|styles\.css|app\.js/);
    expect(view.container.textContent).not.toMatch(/98|Auto-Fix|WCAG|compliance/i);

    view.unmount();
  });

  it('renders the loading state while the backend read is in flight', async () => {
    let resolveRead!: (value: { document: Record<string, unknown> }) => void;
    const pending = new Promise<{ document: Record<string, unknown> }>((resolve) => {
      resolveRead = resolve;
    });
    installGateway({ readCanvasDocument: vi.fn(() => pending) });
    activeSessionIdStore.set(SESSION_ID);

    const view = renderStudio();
    await flush();

    expect(view.container.textContent).toContain(EN_MESSAGES['studio.document.loading']);
    expect(view.container.querySelector('iframe')).toBeNull();

    resolveRead({ document: wireDocument() });
    await flush();

    expect(view.container.querySelector('iframe')).not.toBeNull();

    view.unmount();
  });

  it('keeps a failed read quiet and offers a retry instead of inventing a document', async () => {
    installGateway({
      readCanvasDocument: vi.fn(async () => {
        throw new Error('Gateway unavailable');
      }),
    });
    activeSessionIdStore.set(SESSION_ID);

    const view = renderStudio();
    await flush();

    expect(view.container.textContent).toContain(EN_MESSAGES['studio.document.errorTitle']);
    expect(view.container.textContent).toContain(EN_MESSAGES['studio.document.errorHint']);
    expect(view.container.textContent).toContain(EN_MESSAGES['studio.document.retry']);

    // The technical failure never reaches the surface.
    expect(view.container.textContent).not.toContain('Gateway unavailable');
    expect(view.container.textContent).not.toMatch(/canvas\.document\.read|Request timeout/i);

    // The retry is a quiet button, not a bare line of text.
    const retry = [...view.container.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent === EN_MESSAGES['studio.document.retry']);
    expect(retry).not.toBeUndefined();
    expect(retry?.className).toContain('zv-button--secondary');
    expect(retry?.className).not.toContain('zv-button--ghost');

    expect(view.container.querySelector('iframe')).toBeNull();
    expect(view.container.textContent).not.toContain(EN_MESSAGES['studio.empty.title']);

    view.unmount();
  });

  it('keeps the editor tab quiet when the document cannot be loaded', async () => {
    installGateway({
      readCanvasDocument: vi.fn(async () => {
        throw new Error('Request timeout: canvas.document.read');
      }),
    });
    activeSessionIdStore.set(SESSION_ID);

    const view = renderStudio();
    await flush();

    act(() => $studioActiveTab.set('editor'));
    await flush();

    expect(view.container.textContent).toContain(EN_MESSAGES['studio.document.errorTitle']);
    expect(view.container.textContent).toContain(EN_MESSAGES['studio.document.errorHint']);
    expect(view.container.textContent).toContain(EN_MESSAGES['studio.document.retry']);

    // Neither the internal code nor the transport wording reaches the surface.
    expect(view.container.textContent).not.toContain('Request timeout');
    expect(view.container.textContent).not.toContain('canvas.document.read');

    view.unmount();
  });

  it('previews and audits the saved document, never the empty state', async () => {
    installGateway();
    activeSessionIdStore.set(SESSION_ID);

    const view = renderStudio();
    await flush();

    const iframe = view.container.querySelector('iframe');
    expect(iframe?.getAttribute('srcdoc')).toContain('Saved design');
    expect(iframe?.getAttribute('srcdoc')).toContain('Real bytes');
    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe?.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(iframe?.getAttribute('title')).toBe(EN_MESSAGES['studio.preview.title']);
    expect(view.container.textContent).toContain('index.html');
    expect(view.container.textContent).toContain(EN_MESSAGES['studio.footer.hint']);

    act(() => $studioActiveTab.set('audit'));
    await flush();

    expect(view.container.textContent).toContain(EN_MESSAGES['studio.audit.clean']);
    expect(view.container.textContent).not.toMatch(/score|\/100|auto-fix|WCAG 2\.2 AA compliant/i);

    view.unmount();
  });

  it('persists a direct edit from the preview frame and ignores other windows', async () => {
    const client = installGateway();
    activeSessionIdStore.set(SESSION_ID);

    const view = renderStudio();
    await flush();

    const iframe = view.container.querySelector('iframe');
    const previewWindow = iframe?.contentWindow;
    expect(previewWindow).not.toBeNull();

    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          type: 'zavorth:design:direct-edit',
          selector: 'h1',
          previousText: 'Saved design',
          newText: 'Hijacked title',
        },
        source: window,
      }));
    });
    await flush();

    expect(client.writeCanvasDocument).not.toHaveBeenCalled();
    expect(iframe?.getAttribute('srcdoc')).toContain('Saved design');

    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          type: 'zavorth:design:direct-edit',
          selector: 'h1',
          previousText: 'Saved design',
          newText: 'Edited design',
        },
        source: previewWindow,
      }));
    });
    await flush();

    expect(client.writeCanvasDocument).toHaveBeenCalledWith({
      sessionId: SESSION_ID,
      content: expect.stringContaining('Edited design'),
      language: 'html',
    });
    expect(view.container.textContent).toContain('Edited "Edited design"');
    expect(view.container.textContent).not.toContain('$0.00');
    expect(view.container.textContent).not.toContain('0 tokens');
    expect(view.container.querySelector('iframe')?.getAttribute('srcdoc')).toContain('Edited design');

    view.unmount();
  });

  it('keeps the last saved preview when the direct edit is refused', async () => {
    installGateway({
      writeCanvasDocument: vi.fn(async () => {
        throw new Error('write refused');
      }),
    });
    activeSessionIdStore.set(SESSION_ID);

    const view = renderStudio();
    await flush();

    const previewWindow = view.container.querySelector('iframe')?.contentWindow;
    expect(previewWindow).not.toBeNull();

    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          type: 'zavorth:design:direct-edit',
          selector: 'h1',
          previousText: 'Saved design',
          newText: 'Rejected edit',
        },
        source: previewWindow,
      }));
    });
    await flush();

    expect(view.container.textContent).toContain('The edit was not saved: write refused');
    expect(view.container.querySelector('iframe')?.getAttribute('srcdoc')).toContain('Saved design');
    expect(view.container.querySelector('iframe')?.getAttribute('srcdoc')).not.toContain('Rejected edit');

    view.unmount();
  });

  it('exports the saved document through the live registry and never invents a format', async () => {
    installObjectUrlMock();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const client = installGateway();
    activeSessionIdStore.set(SESSION_ID);

    const view = renderStudio();
    await flush();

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

    expect(client.exportDesign).toHaveBeenCalledTimes(1);
    const request = client.exportDesign.mock.calls[0]?.[0] as unknown as DesignExportRequest;
    expect(request.format).toBe('pdf');
    expect(request.title).toBe(EN_MESSAGES['studio.export.title']);
    expect(request.markdownText).toContain('Saved design');
    expect(request).not.toHaveProperty('snapshotDataUrl');
    expect(click).toHaveBeenCalledTimes(1);
    expect(view.container.textContent).toContain('Exported design.pdf');

    view.unmount();
  });

  it('names a disconnected Gateway instead of offering a fake download', async () => {
    setRendererGatewayClient(null);
    activeSessionIdStore.set(SESSION_ID);

    const view = renderStudio();
    await flush();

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
    expect(view.container.querySelector('iframe')).toBeNull();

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
