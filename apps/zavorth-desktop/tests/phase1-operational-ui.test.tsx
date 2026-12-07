import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { GatewayClientImpl, type Transport } from '@zavorth/gateway-client-core';
import { dispatchGatewayRpc } from '../electron/bridge/gateway/GatewayRpcRouter';
import { DomainInteractiveWidgets } from '../src/presentation/zones/settings/panels/DomainInteractiveWidgets';
import { MeetingConnectorsSection } from '../src/presentation/zones/marketplace/MeetingConnectorsSection';
import * as DomainConsumers from '../src/core/settings/DomainRuntimeConsumers';

describe('Phase 1 Desktop Integration (Backups UI & Meeting Transcript)', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    container = null;
    root = null;
    vi.restoreAllMocks();
  });

  it('routes meeting.transcript through GatewayClientImpl and GatewayRpcRouter', async () => {
    const expectedTranscript = {
      sessionId: 'mtg-42',
      startIndex: 0,
      nextIndex: 1,
      lines: [{ at: '2026-12-06T12:00:00Z', speaker: 'Alice', text: 'Ship Phase 1 cleanly.' }],
    };

    const callSpy = vi.fn().mockResolvedValue(expectedTranscript);
    const transport: Transport = {
      state: 'connected',
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn().mockResolvedValue(undefined),
      call: callSpy,
      notify: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(() => () => {}),
      onServerRequest: vi.fn(() => () => {}),
    };

    const client = new GatewayClientImpl(transport);
    const result = await client.getMeetingTranscript('mtg-42', 0);
    expect(callSpy).toHaveBeenCalledWith('meeting.transcript', { sessionId: 'mtg-42', sinceIndex: 0 });
    expect(result.lines[0]?.text).toBe('Ship Phase 1 cleanly.');

    const routed = await dispatchGatewayRpc(client, {
      method: 'meeting.transcript',
      params: { sessionId: 'mtg-42', sinceIndex: 2 },
    });
    expect(callSpy).toHaveBeenCalledWith('meeting.transcript', { sessionId: 'mtg-42', sinceIndex: 2 });
    expect(routed).toEqual(expectedTranscript);
  });

  it('renders Database & Runtime Backups in Advanced Execution panel and supports create + restore', async () => {
    vi.spyOn(DomainConsumers, 'fetchScreenshotHostStatus').mockResolvedValue(null);
    vi.spyOn(DomainConsumers, 'fetchQuickEntryHostStatus').mockResolvedValue(null);
    vi.spyOn(DomainConsumers, 'fetchUpdatesHostStatus').mockResolvedValue(null);
    vi.spyOn(DomainConsumers, 'fetchUninstallHostSummary').mockResolvedValue(null);

    const listSpy = vi
      .spyOn(DomainConsumers, 'fetchGatewayDbBackups')
      .mockResolvedValueOnce({
        ok: true,
        backups: [
          {
            id: 'db_2026-12-06_manual.sqlite',
            filename: 'db_2026-12-06_manual.sqlite',
            createdAt: '2026-12-06T12:00:00Z',
            size: 20480,
            reason: 'manual',
            connectionCount: 3,
          },
        ],
      })
      .mockResolvedValueOnce({
        ok: true,
        backups: [
          {
            id: 'db_2026-12-06_new.sqlite',
            filename: 'db_2026-12-06_new.sqlite',
            createdAt: '2026-12-06T12:05:00Z',
            size: 24576,
            reason: 'manual',
            connectionCount: 3,
          },
          {
            id: 'db_2026-12-06_manual.sqlite',
            filename: 'db_2026-12-06_manual.sqlite',
            createdAt: '2026-12-06T12:00:00Z',
            size: 20480,
            reason: 'manual',
            connectionCount: 3,
          },
        ],
      });

    const createSpy = vi.spyOn(DomainConsumers, 'createGatewayDbBackup').mockResolvedValue({
      ok: true,
      filename: 'db_2026-12-06_new.sqlite',
      size: 24576,
    });
    const restoreSpy = vi.spyOn(DomainConsumers, 'restoreGatewayDbBackup').mockResolvedValue({
      ok: true,
      connectionCount: 3,
      comboCount: 2,
    });

    await act(async () => {
      root?.render(
        <I18nProvider locale="en">
          <DomainInteractiveWidgets domainId="execution" />
        </I18nProvider>,
      );
    });

    expect(container?.querySelector('[data-testid="host-db-backups"]')).toBeTruthy();
    expect(container?.querySelector('[data-testid="host-db-backup-row-db_2026-12-06_manual.sqlite"]')).toBeTruthy();

    const createBtn = container?.querySelector('[data-testid="host-db-backup-create"]') as HTMLButtonElement;
    await act(async () => {
      createBtn.click();
    });
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(listSpy).toHaveBeenCalledTimes(2);
    expect(container?.querySelector('[data-testid="host-db-backup-row-db_2026-12-06_new.sqlite"]')).toBeTruthy();

    const restoreBtn = container?.querySelector(
      '[data-testid="host-db-backup-restore-db_2026-12-06_manual.sqlite"]',
    ) as HTMLButtonElement;
    await act(async () => {
      restoreBtn.click();
    });
    expect(restoreSpy).toHaveBeenCalledWith('db_2026-12-06_manual.sqlite');
    expect(container?.querySelector('[data-testid="host-db-backup-status"]')?.textContent).toContain('3');
  });

  it('opens meeting provider connect modal in MeetingConnectorsSection and triggers setup test', async () => {
    const setupSpy = vi.spyOn(DomainConsumers, 'setupMeetingProvider').mockResolvedValue({
      providerId: 'google-meet',
      installationReady: true,
      userReady: false,
      checks: [{ id: 'login', state: 'configuration_required' }],
      modes: ['transcribe'],
    });

    await act(async () => {
      root?.render(
        <I18nProvider locale="en">
          <MeetingConnectorsSection />
        </I18nProvider>,
      );
    });

    // No inline live-join form in Marketplace (meeting join is chat-first)
    expect(container?.querySelector('[data-testid="cockpit-meeting-url"]')).toBeNull();

    const connectBtn = container?.querySelector('[data-testid="cockpit-meeting-connect-google-meet"]') as HTMLButtonElement;
    expect(connectBtn).toBeTruthy();

    await act(async () => {
      connectBtn.click();
    });

    const testBtn = container?.querySelector('[data-testid="cockpit-meeting-setup-test-google-meet"]') as HTMLButtonElement;
    expect(testBtn).toBeTruthy();
    await act(async () => {
      testBtn.click();
    });
    expect(setupSpy).toHaveBeenCalledWith({ providerId: 'google-meet', action: 'test' });
  });
});
