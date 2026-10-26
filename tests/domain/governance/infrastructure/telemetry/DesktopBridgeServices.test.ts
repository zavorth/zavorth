import DatabaseLib from 'better-sqlite3';
import { TelemetryLedgerService } from '../../../../../src/domain/governance/infrastructure/telemetry/TelemetryLedgerService';
import { DesktopUsageActivityBridgeService } from '../../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopUsageActivityBridgeService.js';
import {
  DesktopTurnLoopBridgeService,
  type DesktopTurnStreamEvent,
} from '../../../../../src/domain/surface/infrastructure/adapters/desktop-bridge/DesktopTurnLoopBridgeService.js';
import type { CentralChannelRuntimeService } from '../../../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';

describe('Desktop Bridge Services', () => {
  let rawDb: ReturnType<typeof DatabaseLib>;
  let ledgerService: TelemetryLedgerService;

  beforeEach(async () => {
    rawDb = new DatabaseLib(':memory:');
    ledgerService = new TelemetryLedgerService({ rawDb });
    await ledgerService.initialize();
  });

  afterEach(() => {
    rawDb.close();
  });

  describe('DesktopUsageActivityBridgeService', () => {
    it('returns dashboard payload and records turns accurately', async () => {
      const bridge = new DesktopUsageActivityBridgeService(ledgerService);

      const initialPayload = await bridge.getDashboardPayload();
      expect(initialPayload.metrics.totalTokens).toBe(0);
      expect(initialPayload.heatmap.weeks).toHaveLength(53);

      await bridge.recordTurn({
        sessionId: 'session-desktop-1',
        turnId: 'turn-1',
        promptTokens: 150,
        completionTokens: 350,
        totalTokens: 500,
        toolsInvoked: ['@computer-use', '@terminal'],
        reasoningEffort: 'high',
        fastMode: false,
        createdAt: new Date().toISOString(),
      });

      const updatedPayload = await bridge.getDashboardPayload();
      expect(updatedPayload.metrics.totalTokens).toBe(500);
      expect(updatedPayload.metrics.currentStreakDays).toBe(1);
      expect(updatedPayload.topTools).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ tool: '@computer-use', executions: 1 }),
          expect.objectContaining({ tool: '@terminal', executions: 1 }),
        ]),
      );
    });
  });

  describe('DesktopTurnLoopBridgeService with Telemetry', () => {
    it('broadcasts stream events and logs turn telemetry on completion', async () => {
      const mockChannelRuntime: Partial<CentralChannelRuntimeService> = {
        receiveCanonicalEvent: jest.fn().mockResolvedValue({
          status: 'ok',
          response: {
            text: 'Hello from Zavorth Sovereign Agent!',
            surfaceResponse: null,
            actions: [],
          },
        }),
      };

      const turnLoopBridge = new DesktopTurnLoopBridgeService(
        mockChannelRuntime as CentralChannelRuntimeService,
        null,
        ledgerService,
      );

      const events: DesktopTurnStreamEvent[] = [];
      const unsubscribe = turnLoopBridge.subscribe((e) => {
        events.push(e);
      });

      const receipt = await turnLoopBridge.submitTurn({
        sessionId: 'test-session-stream',
        text: 'Hello Zavorth, run diagnostics',
        metadata: {
          reasoningEffort: 'high',
          fastMode: false,
        },
      });

      unsubscribe();

      expect(receipt.status).toBe('succeeded');
      expect(receipt.sessionId).toBe('test-session-stream');
      expect(receipt.textLength).toBeGreaterThan(0);

      // Verify streamed events
      const startEvt = events.find((e) => e.type === 'message.start');
      const deltaEvts = events.filter((e) => e.type === 'message.delta');
      const completeEvt = events.find((e) => e.type === 'message.complete');

      expect(startEvt).toBeDefined();
      expect(deltaEvts.length).toBeGreaterThan(0);
      expect(completeEvt).toBeDefined();

      // Allow async ledger record to settle
      await new Promise((r) => setTimeout(r, 50));

      const payload = await ledgerService.getDashboardPayload();
      expect(payload.metrics.totalTokens).toBeGreaterThan(0);
    });
  });
});
