// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, type LocaleDictionary } from '@zavorth/ui';
import type { DesignExportRequest, GatewayClient } from '@zavorth/gateway-client-core';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient';
import {
  $studioActiveTabId,
  $studioLastEditNotice,
  $studioOpenTabs,
  $studioViewMode,
  updateStudioContent,
  type StudioFileTab,
} from '../src/core/studio/StudioStore';
import { ZavorthStudioPane } from '../src/presentation/zones/studio/ZavorthStudioPane';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const draftTab: StudioFileTab = {
  id: 'draft-tab',
  path: 'draft.html',
  name: 'draft.html',
  language: 'html',
  content: '<h1>Hello & welcome</h1>',
  originalContent: '<h1>Hello & welcome</h1>',
  isDirty: false,
};

function renderStudio(
  locale: 'en' | 'pt' = 'en',
  overrides?: LocaleDictionary,
): { container: HTMLElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(
    <I18nProvider locale={locale} overrides={overrides}>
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

function installClipboardMock(writeText: ReturnType<typeof vi.fn>): void {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
}

function installObjectUrlMock(): {
  createObjectURL: ReturnType<typeof vi.fn>;
  revokeObjectURL: ReturnType<typeof vi.fn>;
} {
  const createObjectURL = vi.fn(() => 'blob:studio-export');
  const revokeObjectURL = vi.fn();
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: createObjectURL,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: revokeObjectURL,
  });
  return { createObjectURL, revokeObjectURL };
}

describe('Zavorth Studio local-draft truthfulness', () => {
  beforeEach(() => {
    $studioOpenTabs.set([draftTab]);
    $studioActiveTabId.set(draftTab.id);
    $studioViewMode.set('canvas');
    $studioLastEditNotice.set(null);
  });

  afterEach(() => {
    setRendererGatewayClient(null);
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('presents an in-memory draft without audit, disk-save, revision, or synchronization claims', () => {
    const view = renderStudio();
    const text = view.container.textContent ?? '';

    expect(text).toContain('Local draft');
    expect(text).toContain('Local preview');
    expect(text).not.toMatch(/audit|compliance|WCAG|Auto-Fix|200 OK|repository state|Ctrl\+S|Revision #/i);

    const save = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-save-unavailable"]');
    expect(save?.disabled).toBe(true);
    expect(save?.textContent).toContain('Disk save unavailable');

    act(() => updateStudioContent(draftTab.id, '<h1>Changed draft</h1>'));
    expect($studioOpenTabs.get()[0]?.isDirty).toBe(true);
    act(() => save?.click());
    expect($studioOpenTabs.get()[0]?.isDirty).toBe(true);

    const diffMode = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-mode-diff"]');
    act(() => diffMode?.click());
    expect(view.container.textContent).toContain('Local draft changes');
    expect(view.container.textContent).not.toMatch(/audit|compliance|WCAG|Auto-Fix/i);

    view.unmount();
  });

  it('renders the typed local-draft and export copy in Portuguese', async () => {
    setRendererGatewayClient(null);
    const view = renderStudio('pt');

    expect(view.container.textContent).toContain('Rascunho local');
    expect(view.container.textContent).toContain('Prévia local');
    expect(view.container.querySelector('[data-testid="studio-save-unavailable"]')?.textContent)
      .toContain('Salvamento em disco indisponível');

    const diffMode = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-mode-diff"]');
    act(() => diffMode?.click());
    expect(view.container.textContent).toContain('Alterações no rascunho local');

    const toggle = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-export-menu-toggle"]');
    await act(async () => {
      toggle?.click();
      await Promise.resolve();
    });
    expect(view.container.querySelector('[data-testid="studio-export-unavailable"]')?.textContent)
      .toBe('Exportação indisponível: o cliente Gateway não está conectado.');
    view.unmount();
  });

  it('routes viewport, status, document, preview, and clipboard-unavailable copy through typed messages', async () => {
    const localized = {
      'studio.viewport.mobile': 'test.viewport.mobile',
      'studio.viewport.tablet': 'test.viewport.tablet',
      'studio.viewport.desktop': 'test.viewport.desktop',
      'studio.action.copy': 'test.action.copy',
      'studio.action.newDocument': 'test.action.newDocument',
      'studio.action.zoomOut': 'test.action.zoomOut',
      'studio.action.zoomIn': 'test.action.zoomIn',
      'studio.notice.directEditHint': 'test.notice.directEditHint',
      'studio.notice.copyFailed': 'test.notice.copyFailed {error}',
      'studio.error.clipboardUnavailable': 'test.error.clipboardUnavailable',
      'studio.status.lines': 'test.status.lines',
      'studio.status.chars': 'test.status.chars',
      'studio.status.wrap': 'test.status.wrap',
      'studio.state.on': 'test.state.on',
      'studio.state.off': 'test.state.off',
      'studio.toolbar.list': 'test.toolbar.list',
      'studio.toolbar.quote': 'test.toolbar.quote',
      'studio.toolbar.split': 'test.toolbar.split',
      'studio.insert.section': 'test.insert.section',
      'studio.insert.subsection': 'test.insert.subsection',
      'studio.insert.bulletItem': 'test.insert.bulletItem',
      'studio.insert.codeSnippet': 'test.insert.codeSnippet',
      'studio.insert.importantQuote': 'test.insert.importantQuote',
      'studio.preview.unavailableTitle': 'test.preview.unavailableTitle',
      'studio.preview.unavailableDescription': 'test.preview.unavailableDescription',
    } as const;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    const view = renderStudio('en', localized);

    const titledKeys = [
      'studio.viewport.mobile',
      'studio.viewport.tablet',
      'studio.viewport.desktop',
      'studio.action.copy',
      'studio.action.newDocument',
      'studio.action.zoomOut',
      'studio.action.zoomIn',
    ] as const;
    for (const key of titledKeys) {
      expect(view.container.querySelector(`[title="${localized[key]}"]`)).not.toBeNull();
    }
    expect(view.container.textContent).toContain(localized['studio.notice.directEditHint']);

    await act(async () => {
      view.container.querySelector<HTMLButtonElement>('[data-testid="studio-copy-code"]')?.click();
      await Promise.resolve();
    });
    expect(view.container.querySelector('[data-testid="studio-notice"]')?.textContent)
      .toBe('test.notice.copyFailed test.error.clipboardUnavailable');

    act(() => view.container.querySelector<HTMLButtonElement>('[data-testid="studio-mode-code"]')?.click());
    expect(view.container.textContent).toContain(localized['studio.status.lines']);
    expect(view.container.textContent).toContain(localized['studio.status.chars']);
    expect(view.container.textContent).toContain(localized['studio.state.on']);
    const wrap = Array.from(view.container.querySelectorAll('button'))
      .find((button) => button.textContent?.includes(localized['studio.status.wrap']));
    act(() => wrap?.click());
    expect(view.container.textContent).toContain(localized['studio.state.off']);

    const documentTab: StudioFileTab = {
      ...draftTab,
      id: 'document-tab',
      path: 'draft.md',
      name: 'draft.md',
      language: 'markdown',
      content: '# Existing',
      originalContent: '# Existing',
    };
    act(() => {
      $studioOpenTabs.set([documentTab]);
      $studioActiveTabId.set(documentTab.id);
      $studioViewMode.set('document');
    });
    expect(view.container.textContent).toContain(localized['studio.toolbar.split']);
    const clickButton = (text: string) => {
      const button = Array.from(view.container.querySelectorAll('button'))
        .find((candidate) => candidate.textContent === text);
      expect(button).toBeDefined();
      act(() => button?.click());
    };
    clickButton('H1');
    clickButton('H2');
    clickButton(`• ${localized['studio.toolbar.list']}`);
    clickButton('</>');
    clickButton(`“ ${localized['studio.toolbar.quote']}`);
    const inserted = $studioOpenTabs.get()[0]?.content ?? '';
    for (const key of [
      'studio.insert.section',
      'studio.insert.subsection',
      'studio.insert.bulletItem',
      'studio.insert.codeSnippet',
      'studio.insert.importantQuote',
    ] as const) {
      expect(inserted).toContain(localized[key]);
    }

    act(() => $studioViewMode.set('canvas'));
    const source = view.container.querySelector('iframe')?.getAttribute('srcdoc') ?? '';
    expect(source).toContain(localized['studio.preview.unavailableTitle']);
    expect(source).toContain(localized['studio.preview.unavailableDescription']);
    view.unmount();
  });

  it('confirms clipboard copy only after the browser write succeeds', async () => {
    const writeText = vi.fn(async () => undefined);
    installClipboardMock(writeText);
    const view = renderStudio();
    const copy = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-copy-code"]');

    await act(async () => {
      copy?.click();
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledExactlyOnceWith(draftTab.content);
    expect(copy?.title).toBe('Copied!');
    expect(view.container.querySelector('[data-testid="studio-notice"]')).toBeNull();
    view.unmount();
  });

  it('shows a typed failure instead of Copied when the clipboard write rejects', async () => {
    installClipboardMock(vi.fn(async () => {
      throw new Error('Clipboard denied.');
    }));
    const view = renderStudio();
    const copy = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-copy-code"]');

    await act(async () => {
      copy?.click();
      await Promise.resolve();
    });

    expect(copy?.title).toBe('Copy code to clipboard');
    expect(view.container.querySelector('[data-testid="studio-notice"]')?.textContent)
      .toBe('Copy failed: Clipboard denied.');
    view.unmount();
  });

  it('loads live formats and exports the active buffer through the real Gateway chain', async () => {
    const { createObjectURL, revokeObjectURL } = installObjectUrlMock();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const listDesignFormats = vi.fn(async () => ({
      formats: [{
        format: 'pdf',
        label: 'PDF document',
        description: 'Render the active design as a PDF document.',
      }],
    }));
    const exportDesign = vi.fn(async (_request: DesignExportRequest) => ({
      ok: true as const,
      format: 'pdf',
      fileName: 'draft.pdf',
      mimeType: 'application/pdf',
      byteLength: 5,
      base64: 'aGVsbG8=',
      exportedAt: '2026-11-22T12:00:00.000Z',
    }));
    setRendererGatewayClient({
      listDesignFormats,
      exportDesign,
    } as unknown as GatewayClient);

    const view = renderStudio();
    const toggle = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-export-menu-toggle"]');
    await act(async () => {
      toggle?.click();
      await Promise.resolve();
    });

    const format = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-export-format-pdf"]');
    expect(format).not.toBeNull();
    await act(async () => {
      format?.click();
      await Promise.resolve();
    });

    expect(listDesignFormats).toHaveBeenCalledOnce();
    expect(exportDesign).toHaveBeenCalledExactlyOnceWith({
      format: 'pdf',
      title: 'draft',
      markdownText: 'Hello & welcome',
    });
    const request = exportDesign.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(request).not.toHaveProperty('snapshotDataUrl');
    expect(click).toHaveBeenCalledOnce();
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:studio-export');

    const notice = view.container.querySelector<HTMLElement>('[data-testid="studio-notice"]');
    expect(notice?.textContent?.trim()).toBe('Download requested');
    expect(notice?.getAttribute('aria-live')).toBe('polite');

    view.unmount();
  });

  it('does not create a download or use success styling when the export service rejects', async () => {
    const { createObjectURL } = installObjectUrlMock();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    setRendererGatewayClient({
      listDesignFormats: vi.fn(async () => ({
        formats: [{
          format: 'pdf',
          label: 'PDF document',
          description: 'Render the active design as a PDF document.',
        }],
      })),
      exportDesign: vi.fn(async () => ({ ok: false as const, error: 'Renderer refused.' })),
    } as unknown as GatewayClient);

    const view = renderStudio();
    const toggle = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-export-menu-toggle"]');
    await act(async () => {
      toggle?.click();
      await Promise.resolve();
    });
    const format = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-export-format-pdf"]');
    await act(async () => {
      format?.click();
      await Promise.resolve();
    });

    expect(createObjectURL).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
    const notice = view.container.querySelector<HTMLElement>('[data-testid="studio-notice"]');
    expect(notice?.textContent).toContain('Export failed: Renderer refused.');
    expect(notice?.getAttribute('aria-live')).toBe('polite');
    expect(notice?.className).not.toContain('zv-success');

    view.unmount();
  });

  it('explicitly disables export when the live format registry is malformed', async () => {
    setRendererGatewayClient({
      listDesignFormats: vi.fn(async () => ({ formats: [] })),
    } as unknown as GatewayClient);

    const view = renderStudio();
    const toggle = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-export-menu-toggle"]');
    await act(async () => {
      toggle?.click();
      await Promise.resolve();
    });

    expect(view.container.querySelector('[data-testid="studio-export-format-pdf"]')).toBeNull();
    const unavailable = view.container.querySelector<HTMLElement>('[data-testid="studio-export-unavailable"]');
    expect(unavailable?.getAttribute('aria-live')).toBe('polite');
    expect(unavailable?.className).not.toContain('zv-success');

    view.unmount();
  });

  it('explains a disconnected Gateway without inventing an export error detail', async () => {
    setRendererGatewayClient(null);
    const view = renderStudio();
    const toggle = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-export-menu-toggle"]');
    await act(async () => {
      toggle?.click();
      await Promise.resolve();
    });

    const expected = 'Export unavailable: the Gateway client is not connected.';
    expect(view.container.querySelector('[data-testid="studio-export-unavailable"]')?.textContent).toBe(expected);
    expect(view.container.querySelector('[data-testid="studio-notice"]')?.textContent).toBe(expected);
    view.unmount();
  });

  it('rejects an empty local draft before requesting a Gateway export or download', async () => {
    const emptyTab = { ...draftTab, content: '<h1>   </h1>', originalContent: '<h1>   </h1>' };
    $studioOpenTabs.set([emptyTab]);
    const exportDesign = vi.fn();
    const { createObjectURL } = installObjectUrlMock();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    setRendererGatewayClient({
      listDesignFormats: vi.fn(async () => ({
        formats: [{
          format: 'pdf',
          label: 'PDF document',
          description: 'Render the active design as a PDF document.',
        }],
      })),
      exportDesign,
    } as unknown as GatewayClient);

    const view = renderStudio();
    const toggle = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-export-menu-toggle"]');
    await act(async () => {
      toggle?.click();
      await Promise.resolve();
    });
    const format = view.container.querySelector<HTMLButtonElement>('[data-testid="studio-export-format-pdf"]');
    await act(async () => {
      format?.click();
      await Promise.resolve();
    });

    expect(exportDesign).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
    expect(view.container.querySelector('[data-testid="studio-notice"]')?.textContent)
      .toBe('Export failed: The active draft has no content to export.');
    view.unmount();
  });
});
