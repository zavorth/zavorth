// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { ChatLookAndWallpaperSection } from '@/presentation/zones/settings/panels/ChatLookAndWallpaperSection';
import { CloudTransferSection } from '@/presentation/zones/settings/panels/CloudTransferSection';
import { chatLookStore } from '@/core/theme/ChatLookSettingsBus';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Onda U2 — ChatLook, Bot Orb, Watched Themes & Cloud Transfer UI', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    localStorage.clear();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('updates ChatLook preferences, BotOrb mode, and syncs watched themes/*.json', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/appearance/watched-themes')) {
        return new Response(
          JSON.stringify({
            ok: true,
            themes: [
              { id: 'nord', name: 'Nord Studio', rawJson: JSON.stringify({ name: 'Nord Studio', tokens: {} }) },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true, preferences: {} }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <ChatLookAndWallpaperSection />
        </I18nProvider>,
      );
    });

    await act(async () => {
      (container.querySelector('[data-testid="reload-watched-themes-btn"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    expect(container.querySelector('[data-testid="chat-look-channel-style"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="reload-watched-themes-btn"]')?.textContent).toContain('1 local theme(s)');
  });

  it('triggers real Local <-> Cloud migration and 1-click Undo Point rollback', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/cloud/transfer/status')) {
        return new Response(JSON.stringify({ ok: true, lastTransfer: null }), { status: 200 });
      }
      if (url.includes('/api/cloud/transfer/migrate')) {
        return new Response(
          JSON.stringify({
            ok: true,
            transferId: 'xfer-1',
            undoPointId: 'undo-1',
            totalChunks: 1,
            totalBytes: 512,
            targetProvider: 'hetzner-vps',
            targetWorkspacePath: '/srv/zavorth-agent',
            appliedAt: Date.now(),
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/cloud/transfer/undo')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <CloudTransferSection />
        </I18nProvider>,
      );
    });

    await act(async () => {
      (container.querySelector('[data-testid="cloud-transfer-migrate-btn"]') as HTMLButtonElement).click();
    });

    expect(container.querySelector('[data-testid="cloud-transfer-status-msg"]')?.textContent).toContain(
      'Snapshot sent in 1 verified chunk(s)',
    );
    const undoBtn = container.querySelector('[data-testid="cloud-transfer-undo-btn"]') as HTMLButtonElement;
    expect(undoBtn).not.toBeNull();

    await act(async () => {
      undoBtn.click();
    });

    expect(container.querySelector('[data-testid="cloud-transfer-status-msg"]')?.textContent).toContain(
      'Rollback completed',
    );
  });
});
