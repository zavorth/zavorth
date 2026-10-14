import DatabaseLib from 'better-sqlite3';
import { TelemetryLedgerService } from '../../../../../src/domain/governance/infrastructure/telemetry/TelemetryLedgerService';

describe('TelemetryLedgerService', () => {
  let rawDb: ReturnType<typeof DatabaseLib>;
  let service: TelemetryLedgerService;

  beforeEach(async () => {
    rawDb = new DatabaseLib(':memory:');
    service = new TelemetryLedgerService({ rawDb });
    await service.initialize();
  });

  afterEach(() => {
    rawDb.close();
  });

  it('records turns and computes consolidated metrics accurately', async () => {
    const now = Date.now();
    const t0 = new Date(now - 600000).toISOString();
    const t1 = new Date(now).toISOString(); // exactly 10 mins (600s) later

    await service.recordTurn({
      sessionId: 'session-alpha',
      turnId: 'turn-1',
      promptTokens: 400,
      completionTokens: 600,
      totalTokens: 1000,
      toolsInvoked: ['@computer-use', '@terminal'],
      reasoningEffort: 'high',
      fastMode: false,
      createdAt: t0,
    });

    await service.recordTurn({
      sessionId: 'session-alpha',
      turnId: 'turn-2',
      promptTokens: 500,
      completionTokens: 1500,
      totalTokens: 2000,
      toolsInvoked: ['@computer-use'],
      reasoningEffort: 'high',
      fastMode: false,
      createdAt: t1,
    });

    const metrics = await service.getConsolidatedMetrics();
    expect(metrics.totalTokens).toBe(3000);
    expect(metrics.peakDailyTokens).toBe(3000);
    expect(metrics.longestSessionSeconds).toBeGreaterThanOrEqual(600); // at least 10 minutes
    expect(metrics.longestSessionDuration).toContain('m');
    expect(metrics.currentStreakDays).toBe(1);
    expect(metrics.maxStreakDays).toBe(1);
  });

  it('calculates streaks across consecutive days', async () => {
    const now = new Date();
    const dToday = now.toISOString();

    const d1 = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
    const d2 = new Date(now.getTime() - 48 * 3600 * 1000).toISOString();
    const d3 = new Date(now.getTime() - 72 * 3600 * 1000).toISOString();

    // 4 consecutive days
    for (const [idx, d] of [d3, d2, d1, dToday].entries()) {
      await service.recordTurn({
        sessionId: `session-${idx}`,
        turnId: `turn-${idx}`,
        promptTokens: 100,
        completionTokens: 200,
        totalTokens: 300,
        toolsInvoked: ['@git-advanced'],
        createdAt: d,
      });
    }

    const metrics = await service.getConsolidatedMetrics();
    expect(metrics.currentStreakDays).toBe(4);
    expect(metrics.maxStreakDays).toBe(4);
  });

  it('generates a 53-week heatmap grid with quantile levels', async () => {
    const now = new Date();
    await service.recordTurn({
      sessionId: 'session-heatmap',
      turnId: 'turn-hm-1',
      promptTokens: 1000,
      completionTokens: 5000,
      totalTokens: 6000,
      toolsInvoked: ['@memory-recall'],
      createdAt: now.toISOString(),
    });

    const heatmap = await service.getHeatmapGrid(now);
    expect(heatmap.totalWeeks).toBe(53);
    expect(heatmap.weeks).toHaveLength(53);
    expect(heatmap.weeks[0]).toHaveLength(7);

    // Last week should contain today's cell with tokens > 0
    const allCells = heatmap.weeks.flat();
    const todayCell = allCells.find((c) => c.date === now.toISOString().slice(0, 10));
    expect(todayCell).toBeDefined();
    expect(todayCell?.tokens).toBe(6000);
    expect(todayCell?.level).toBeGreaterThanOrEqual(1);
  });

  it('computes top tools rankings from execution history', async () => {
    await service.recordTurn({
      sessionId: 'session-tools',
      turnId: 'turn-t1',
      promptTokens: 10,
      completionTokens: 10,
      totalTokens: 20,
      toolsInvoked: ['@terminal', '@terminal', '@web-search'],
      createdAt: new Date().toISOString(),
    });

    const topTools = await service.getTopTools(5);
    expect(topTools).toBeDefined();
    expect(topTools[0].tool).toBe('@terminal');
    expect(topTools[0].executions).toBe(2);
    expect(topTools[1].tool).toBe('@web-search');
    expect(topTools[1].executions).toBe(1);
  });

  it('returns comprehensive dashboard payload matching all UI requirements', async () => {
    const payload = await service.getDashboardPayload();
    expect(payload.metrics).toBeDefined();
    expect(payload.heatmap).toBeDefined();
    expect(payload.insights).toBeDefined();
    expect(payload.topTools).toBeDefined();
    expect(payload.generatedAt).toBeDefined();
  });
});
