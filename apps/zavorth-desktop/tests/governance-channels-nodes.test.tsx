import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  fetchCommandLanesSnapshot,
  fetchRuntimeLogsSnapshot,
  runMaintenanceAction,
} from '../src/core/settings/GovernanceRuntimeService';
import {
  decidePairingRequest,
  decidePairingRequestOnGateway,
  generateTelegramPairingSession,
  messagingChannelsStore,
  pairingQueueStore,
  registerWebhookEndpoint,
  removeWebhookEndpoint,
  toggleMessagingChannel,
  webhookEndpointsStore,
} from '../src/core/settings/ChannelsRuntimeService';
import { GovernanceOpsPanel } from '../src/presentation/zones/settings/panels/GovernanceOpsPanel';
import { MessagingChannelsPanel } from '../src/presentation/zones/settings/panels/MessagingChannelsPanel';

const gatewayHttpCalls = vi.hoisted(
  () => [] as Array<{ path: string; body: string | undefined }>,
);

// Only the channel pairing decision is intercepted; every other gateway call
// keeps the real client behaviour.
vi.mock('../src/core/gateway/gatewayHttpClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/core/gateway/gatewayHttpClient')>();
  return {
    ...actual,
    fetchGatewayHttpJson: async (path: string, init?: RequestInit) => {
      gatewayHttpCalls.push({
        path,
        body: typeof init?.body === 'string' ? init.body : undefined,
      });
      if (path.startsWith('/api/channels/pairing/requests/')) {
        return { ok: true, status: 200, data: { ok: true } };
      }
      return actual.fetchGatewayHttpJson(path, init);
    },
  };
});

describe('Phase 2 — Governance, Channels & Cloud Nodes', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    localStorage.clear();
    pairingQueueStore.set([]);
    webhookEndpointsStore.set([]);
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('produces honest Command Lanes, Runtime Logs, and Maintenance diagnostics', async () => {
    const lanes = await fetchCommandLanesSnapshot();
    expect(lanes.length).toBeGreaterThanOrEqual(3);
    expect(lanes.some((l) => l.laneId === 'gateway-rpc')).toBe(true);

    const logs = await fetchRuntimeLogsSnapshot();
    expect(logs.length).toBeGreaterThanOrEqual(1);

    const doctor = await runMaintenanceAction('doctor');
    expect(doctor.action).toBe('doctor');
    expect(doctor.details.length).toBeGreaterThanOrEqual(1);

    const audit = await runMaintenanceAction('security-audit');
    expect(audit.action).toBe('security-audit');
  });

  it('manages Telegram QR pairing queue and outbound webhooks cleanly', () => {
    toggleMessagingChannel('telegram', true);
    expect(messagingChannelsStore.get().find((c) => c.id === 'telegram')?.enabled).toBe(true);

    const session = generateTelegramPairingSession('@ZavorthOpsBot');
    expect(session.deepLink).toBe(`https://t.me/ZavorthOpsBot?start=pair_${session.code}`);
    expect(pairingQueueStore.get()).toHaveLength(1);

    const reqId = pairingQueueStore.get()[0]!.id;
    decidePairingRequest(reqId, 'approved');
    expect(messagingChannelsStore.get().find((c) => c.id === 'telegram')?.status).toBe('connected');

    expect(registerWebhookEndpoint({ name: 'Bad', url: 'ftp://invalid', events: [] })).toBeNull();
    const hook = registerWebhookEndpoint({
      name: 'Ops Hook',
      url: 'https://hooks.example.com/zavorth',
      events: ['session.completed'],
    });
    expect(hook).not.toBeNull();
    expect(webhookEndpointsStore.get()).toHaveLength(1);

    removeWebhookEndpoint(hook!.id);
    expect(webhookEndpointsStore.get()).toHaveLength(0);
  });

  it('sends the pairing decision to the request-scoped gateway route', async () => {
    gatewayHttpCalls.length = 0;

    const accepted = await decidePairingRequestOnGateway('pair-contract-1', 'approved');

    expect(accepted).toBe(true);
    const pairingCall = gatewayHttpCalls.find((call) => call.path.includes('/api/channels/pairing/'));
    expect(pairingCall?.path).toBe('/api/channels/pairing/requests/pair-contract-1/decision');
    expect(JSON.parse(pairingCall?.body ?? '{}')).toMatchObject({
      requestId: 'pair-contract-1',
      decision: 'approved',
    });
    // The canonical DM pairing route is no longer used by the channel caller.
    expect(gatewayHttpCalls.some((call) => call.path === '/api/channels/pairing/decide')).toBe(false);
  });

  it('renders GovernanceOpsPanel and switches across approvals, logs, and maintenance tabs', async () => {
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <I18nProvider locale="en">
          <GovernanceOpsPanel />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="governance-approvals-section"]')).not.toBeNull();

    await act(async () => {
      (container.querySelector('[data-testid="governance-tab-logs"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="governance-logs-section"]')).not.toBeNull();

    await act(async () => {
      (
        container.querySelector('[data-testid="governance-tab-maintenance"]') as HTMLButtonElement
      ).click();
    });
    expect(
      container.querySelector('[data-testid="governance-maintenance-section"]'),
    ).not.toBeNull();

    await act(async () => {
      (
        container.querySelector('[data-testid="maintenance-run-doctor"]') as HTMLButtonElement
      ).click();
    });
    for (let attempt = 0; attempt < 30; attempt += 1) {
      if (container.querySelector('[data-testid="maintenance-reports"]')) break;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 40));
      });
    }
    expect(container.querySelector('[data-testid="maintenance-reports"]')).not.toBeNull();

    act(() => root.unmount());
  });

  it('renders MessagingChannelsPanel and requires bot handle before generating real QR', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="pt">
          <MessagingChannelsPanel />
        </I18nProvider>,
      );
    });

    const qrBtn = container.querySelector(
      '[data-testid="telegram-generate-qr-btn"]',
    ) as HTMLButtonElement;
    expect(qrBtn).not.toBeNull();
    // Never fabricates a fake pairing request before a real user scans
    expect(container.querySelector('[data-testid="channels-pairing-queue"]')).toBeNull();

    act(() => {
      (container.querySelector('[data-testid="channels-tab-webhooks"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="channels-webhooks-section"]')).not.toBeNull();

    act(() => root.unmount());
  });
});
