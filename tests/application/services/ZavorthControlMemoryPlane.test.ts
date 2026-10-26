import { ZavorthControlService } from '../../../src/application/services/ZavorthControlService.js';
import { config } from '../../../src/shared/config/index.js';
import {
  createTestLogRepo,
  fetchZavorthControlJson,
} from '../../helpers/zavorthControlWebTestUtils.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


// Real HTTP servers boot in these suites; give them room beyond the 5s default.
jest.setTimeout(60_000);

describe('ZavorthControl memory plane endpoint', () => {
  const originalWebAuthToken = config.zavorthWebAuthToken;

  beforeEach(() => {
    config.zavorthWebAuthToken = 'zavorthControl-ops-secret';
  });

  afterEach(() => {
    config.zavorthWebAuthToken = originalWebAuthToken;
  });
  const logRepo = createTestLogRepo();

  it('serves the official memory plane through operations endpoint', async () => {
    const memoryPlaneService = {
      buildSnapshot: jest.fn(async () => ({
        generatedAt: '2026-04-02T12:00:00.000Z',
        summary: {
          persistedMemories: 2,
          relevantMemories: 1,
          replayTasks: 3,
          workflowRuns: 1,
          artifacts: 2,
          workspaceSignals: 4,
          timelineEvents: 3,
          historicalEvents: 1,
          changedFacts: 1,
        },
        memory: {
          recent: [],
          relevant: [],
          categories: ['workflow'],
          vectorRecall: true,
        },
        timeline: {
          recent: [],
          conflicts: [],
          latestHistoricalAt: null,
        },
        replay: {
          headline: 'Replay ready.',
        },
        artifacts: {
          recent: [],
          kinds: ['doc'],
          latestLabel: 'briefing-final.md',
          reusableCount: 2,
        },
        workspace: {
          workspace: 'C:/repo',
          summary: 'Workspace ready for delivery.',
          recentArtifacts: [],
          continuityRecommendations: [],
          workflowRecommendations: [],
        },
        suggestedActions: [],
        narrative: {
          headline: 'Resume and deliverables ready.',
          operatorSummary: 'Official memory plane snapshot.',
        },
      })),
    };
    const service = new ZavorthControlService(logRepo, {
      memoryPlaneService: asPartial(memoryPlaneService),
    });

    await service.start();
    const { status, payload } = await fetchZavorthControlJson(
      service.getUrl(),
      '/api/operations/memory-plane',
    );

    await service.stopAsync();

    expect(status).toBe(200);
    expect(payload).toEqual(
      expect.objectContaining({
        available: true,
        narrative: expect.objectContaining({
          headline: 'Resume and deliverables ready.',
          operatorSummary: 'Official memory plane snapshot.',
        }),
        summary: expect.objectContaining({
          persistedMemories: 2,
          artifacts: 2,
        }),
      }),
    );
  });
});
