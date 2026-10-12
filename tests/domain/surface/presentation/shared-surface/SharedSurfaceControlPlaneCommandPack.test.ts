import { SharedSurfaceControlPlaneCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceControlPlaneCommandPack';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('SharedSurfaceControlPlaneCommandPack', () => {
  it('routes /qa through the internal control-plane boundary', async () => {
    const qaControlPlaneService = {
      buildSnapshot: jest.fn(() => ({ summary: { posture: 'healthy' } })),
      renderReport: jest.fn(() => 'QA release: QA, budgets e release gates'),
    };
    const pack = new SharedSurfaceControlPlaneCommandPack({
      evalControlPlaneService: asPartial({ buildSnapshot: jest.fn() }),
      qaControlPlaneService: asPartial(qaControlPlaneService),
      governanceControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
      replayLearningControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
      ecosystemControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
      distributedRuntimeControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
      runtimeStabilityControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
      rolloutReadinessControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
      naturalSetupControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
    });
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/qa beta',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };

    const handled = await pack.maybeHandle(asPartial(ctx), '/qa', 'beta');

    expect(handled).toBe(true);
    expect(qaControlPlaneService.renderReport).toHaveBeenCalledWith({ profile: 'beta' });
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('QA release: QA, budgets e release gates'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('policy: shared-control-plane'));
  });

  it('formats /evals using the extracted command pack', async () => {
    const pack = new SharedSurfaceControlPlaneCommandPack({
      evalControlPlaneService: asPartial({
        buildSnapshot: jest.fn(async () => ({
          summary: {
            posture: 'attention',
            scorecards: 2,
            datasets: 1,
            regressions: 1,
          },
          narrative: {
            operatorSummary: 'Uma regressao precisa de atencao.',
          },
          regressions: [{ label: 'Gateway smoke', severity: 'high' }],
          telemetry: {
            status: 'attention',
            totalEvents: 10,
            traceCount: 2,
            failureEvents: 1,
            traces: [{ source: 'telegram', status: 'failed', eventCount: 4, lastEventType: 'error' }],
            recommendation: 'Reexecutar a smoke do gateway.',
          },
          history: {
            entries: 3,
            delta: { regressions: 1, traceCount: 1 },
            trend: [{ posture: 'attention', generatedAt: '2026-04-15T10:00:00.000Z' }],
            recommendation: 'Comparar com a janela anterior.',
          },
        })),
      }),
      qaControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
      governanceControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
      replayLearningControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
      ecosystemControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
      distributedRuntimeControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
      runtimeStabilityControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
      rolloutReadinessControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
      naturalSetupControlPlaneService: asPartial({ buildSnapshot: jest.fn(), renderReport: jest.fn() }),
    });
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/evals surface telegram',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };

    const handled = await pack.maybeHandle(asPartial(ctx), '/evals', 'surface telegram');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Eval observability: Eval + Observability'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Largest regression: Gateway smoke'));
  });
});
