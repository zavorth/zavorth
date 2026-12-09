import { describe, expect, it } from 'vitest';
import {
  ProactivePushNotificationService,
  type ProactivePushEvent,
} from '../../../src/domain/channels/application/ProactivePushNotificationService.ts';
import { attachProactivePushToChannelRegistry } from '../../../src/domain/channels/application/ProactivePushChannelBridge.ts';

describe('Wave 4 — Agnostic ProactivePushNotificationService', () => {
  it('suppresses pushes when operator is focused or turn duration is below threshold', async () => {
    let focused = true;
    const delivered: ProactivePushEvent[] = [];
    const service = new ProactivePushNotificationService({
      minLongTurnDurationMs: 30_000,
      isOperatorFocused: () => focused,
    });
    service.registerAdapter({
      id: 'telegram',
      isAvailable: () => true,
      send: (event) => {
        delivered.push(event);
      },
    });

    const focusedReport = await service.notifyTurnCompleted({
      sessionId: 's1',
      title: 'Turn done',
      summary: 'Finished refactor',
      durationMs: 60_000,
    });
    expect(focusedReport.skipped).toBe(true);
    expect(focusedReport.reason).toBe('operator-focused');

    focused = false;
    const shortTurnReport = await service.notifyTurnCompleted({
      sessionId: 's1',
      title: 'Quick turn',
      summary: 'Done in 2s',
      durationMs: 2_000,
    });
    expect(shortTurnReport.skipped).toBe(true);
    expect(shortTurnReport.reason).toBe('below-duration-threshold');
    expect(delivered).toHaveLength(0);
  });

  it('fans out long turns and approvals to healthy adapters, isolates failures, and deduplicates', async () => {
    let clock = 1_000_000;
    const telegramEvents: ProactivePushEvent[] = [];
    const service = new ProactivePushNotificationService({
      minLongTurnDurationMs: 15_000,
      deduplicationWindowMs: 10_000,
      isOperatorFocused: () => false,
      now: () => clock,
    });

    service.registerAdapter({
      id: 'telegram',
      isAvailable: () => true,
      send: (event) => {
        telegramEvents.push(event);
      },
    });
    service.registerAdapter({
      id: 'satellite-pwa',
      isAvailable: () => true,
      send: () => {
        throw new Error('WebPush subscription expired');
      },
    });

    const approvalReport = await service.notifyApprovalRequired({
      sessionId: 's2',
      approvalId: 'apr-1',
      title: 'Approval needed',
      summary: 'Run database migration',
    });

    expect(approvalReport.skipped).toBe(false);
    expect(approvalReport.deliveries).toEqual([
      { adapterId: 'telegram', delivered: true },
      { adapterId: 'satellite-pwa', delivered: false, error: 'WebPush subscription expired' },
    ]);
    expect(telegramEvents).toHaveLength(1);

    // Duplicate within cooldown window is suppressed
    clock += 3_000;
    const duplicateReport = await service.notifyApprovalRequired({
      sessionId: 's2',
      approvalId: 'apr-1',
      title: 'Approval needed',
      summary: 'Run database migration',
    });
    expect(duplicateReport.skipped).toBe(true);
    expect(duplicateReport.reason).toBe('deduplicated');
  });

  it('dynamically discovers and fans out to any channel gateway in ChannelGatewayRegistry', async () => {
    const receivedByChannel: string[] = [];
    const service = new ProactivePushNotificationService({
      isOperatorFocused: () => false,
      minLongTurnDurationMs: 1_000,
    });

    const detach = attachProactivePushToChannelRegistry({
      service,
      registry: {
        listGateways: () => [
          { id: 'telegram', isConnected: () => true, sendMessage: async () => { receivedByChannel.push('telegram'); } },
          { id: 'discord', isConnected: () => true, sendOutbound: async () => { receivedByChannel.push('discord'); } },
          { id: 'slack', isConnected: () => false, sendMessage: async () => { receivedByChannel.push('slack'); } },
          { id: 'custom-matrix-plugin', isConnected: () => true, sendOutbound: async () => { receivedByChannel.push('custom-matrix-plugin'); } },
        ],
      },
    });

    try {
      const report = await service.notifyTurnCompleted({
        sessionId: 's-mesh',
        title: 'Build finished',
        summary: 'All checks green',
        durationMs: 45_000,
      });
      expect(report.skipped).toBe(false);
      expect(receivedByChannel.sort()).toEqual(['custom-matrix-plugin', 'discord', 'telegram']);
    } finally {
      detach();
    }
  });
});
