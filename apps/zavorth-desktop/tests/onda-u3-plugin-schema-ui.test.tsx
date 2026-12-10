// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { PluginSchemaConfigPanel } from '@/presentation/zones/marketplace/PluginSchemaConfigPanel';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Onda U3 — Schema-Driven Plugin Settings UI', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('renders typed form controls from /api/plugins/config-schemas and saves values', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/plugins/config-schemas')) {
        return new Response(
          JSON.stringify({
            ok: true,
            schemas: [
              {
                pluginId: 'acme-tool',
                pluginName: 'Acme Tool',
                version: '1.2.0',
                fields: [
                  { key: 'timeoutMs', label: 'Timeout (ms)', type: 'number', defaultValue: 5000 },
                  { key: 'readOnly', label: 'Read-Only Mode', type: 'boolean', defaultValue: true },
                ],
                values: {},
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <PluginSchemaConfigPanel />
        </I18nProvider>,
      );
      await new Promise((r) => setTimeout(r, 40));
    });

    expect(container.querySelector('[data-testid="plugin-schema-card-acme-tool"]')?.textContent).toContain(
      'Acme Tool',
    );

    await act(async () => {
      (container.querySelector('[data-testid="plugin-schema-save-acme-tool"]') as HTMLButtonElement).click();
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(container.querySelector('[data-testid="plugin-schema-save-acme-tool"]')?.textContent).toContain('Saved');
  });
});
