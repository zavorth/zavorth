import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  fetchCommandLanesSnapshot,
  fetchRuntimeLogsSnapshot,
  runMaintenanceAction,
} from '../src/core/settings/GovernanceRuntimeService';
import {
  decidePairingRequest,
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
