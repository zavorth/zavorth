// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  AgoraPopoverButton,
  FederationPeersButton,
  LanShareButton,
} from '@/presentation/zones/conversations/SalasExtrasPopovers';
import { ReactionPickerButton } from '@/presentation/zones/conversations/MessageReactions';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Onda U1 — Salas Unified UI (Agora, Multi-Machine Peers, LAN Share, Emoji Search & Correction)', () => {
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

  it('opens Agora, Multi-Machine Federation Peers, and LAN Share popovers and calls real API endpoints', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/rooms/federation')) {
        return new Response(
          JSON.stringify({
            ok: true,
            roomId: 'room-1',
            authorityEpoch: 2,
            peers: [
              {
                grantId: 'g-1',
                roomId: 'room-1',
                memberId: 'mac-studio',
                installationId: 'node-mac-studio',
                targetUrl: 'http://192.168.1.40:20128',
                authorityEpoch: 2,
                expiresAt: Date.now() + 60_000,
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/rooms/lan-share')) {
        return new Response(
          JSON.stringify({
            ok: true,
            share: {
              token: 'tok-123',
              shareUrl: 'http://127.0.0.1:20128/api/rooms/lan-share?token=tok-123',
              expiresAt: Date.now() + 60_000,
              messages: [],
            },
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
          <div>
            <AgoraPopoverButton />
            <FederationPeersButton roomId="room-1" />
            <LanShareButton roomId="room-1" roomTitle="Engineering" />
          </div>
        </I18nProvider>,
      );
    });

    await act(async () => {
      (container.querySelector('[data-testid="salas-agora-btn"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="salas-federation-btn"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="salas-lan-share-btn"]') as HTMLButtonElement).click();
    });

    expect(container.querySelector('[data-testid="salas-agora-popover"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="salas-federation-popover"]')?.textContent).toContain('mac-studio');
    expect(
      (container.querySelector('[data-testid="lan-share-url-input"]') as HTMLInputElement | null)?.value,
    ).toContain('tok-123');
  });

  it('opens searchable emoji picker and private dislike-to-correction card', async () => {
    const onPick = vi.fn();
    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <ReactionPickerButton onPick={onPick} roomId="room-1" messageId="msg-1" />
        </I18nProvider>,
      );
    });

    await act(async () => {
      (container.querySelector('button[aria-label="Add reaction"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="searchable-emoji-picker"]')).not.toBeNull();

    await act(async () => {
      (container.querySelector('[data-testid="message-dislike-correction-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="private-correction-ask-card"]')).not.toBeNull();
  });
});
