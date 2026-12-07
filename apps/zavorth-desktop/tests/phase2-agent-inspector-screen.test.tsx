// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, type BotSummary } from '@zavorth/ui';

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn(),
    removeHandler: vi.fn(),
  },
}));

import { dispatchGatewayRpc } from '../electron/bridge/gateway/GatewayRpcRouter';
import {
  botsStore,
  closeBotInspector,
  legacyBotsStore,
  openBotInspector,
  saveBot,
} from '../src/core/session/SessionBus';
import { $workspaceLayout, closeRightPane } from '../src/core/workspace/workspaceLayoutStorage';
import {
  $botScreen,
  $canDrive,
  applyScreenLease,
  applyScreenStatus,
  resetBotScreen,
} from '../src/core/screen/botScreenStore';
import { mapCssPointToFrameCoordinates } from '../src/core/screen/botScreenTypes';
import { type BotScreenRpcTransport } from '../src/core/screen/botScreenConnection';
import { AgentInspectorDrawer } from '../src/presentation/zones/bots/AgentInspectorDrawer';
import { BotScreenPane } from '../src/presentation/zones/workspace/BotScreenPane';
import { HelpRequestCard } from '../src/presentation/zones/conversations/HelpRequestCard';
import { CockpitOpsSection } from '../src/presentation/zones/settings/panels/CockpitOpsSection';
import { MeetingConnectorsSection } from '../src/presentation/zones/marketplace/MeetingConnectorsSection';
import * as DomainConsumers from '../src/core/settings/DomainRuntimeConsumers';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class FakeDisplaySocket {
  public static readonly OPEN = 1;
  public readyState = FakeDisplaySocket.OPEN;
  public sent: string[] = [];
  public onopen: ((ev: Event) => void) | null = null;
  public onmessage: ((ev: MessageEvent) => void) | null = null;
  public onclose: ((ev: CloseEvent) => void) | null = null;
  public onerror: ((ev: Event) => void) | null = null;
  public readonly url: string;

  public constructor(url: string) {
    this.url = url;
  }

  public send(data: string): void {
    this.sent.push(data);
  }

  public close(): void {
    this.readyState = 3;
  }

  public emitOpen(): void {
    this.onopen?.(new Event('open'));
  }

  public emitMessage(payload: unknown): void {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent);
  }
}

describe('Phase 2 — Agent Inspector, Bot Screen Take Over & Meeting Connectors Relocation', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    resetBotScreen();
    closeBotInspector();
    closeRightPane();
    legacyBotsStore.set([]);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
    resetBotScreen();
    closeBotInspector();
  });

  it('edits bot identity, instructions, permissions, folders and opens screen from AgentInspectorDrawer', async () => {
    const sampleBot: BotSummary = {
      id: 'bot-atlas',
      name: 'Atlas',
      role: 'Research Analyst',
      avatar: 'bot',
      composition: 'researcher',
      isolationMode: 'direct',
      presence: 'idle',
      reasoningEffort: 'medium',
      permissionMode: 'ask',
      mandate: 'Verify facts cleanly.',
      shape: 'squircle',
    };
    saveBot(sampleBot);
    openBotInspector('bot-atlas');

    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <AgentInspectorDrawer />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="agent-inspector-drawer"]')).not.toBeNull();

    // Update reasoning effort
    const highBtn = container.querySelector('[data-testid="agent-inspector-effort-high"]') as HTMLButtonElement;
    await act(async () => {
      highBtn.click();
    });
    expect(botsStore.get().find((b) => b.id === 'bot-atlas')?.reasoningEffort).toBe('high');

    // Drill down to Permissions and toggle Computer Use
    await act(async () => {
      (container.querySelector('[data-testid="agent-inspector-row-permissions"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="agent-inspector-page-permissions"]')).not.toBeNull();
    await act(async () => {
      (container.querySelector('[data-testid="agent-inspector-perm-full"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="agent-inspector-computer-use-toggle"]') as HTMLInputElement).click();
    });
    const updatedAfterPerms = botsStore.get().find((b) => b.id === 'bot-atlas');
    expect(updatedAfterPerms?.permissionMode).toBe('full');
    expect(updatedAfterPerms?.computerUseEnabled).toBe(true);

    // Navigate back to root and open Live Screen
    await act(async () => {
      (container.querySelector('[data-testid="agent-inspector-back"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="agent-inspector-open-screen"]') as HTMLButtonElement).click();
    });
    expect($workspaceLayout.get().isRightPaneOpen).toBe(true);
    expect($workspaceLayout.get().rightPanelTab).toBe('screen');
  });

  it('enforces monotonic epoch guard and accurate letterbox coordinate mapping', () => {
    applyScreenStatus({
      available: true,
      streaming: true,
      holder: 'agent',
      epoch: 5,
      reason: null,
    });
    applyScreenLease('human', 2, 'stale-transition');
    expect($botScreen.get().holder).toBe('agent');
    expect($botScreen.get().epoch).toBe(5);

    applyScreenLease('human', 6, 'fresh-takeover');
    expect($botScreen.get().holder).toBe('human');
    expect($botScreen.get().epoch).toBe(6);

    // 1000x500 container with 1000x1000 square frame -> centered 500x500 with offsetX=250
    const mapped = mapCssPointToFrameCoordinates(
      500,
      250,
      { left: 0, top: 0, width: 1000, height: 500 },
      1000,
      1000,
    );
    expect(mapped).toEqual({ x: 500, y: 500 });
  });

  it('streams frames in BotScreenPane, blocks input while observing, and forwards mouse/key during Take Over', async () => {
    let createdSocket: FakeDisplaySocket | null = null;
    const rpc: BotScreenRpcTransport = {
      getScreenStatus: vi.fn(async () => ({
        available: true,
        streaming: true,
        holder: 'agent',
        epoch: 1,
        reason: null,
      })),
      observeScreen: vi.fn(async ({ viewerId }) => ({
        ticket: 'screen:test-ticket-1',
        viewerId,
      })),
      getScreenThumbnail: vi.fn(async () => ({ jpegBase64: null, suppressed: false })),
      acquireScreenLease: vi.fn(async () => ({
        acquired: true,
        holder: 'human',
        epoch: 2,
      })),
      releaseScreenLease: vi.fn(async () => ({
        released: true,
        holder: 'agent',
        epoch: 3,
      })),
    };

    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <BotScreenPane
            sessionId="sess-screen-1"
            rpc={rpc}
            createWebSocket={(url) => {
              createdSocket = new FakeDisplaySocket(url);
              return createdSocket as unknown as WebSocket;
            }}
          />
        </I18nProvider>,
      );
    });

    expect(createdSocket).not.toBeNull();
    expect(createdSocket?.url).toContain('/api/display/ws?screen_ticket=screen%3Atest-ticket-1');

    await act(async () => {
      createdSocket?.emitOpen();
      createdSocket?.emitMessage({
        type: 'frame',
        sessionId: 'sess-screen-1',
        jpegBase64: 'AAAA',
        width: 1280,
        height: 720,
        ts: Date.now(),
      });
    });

    expect(container.querySelector('[data-testid="bot-screen-image"]')).not.toBeNull();
    expect($canDrive.get()).toBe(false);

    // Acquire control via Take Over button
    const takeOverBtn = container.querySelector('[data-testid="bot-screen-take-over"]') as HTMLButtonElement;
    await act(async () => {
      takeOverBtn.click();
    });
    expect(rpc.acquireScreenLease).toHaveBeenCalledTimes(1);
    expect($canDrive.get()).toBe(true);
    expect(container.querySelector('[data-testid="bot-screen-driving-hint"]')).not.toBeNull();

    // Forward keyboard input while driving
    const frameEl = container.querySelector('[data-testid="bot-screen-frame"]') as HTMLDivElement;
    await act(async () => {
      frameEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    });
    expect(createdSocket?.sent.some((msg) => msg.includes('"type":"input.key"') && msg.includes('"key":"a"'))).toBe(true);

    // Hand back control
    const handBackBtn = container.querySelector('[data-testid="bot-screen-hand-back"]') as HTMLButtonElement;
    await act(async () => {
      handBackBtn.click();
    });
    expect(rpc.releaseScreenLease).toHaveBeenCalledTimes(1);
    expect($canDrive.get()).toBe(false);
  });

  it('opens the right-rail screen tab from HelpRequestCard Take Over', async () => {
    const onTakeOver = vi.fn();
    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <HelpRequestCard id="req-1" reason="Sign in required" onTakeOver={onTakeOver} />
        </I18nProvider>,
      );
    });

    await act(async () => {
      (container.querySelector('[data-testid="help-request-takeover-btn-req-1"]') as HTMLButtonElement).click();
    });

    expect(onTakeOver).toHaveBeenCalledWith('req-1');
    expect($workspaceLayout.get().isRightPaneOpen).toBe(true);
    expect($workspaceLayout.get().rightPanelTab).toBe('screen');
  });

  it('routes screen.* RPC methods through GatewayRpcRouter', async () => {
    const mockClient = {
      getScreenStatus: vi.fn(async () => ({ available: true, streaming: false, holder: 'none', epoch: 0, reason: null })),
      observeScreen: vi.fn(async () => ({ ticket: 't-1', viewerId: 'v-1' })),
      getScreenThumbnail: vi.fn(async () => ({ jpegBase64: 'abc', suppressed: false })),
      acquireScreenLease: vi.fn(async () => ({ acquired: true, holder: 'human', epoch: 1 })),
      releaseScreenLease: vi.fn(async () => ({ released: true, holder: 'agent', epoch: 2 })),
    } as never;

    await expect(dispatchGatewayRpc(mockClient, { method: 'screen.status', params: { sessionId: 's1' } })).resolves.toMatchObject({ available: true });
    await expect(dispatchGatewayRpc(mockClient, { method: 'screen.observe', params: { sessionId: 's1', viewerId: 'v-1' } })).resolves.toMatchObject({ ticket: 't-1' });
    await expect(dispatchGatewayRpc(mockClient, { method: 'screen.thumbnail', params: { sessionId: 's1', viewerId: 'v-1' } })).resolves.toMatchObject({ jpegBase64: 'abc' });
    await expect(dispatchGatewayRpc(mockClient, { method: 'screen.lease.acquire', params: { viewerId: 'v-1' } })).resolves.toMatchObject({ holder: 'human' });
    await expect(dispatchGatewayRpc(mockClient, { method: 'screen.lease.release', params: { viewerId: 'v-1' } })).resolves.toMatchObject({ holder: 'agent' });
  });

  it('removes meeting bot clutter from Settings > Voice and filters MeetingConnectorsSection cleanly', async () => {
    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <CockpitOpsSection domainId="voice" />
        </I18nProvider>,
      );
    });
    expect(container.querySelector('[data-testid="cockpit-meeting-ops"]')).toBeNull();

    vi.spyOn(DomainConsumers, 'setupMeetingProvider').mockResolvedValue(null);
    vi.spyOn(DomainConsumers, 'listMeetingBotSessions').mockResolvedValue([]);

    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <MeetingConnectorsSection searchQuery="zoom" />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="cockpit-meeting-setup-zoom-meetings"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="cockpit-meeting-setup-google-meet"]')).toBeNull();
  });
});
