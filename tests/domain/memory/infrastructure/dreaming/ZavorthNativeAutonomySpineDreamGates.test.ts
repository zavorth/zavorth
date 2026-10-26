import { MnemosDreamCycleService } from '../../../../../src/domain/memory/infrastructure/dreaming/MnemosDreamCycleService.js';
import { ZavorthNativeAutonomySpineService } from '../../../../../src/domain/platform-ecosystem/application/ZavorthNativeAutonomySpineService.js';

describe('Zavorth native autonomy spine - dream cycle gates (F21 wiring)', () => {
  const now = () => new Date('2026-06-05T12:00:00.000Z');

  const baseTurn = {
    turnId: 'turn-gates',
    sessionId: 'session-gates',
    outcome: 'success' as const,
    userMessage: 'proceed with the planned deploy checklist',
    assistantResponse: 'Checklist reviewed and confirmed.',
    toolReceipts: [],
    toolCallCount: 0,
  };

  const baseDreamCycle = {
    storeId: 'mnemos-gates-test',
    sessions: [
      {
        sessionId: 'session-gates',
        createdAt: '2026-06-05T11:00:00.000Z',
        summary: 'Deploy checklist reviewed for the Sunday maintenance window.',
        observations: [
          {
            id: 'obs-gates',
            kind: 'project-fact' as const,
            text: 'Deploy window is Sunday morning for the production cluster migration window.',
            evidenceRefs: ['turn-gates'],
            updatedAt: '2026-06-05T11:01:00.000Z',
            confidence: 0.9,
          },
        ],
      },
    ],
    promotionThresholds: { minSignals: 1, minScore: 0.1 },
  };

  it('applies F21 gates by default when the caller does not set the flags', async () => {
    const service = new ZavorthNativeAutonomySpineService({
      now,
      dreamCycle: new MnemosDreamCycleService({ now }),
    });
    const snapshot = await service.buildSnapshot({
      turn: baseTurn,
      dreamCycle: { ...baseDreamCycle, requireBacktestLift: false },
    });
    const kinds = (snapshot.dreamCycle?.actions || []).map((action) => action.kind);
    expect(kinds.some((kind) => kind.startsWith('dialectic-'))).toBe(true);
    expect(kinds).toContain('economy-retain');
    expect(snapshot.safety.rawSecretsSerialized).toBe(false);
  });

  it('defaults requireBacktestLift to true so unproven candidates are quarantined', async () => {
    const service = new ZavorthNativeAutonomySpineService({
      now,
      dreamCycle: new MnemosDreamCycleService({ now }),
    });
    const snapshot = await service.buildSnapshot({ turn: baseTurn, dreamCycle: baseDreamCycle });
    const kinds = (snapshot.dreamCycle?.actions || []).map((action) => action.kind);
    const ranBacktest =
      kinds.includes('backtest-promoted') || kinds.includes('quarantine-unproven-lift');
    expect(ranBacktest).toBe(true);
  });

  it('respects explicit flags set to false by the caller', async () => {
    const service = new ZavorthNativeAutonomySpineService({
      now,
      dreamCycle: new MnemosDreamCycleService({ now }),
    });
    const snapshot = await service.buildSnapshot({
      turn: baseTurn,
      dreamCycle: {
        ...baseDreamCycle,
        requireBacktestLift: false,
        enableDialecticDebate: false,
        enableEconomyGovernance: false,
      },
    });
    const kinds = (snapshot.dreamCycle?.actions || []).map((action) => action.kind);
    expect(kinds.some((kind) => kind.startsWith('dialectic-'))).toBe(false);
    expect(kinds.some((kind) => kind.startsWith('economy-'))).toBe(false);
    for (const memory of snapshot.dreamCycle?.candidateStore.memories || []) {
      expect(memory.debateVerdict).toBeUndefined();
      expect(memory.backtestReceipt).toBeUndefined();
    }
  });
});
