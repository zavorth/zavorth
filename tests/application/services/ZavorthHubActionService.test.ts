import { ZavorthHubActionService } from '../../../src/application/services/ZavorthHubActionService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthHubActionService', () => {
  it('executes platform sync through the canonical Hub action plane', async () => {
    const buildSnapshot = jest.fn((input: unknown = {}) => ({
      generatedAt: '2026-04-12T20:00:00.000Z',
      query: input?.query || null,
      selectedId: input?.selectedId || null,
      recommendFor: input?.recommendFor || null,
      summary: {
        posture: 'attention',
        recommendedActions: 2,
      },
      sync: {
        status: 'stale',
        summary: 'Cache venceu.',
      },
      actions: [
        {
          id: 'platform-sync',
          label: 'Sincronizar registry remoto',
          surface: 'platform',
          kind: 'sync',
          rationale: 'Cache venceu.',
          command: '/hub run platform-sync',
        },
      ],
      narrative: {
        headline: 'Hub',
        operatorSummary: 'Sync pendente.',
        nextAction: 'Sincronizar registry remoto',
      },
    }));
    const sync = jest.fn(async () => ({
      ok: true,
      status: 'healthy',
      summary: 'Registry remoto sincronizado.',
      entryCount: 8,
      collectionCount: 2,
      recipeCount: 3,
      error: null,
    }));
    const service = new ZavorthHubActionService({
      hubControlPlaneService: asPartial({ buildSnapshot }),
      platformCatalogSyncService: asPartial({ sync }),
    });

    const execution = await service.execute({ actionId: 'platform-sync' });

    expect(sync).toHaveBeenCalled();
    expect(execution.ok).toBe(true);
    expect(execution.status).toBe('completed');
    expect(execution.summary).toContain('synced');
  });

  it('opens an integration draft from a Hub action', async () => {
    const buildDraft = jest.fn(() => ({
      manifest: { label: 'Discord' },
      resolution: { note: 'Discord detectado como canal alvo.' },
      selectedMode: 'native',
      enabledCapabilities: ['chat', 'agents'],
      unansweredQuestions: [{ id: 'bot-token' }],
    }));
    const service = new ZavorthHubActionService({
      hubControlPlaneService: asPartial({
        buildSnapshot: jest.fn((input: unknown = {}) => ({
          generatedAt: '2026-04-12T20:10:00.000Z',
          query: input?.query || null,
          selectedId: input?.selectedId || null,
          recommendFor: input?.recommendFor || null,
          summary: {
            posture: 'attention',
            recommendedActions: 1,
          },
          sync: {
            status: 'healthy',
            summary: 'Sync ok.',
          },
          actions: [
            {
              id: 'integration:discord',
              label: 'Fechar discord',
              surface: 'integrations',
              kind: 'open',
              rationale: 'Ainda falta fechar token e allowlist.',
              command: '/hub run integration:discord',
            },
          ],
          narrative: {
            headline: 'Hub',
            operatorSummary: 'Discord em preparo.',
            nextAction: 'Responder as perguntas do draft.',
          },
        })),
      }),
      integrationHubService: asPartial({ buildDraft }),
    });

    const execution = await service.execute({
      actionId: 'integration:discord',
      requestedBy: 'telegram-user',
    });

    expect(buildDraft).toHaveBeenCalledWith({
      requestedId: 'discord',
      requestedBy: 'telegram-user',
      persist: true,
    });
    expect(execution.ok).toBe(true);
    expect(execution.summary).toContain('Discord');
    expect(execution.details.join(' ')).toContain('question');
  });

  it('keeps skills actions as guided/manual when no direct mutator exists', async () => {
    const service = new ZavorthHubActionService({
      hubControlPlaneService: asPartial({
        buildSnapshot: jest.fn(() => ({
          generatedAt: '2026-04-12T20:15:00.000Z',
          query: null,
          selectedId: null,
          recommendFor: null,
          summary: {
            posture: 'healthy',
            recommendedActions: 1,
          },
          sync: {
            status: 'healthy',
            summary: 'Sync ok.',
          },
          actions: [
            {
              id: 'skills:skills-library',
              label: 'Abrir biblioteca de skills',
              surface: 'skills',
              kind: 'inspect',
              rationale: 'Ha recipes prontas para revisar.',
              command: '/hub run skills:skills-library',
            },
          ],
          narrative: {
            headline: 'Hub',
            operatorSummary: 'Skill plane pronto.',
            nextAction: 'Abrir biblioteca.',
          },
        })),
      }),
    });

    const execution = await service.execute({ actionId: 'skills:skills-library' });

    expect(execution.ok).toBe(true);
    expect(execution.status).toBe('manual');
    expect(execution.details.join(' ')).toContain('/hub run skills:skills-library');
  });
});
