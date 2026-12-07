// @vitest-environment jsdom
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { I18nProvider } from '@zavorth/ui';

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn(),
    removeHandler: vi.fn(),
  },
}));

import { dispatchGatewayRpc } from '../electron/bridge/gateway/GatewayRpcRouter';
import {
  createProviderRadarController,
  validateRadarEndpointUrl,
} from '../electron/bridge/ProviderRadarBridge';
import { CockpitOpsSection, ProviderRadarAndFoldersSection } from '../src/presentation/zones/settings/panels/CockpitOpsSection';
import { MeetingConnectorsSection } from '../src/presentation/zones/marketplace/MeetingConnectorsSection';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient';
import { desktopBridge } from '../src/core/bridge/DesktopBridge';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('F3 Cockpit Parity & Provider Radar Bridge', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    setRendererGatewayClient(null);
    await act(async () => {
      root?.unmount();
    });
    container?.remove();
    vi.restoreAllMocks();
  });

  it('routes all new Cockpit RPCs through GatewayRpcRouter', async () => {
    const clientMock = {
      listSessionBranches: vi.fn(async () => ({ sessionKey: 'main', activeBranchId: 'main', branches: [], rewinds: [] })),
      switchSessionBranch: vi.fn(async () => ({ ok: true, sessionKey: 'main', activeBranchId: 'b2', branches: [] })),
      getWorkboard: vi.fn(async () => ({ sessionKey: 'main', title: 'Board', revision: 1, updatedAt: 1, items: [] })),
      updateWorkboard: vi.fn(async () => ({ sessionKey: 'main', title: 'Board', revision: 2, updatedAt: 2, items: [] })),
      runWorkboardAction: vi.fn(async () => ({ ok: true, action: 'complete', board: { sessionKey: 'main', title: 'Board', revision: 3, updatedAt: 3, items: [] } })),
      listDevices: vi.fn(async () => ({ pending: [], paired: [] })),
      approveDevicePairing: vi.fn(async (requestId: string) => ({ requestId, device: { deviceId: 'd1' } })),
      rejectDevicePairing: vi.fn(async (requestId: string) => ({ requestId, deviceId: 'd1', rejected: true })),
      removeDevice: vi.fn(async (deviceId: string) => ({ deviceId, removed: true })),
      renameDevice: vi.fn(async (deviceId: string, label: string) => ({ deviceId, label })),
      rotateDeviceToken: vi.fn(async () => ({ deviceId: 'd1', role: 'operator', token: 'tok', scopes: [], rotatedAtMs: 1, tokenDelivery: 'in-band' })),
      revokeDeviceToken: vi.fn(async () => ({ deviceId: 'd1', role: 'operator', revokedAtMs: 1 })),
      getUpdateStatus: vi.fn(async () => ({ currentVersion: '1.0.0', latestVersion: '1.0.0', updateAvailable: false, channel: 'stable', lastCheckedAt: null, running: false, statusText: 'Up to date', lastRun: null })),
      checkUpdate: vi.fn(async () => ({ currentVersion: '1.0.0', latestVersion: '1.0.1', updateAvailable: true, channel: 'stable', lastCheckedAt: 1, running: false, statusText: 'Update available', lastRun: null })),
      runUpdate: vi.fn(async () => ({ currentVersion: '1.0.1', latestVersion: '1.0.1', updateAvailable: false, channel: 'stable', lastCheckedAt: 1, running: false, statusText: 'Updated', lastRun: null })),
      getMeetingStatus: vi.fn(async () => ({ activeCount: 0, totalCount: 0, activeSession: null })),
      listMeetingSessions: vi.fn(async () => ({ sessions: [] })),
      setupMeetingProvider: vi.fn(async () => ({ providerId: 'google-meet', installationReady: true, userReady: false })),
      joinMeeting: vi.fn(async () => ({ ok: true, session: { sessionId: 'm1' } })),
      leaveMeeting: vi.fn(async () => ({ ok: true, session: { sessionId: 'm1', status: 'ended' } })),
    } as never;

    await dispatchGatewayRpc(clientMock, { method: 'session.branches.list', params: { sessionKey: 'main' } });
    await dispatchGatewayRpc(clientMock, { method: 'board.get', params: { sessionKey: 'main' } });
    await dispatchGatewayRpc(clientMock, { method: 'device.pair.list' });
    await dispatchGatewayRpc(clientMock, { method: 'update.check', params: { channel: 'beta' } });
    await dispatchGatewayRpc(clientMock, { method: 'meeting.join', params: { meetingUrl: 'https://meet.example.com/1' } });
    await dispatchGatewayRpc(clientMock, { method: 'meeting.setup', params: { providerId: 'google-meet', action: 'test' } });

    expect(clientMock.listSessionBranches).toHaveBeenCalledWith('main');
    expect(clientMock.getWorkboard).toHaveBeenCalledWith('main');
    expect(clientMock.listDevices).toHaveBeenCalled();
    expect(clientMock.checkUpdate).toHaveBeenCalledWith('beta');
    expect(clientMock.joinMeeting).toHaveBeenCalledWith({ meetingUrl: 'https://meet.example.com/1' });
    expect(clientMock.setupMeetingProvider).toHaveBeenCalledWith({ providerId: 'google-meet', action: 'test' });
  });

  it('enforces SSRF protection and persists model folders in ProviderRadarBridge', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-radar-test-'));
    try {
      expect(validateRadarEndpointUrl('http://127.0.0.1:8080/v1/models', false)).toBeNull();
      expect(validateRadarEndpointUrl('http://127.0.0.1:8080/v1/models', true)).not.toBeNull();

      const controller = createProviderRadarController({
        foldersFile: path.join(tempDir, 'model-folders.json'),
        allowPrivateUrls: () => false,
        fetchFn: (async () => ({
          ok: true,
          status: 200,
          json: async () => ({ data: [{ id: 'model-a' }, { id: 'model-b' }] }),
        })) as unknown as typeof fetch,
      });

      const snap = await controller.probeProvider({
        id: 'custom-remote',
        label: 'Remote Gateway',
        modelsUrl: 'https://models.example.com/v1/models',
      });
      expect(snap.status).toBe('online');
      expect(snap.modelCount).toBe(2);

      const folders = controller.saveFolder({ id: 'team-prod', label: 'Production Models' });
      expect(folders.some((f) => f.id === 'team-prod')).toBe(true);
      const assigned = controller.assignModels('team-prod', ['model-a', 'model-b']);
      expect(assigned.find((f) => f.id === 'team-prod')?.modelIds).toEqual(['model-a', 'model-b']);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('renders CockpitOpsSection and ProviderRadarAndFoldersSection with live gateway/IPC actions', async () => {
    const mockClient = {
      state: 'connected',
      listDevices: vi.fn(async () => ({
        pending: [{ requestId: 'req-1', deviceId: 'node-new', publicKey: 'pk1', role: 'operator', scopes: ['operator.read'], ts: 1 }],
        paired: [],
      })),
      approveDevicePairing: vi.fn(async () => ({
        requestId: 'req-1',
        device: { deviceId: 'node-new', publicKey: 'pk1', role: 'operator', roles: ['operator'], scopes: ['operator.read'], createdAtMs: 1, tokens: {} },
      })),
      getUpdateStatus: vi.fn(async () => ({
        currentVersion: '1.0.0',
        latestVersion: '1.1.0',
        updateAvailable: true,
        channel: 'stable',
        lastCheckedAt: null,
        running: false,
        statusText: 'Update available: 1.1.0',
        lastRun: null,
      })),
      checkUpdate: vi.fn(async () => ({
        currentVersion: '1.0.0',
        latestVersion: '1.1.0',
        updateAvailable: true,
        channel: 'stable',
        lastCheckedAt: 100,
        running: false,
        statusText: 'Update available: 1.1.0',
        lastRun: null,
      })),
      getWorkboard: vi.fn(async () => ({
        sessionKey: 'main',
        title: 'Session Workboard',
        revision: 1,
        updatedAt: 1,
        items: [],
      })),
      listSessionBranches: vi.fn(async () => ({
        sessionKey: 'main',
        activeBranchId: 'main',
        branches: [{ id: 'main', label: 'Main timeline', parentEntryId: null, createdAt: 1, messageCount: 0 }],
        rewinds: [],
      })),
    };
    setRendererGatewayClient(mockClient as never);
    Object.defineProperty(desktopBridge, 'isElectron', { configurable: true, get: () => true });
    vi.spyOn(desktopBridge, 'sendIpc').mockImplementation(async (channel: string) => {
      if (channel === 'zavorth:model-folders:list') {
        return [{ id: 'f1', label: 'Local Fast', icon: '⚡', smartRule: 'local', modelIds: ['m1'], updatedAt: 1 }];
      }
      if (channel === 'zavorth:radar:get-snapshots') {
        return [];
      }
      if (channel === 'zavorth:radar:probe-all') {
        return [{ provider: 'local', label: 'Local', status: 'online', latencyMs: 12, modelCount: 2, models: ['m1', 'm2'], lastCheckedAt: '2026-11-24T00:00:00Z' }];
      }
      return [];
    });

    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <CockpitOpsSection domainId="gateway" />
          <CockpitOpsSection domainId="chat" />
          <ProviderRadarAndFoldersSection />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="cockpit-pending-device-req-1"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="cockpit-update-version"]')?.textContent).toContain('1.1.0');
    expect(container.querySelector('[data-testid="cockpit-branch-main"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="model-folder-row-f1"]')).not.toBeNull();

    const scanBtn = container.querySelector('[data-testid="providers-radar-scan"]') as HTMLButtonElement;
    await act(async () => {
      scanBtn.click();
    });
    expect(container.querySelector('[data-testid="radar-snapshot-local"]')?.textContent).toContain('12ms');
  });

  it('guides Meeting provider setup without treating unknown configuration as ready', async () => {
    const setupMeetingProvider = vi.fn(async (params: { providerId: string; action: string }) => ({
      providerId: params.providerId,
      providerLabel: params.providerId,
      installed: true as const,
      installationReady: true,
      userReady: false,
      checks: [{ id: 'login' as const, state: 'configuration_required' as const, message: 'Sign in required.' }],
      modes: [],
      ...(params.action === 'test' ? { tested: true } : {}),
    }));
    const joinMeeting = vi.fn(async () => ({ ok: true, session: null }));
    setRendererGatewayClient({
      state: 'connected',
      listMeetingSessions: vi.fn(async () => ({ sessions: [] })),
      setupMeetingProvider,
      joinMeeting,
    } as never);

    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <MeetingConnectorsSection />
        </I18nProvider>,
      );
    });

    for (const providerId of ['google-meet', 'zoom-meetings', 'teams-meetings', 'slack-huddles']) {
      expect(container.querySelector(`[data-testid="cockpit-meeting-setup-${providerId}"]`)).not.toBeNull();
    }

    // Clicking Connect opens the provider configuration modal where Test & Open Login live
    const connectBtn = container.querySelector('[data-testid="cockpit-meeting-connect-google-meet"]') as HTMLButtonElement;
    await act(async () => {
      connectBtn.click();
    });
    expect(container.querySelector('[data-testid="cockpit-meeting-modal-google-meet"]')?.textContent).toContain('Configuration required');

    const testButton = container.querySelector('[data-testid="cockpit-meeting-setup-test-google-meet"]') as HTMLButtonElement;
    await act(async () => {
      testButton.click();
    });
    expect(setupMeetingProvider).toHaveBeenCalledWith({ providerId: 'google-meet', action: 'test' });
  });
});
