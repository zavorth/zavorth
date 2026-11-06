import { ZavorthLayeredMemoryService } from '../../../../src/domain/memory/application/ZavorthLayeredMemoryService.js';
import {
  configureMemoryScopeProvider,
  MemoryScopeProvider,
} from '../../../../src/domain/memory/application/scope/MemoryScopeProvider.js';
import { MemoryScopeResolver } from '../../../../src/domain/memory/application/scope/MemoryScopeResolver.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const PROJECT_ROOT = 'C:/repo/demo';

/**
 * The workspace of an operation is a fact of the scope, never a hint from a
 * caller. The test wires the same provider the composition root wires, with
 * the gateway that knows the project of the profile.
 */
const scopeWithWorkspace = (rootPath: string | null): void => {
  configureMemoryScopeProvider(
    new MemoryScopeProvider(
      new MemoryScopeResolver({
        projectFacts: {
          projectForCwd: async () => null,
          activeProjectForProfile: async () => (rootPath ? 'proj-demo' : null),
          projectRootFor: async () => rootPath,
        },
      }),
      'p1',
    ),
  );
};

beforeEach(() => {
  scopeWithWorkspace(PROJECT_ROOT);
});

describe('ZavorthLayeredMemoryService', () => {
  it('builds layered status across episodic, semantic and procedural memory', async () => {
    const service = new ZavorthLayeredMemoryService({
      now: () => new Date('2026-04-09T15:00:00.000Z'),
      memoryPlaneService: asPartial({
        buildSnapshot: jest.fn(async () => ({
          timeline: {
            recent: [
              {
                id: 'timeline-1',
                label: 'Retomar ship',
                summary: 'Workflow finalizado com sucesso.',
                source: 'workflow',
                status: 'current',
                happenedAt: '2026-04-09T14:30:00.000Z',
                kind: 'workflow',
                category: 'ship',
              },
            ],
          },
          replay: {
            timeline: [
              {
                id: 'timeline-2',
                label: 'Replay anterior',
                summary: 'Ultimo handoff.',
                source: 'replay',
                status: 'historical',
                happenedAt: '2026-04-09T14:10:00.000Z',
                kind: 'handoff',
                category: 'session',
              },
            ],
          },
        })),
      }),
      memoryService: asPartial({
        listAll: jest.fn(async () => [
          {
            id: 1,
            user_id: 'alice',
            key: 'preferred-release-channel',
            value: 'stable',
            category: 'preference',
            created_at: '2026-04-09T13:00:00.000Z',
            updated_at: '2026-04-09T14:00:00.000Z',
          },
        ]),
        listRelevant: jest.fn(async () => []),
        listHistoricalRelevant: jest.fn(async () => []),
      }),
      learningPlaneService: asPartial({
        buildSnapshot: jest.fn(() => ({
          generatedAt: '2026-04-09T15:00:00.000Z',
          summary: {
            total: 1,
            pending: 0,
            approved: 1,
            rejected: 0,
            promoted: 1,
            published: 0,
            quarantined: 0,
            highConfidence: 1,
          },
          candidates: [
            {
              id: 'candidate:wf-1',
              platformEntryId: 'skill:learned:ship:demo:wf-1',
              title: 'Ship playbook para demo',
              kind: 'playbook',
              summary: 'Procedimento validado de publicacao.',
              score: 0.91,
              reviewState: 'approved',
              lifecycle: 'trusted_local',
              createdAt: '2026-04-09T14:00:00.000Z',
              updatedAt: '2026-04-09T14:40:00.000Z',
              lastValidatedAt: '2026-04-09T14:40:00.000Z',
              source: {
                workflowRunId: 'wf-1',
                workflow: 'ship',
                workspace: 'C:/repo/demo',
                objective: 'Publicar release.',
                artifactCount: 1,
                completedStages: 2,
                totalStages: 2,
                originTaskId: 'task-1',
                sourceSurface: 'web',
              },
              steps: ['Inspect runtime', 'Publish release'],
              details: [],
            },
          ],
          narrative: {
            headline: 'Learning pronto.',
            operatorSummary: '1 item promovido.',
          },
        })),
      }),
      workflowRunService: asPartial({
        listRuns: jest.fn(() => []),
      }),
    });

    const status = await service.buildStatus({
      userId: 'alice',
      sessionId: 'session-1',
      chatId: 'web:session-1',
      platform: 'web',
    });

    expect(status.summary).toEqual(
      expect.objectContaining({
        total: 4,
        episodic: 2,
        semantic: 1,
        procedural: 1,
      }),
    );
  });

  it('searches and explains recall provenance across layers', async () => {
    const service = new ZavorthLayeredMemoryService({
      now: () => new Date('2026-04-09T15:00:00.000Z'),
      memoryPlaneService: asPartial({
        buildSnapshot: jest.fn(async () => ({
          timeline: {
            recent: [
              {
                id: 'timeline-1',
                label: 'Ship release',
                summary: 'Release pronta para o ambiente stable.',
                source: 'workflow',
                status: 'current',
                happenedAt: '2026-04-09T14:30:00.000Z',
                kind: 'workflow',
                category: 'ship',
              },
            ],
          },
          replay: {
            timeline: [],
          },
        })),
      }),
      memoryService: asPartial({
        listAll: jest.fn(async () => []),
        listRelevant: jest.fn(async () => [
          {
            id: 1,
            user_id: 'alice',
            key: 'release-channel',
            value: 'stable releases exigem smoke completo',
            category: 'policy',
            created_at: '2026-04-09T13:00:00.000Z',
            updated_at: '2026-04-09T14:00:00.000Z',
          },
        ]),
        listHistoricalRelevant: jest.fn(async () => []),
      }),
      learningPlaneService: asPartial({
        buildSnapshot: jest.fn(() => ({
          generatedAt: '2026-04-09T15:00:00.000Z',
          summary: {
            total: 1,
            pending: 1,
            approved: 0,
            rejected: 0,
            promoted: 0,
            published: 0,
            quarantined: 0,
            highConfidence: 1,
          },
          candidates: [
            {
              id: 'candidate:wf-ship',
              platformEntryId: 'skill:learned:ship:demo:wf-ship',
              title: 'Ship recipe para demo',
              kind: 'recipe',
              summary: 'Publicar release em stable.',
              score: 0.84,
              reviewState: 'pending',
              lifecycle: 'learned_draft',
              createdAt: '2026-04-09T14:00:00.000Z',
              updatedAt: '2026-04-09T14:40:00.000Z',
              lastValidatedAt: '2026-04-09T14:40:00.000Z',
              source: {
                workflowRunId: 'wf-ship',
                workflow: 'ship',
                workspace: 'C:/repo/demo',
                objective: 'Publicar release stable.',
                artifactCount: 1,
                completedStages: 2,
                totalStages: 2,
                originTaskId: 'task-ship',
                sourceSurface: 'web',
              },
              steps: ['Rodar smoke', 'Publicar stable'],
              details: [],
            },
          ],
          narrative: {
            headline: 'Learning pronto.',
            operatorSummary: '1 draft disponivel.',
          },
        })),
      }),
      workflowRunService: asPartial({
        listRuns: jest.fn(() => []),
      }),
    });

    const search = await service.search({
      userId: 'alice',
      query: 'stable release',
    });
    const procedures = await service.readProcedures();

    expect(search.total).toBeGreaterThanOrEqual(2);
    expect(search.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          memoryLayer: 'episodic',
          source: 'workflow',
        }),
        expect.objectContaining({
          memoryLayer: 'semantic',
          source: 'memory-store',
        }),
        expect.objectContaining({
          memoryLayer: 'procedural',
          source: 'learning-plane',
        }),
      ]),
    );
    expect(procedures.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'candidate:wf-ship',
          steps: expect.arrayContaining(['Rodar smoke', 'Publicar stable']),
        }),
      ]),
    );
  });

  it('emits layered memory metrics with pressure and procedure composition', async () => {
    const service = new ZavorthLayeredMemoryService({
      now: () => new Date('2026-04-09T15:00:00.000Z'),
      memoryPlaneService: asPartial({
        buildSnapshot: jest.fn(async () => ({
          timeline: {
            recent: new Array(8).fill(null).map((_, index) => ({
              id: `timeline-${index}`,
              label: `Evento ${index}`,
              summary: 'Evento episodico.',
              source: 'workflow',
              status: 'current',
              happenedAt: '2026-04-09T14:30:00.000Z',
              kind: 'workflow',
              category: 'ship',
            })),
          },
          replay: {
            timeline: [],
          },
        })),
      }),
      memoryService: asPartial({
        listAll: jest.fn(async () => [
          {
            id: 1,
            user_id: 'alice',
            key: 'preferred-release-channel',
            value: 'stable',
            category: 'preference',
            created_at: '2026-04-09T13:00:00.000Z',
            updated_at: '2026-04-09T14:00:00.000Z',
          },
        ]),
        listRelevant: jest.fn(async () => []),
        listHistoricalRelevant: jest.fn(async () => []),
      }),
      learningPlaneService: asPartial({
        buildSnapshot: jest.fn(() => ({
          generatedAt: '2026-04-09T15:00:00.000Z',
          summary: {
            total: 2,
            pending: 1,
            approved: 1,
            rejected: 0,
            promoted: 1,
            published: 0,
            quarantined: 0,
            highConfidence: 1,
          },
          candidates: [
            {
              id: 'candidate:wf-1',
              platformEntryId: 'skill:learned:ship:demo:wf-1',
              title: 'Ship playbook para demo',
              kind: 'playbook',
              summary: 'Procedimento validado de publicacao.',
              score: 0.91,
              reviewState: 'approved',
              lifecycle: 'trusted_local',
              createdAt: '2026-04-09T14:00:00.000Z',
              updatedAt: '2026-04-09T14:40:00.000Z',
              lastValidatedAt: '2026-04-09T14:40:00.000Z',
              source: {
                workflowRunId: 'wf-1',
                workflow: 'ship',
                workspace: 'C:/repo/demo',
                objective: 'Publicar release.',
                artifactCount: 1,
                completedStages: 2,
                totalStages: 2,
                originTaskId: 'task-1',
                sourceSurface: 'web',
              },
              steps: ['Inspect runtime', 'Publish release'],
              details: [],
            },
            {
              id: 'candidate:wf-2',
              platformEntryId: 'skill:learned:release:demo:wf-2',
              title: 'Release draft para demo',
              kind: 'recipe',
              summary: 'Procedimento em revisao.',
              score: 0.77,
              reviewState: 'pending',
              lifecycle: 'learned_draft',
              createdAt: '2026-04-09T14:10:00.000Z',
              updatedAt: '2026-04-09T14:45:00.000Z',
              lastValidatedAt: '2026-04-09T14:45:00.000Z',
              source: {
                workflowRunId: 'wf-2',
                workflow: 'release',
                workspace: 'C:/repo/demo',
                objective: 'Publicar beta.',
                artifactCount: 0,
                completedStages: 2,
                totalStages: 2,
                originTaskId: 'task-2',
                sourceSurface: 'cli',
              },
              steps: ['Run checks', 'Publish beta'],
              details: [],
            },
          ],
          narrative: {
            headline: 'Learning pronto.',
            operatorSummary: '2 items disponiveis.',
          },
        })),
      }),
      workflowRunService: asPartial({
        listRuns: jest.fn(() => []),
      }),
    });

    const metrics = await service.readMetrics({
      userId: 'alice',
    });

    expect(metrics.summary).toEqual(
      expect.objectContaining({
        totalEntries: 11,
        pressure: 'elevated',
      }),
    );
    expect(metrics.procedures).toEqual(
      expect.objectContaining({
        total: 2,
        trustedLocal: 1,
        learnedDraft: 1,
        implicit: 0,
      }),
    );
  });

  it('reads no procedure when the scope knows no workspace', async () => {
    // The learning plane answers with the runs of a workspace. Without a
    // known workspace it would answer with the runs of every project, so the
    // read fails closed: no procedure at all.
    scopeWithWorkspace(null);
    const learningPlane = asPartial({
      buildSnapshot: jest.fn(() => ({
        generatedAt: '2026-04-09T15:00:00.000Z',
        summary: {
          total: 1,
          pending: 0,
          approved: 1,
          rejected: 0,
          promoted: 1,
          published: 0,
          quarantined: 0,
          highConfidence: 1,
        },
        candidates: [
          {
            id: 'candidate:wf-1',
            platformEntryId: 'skill:learned:ship:other:wf-1',
            title: 'Ship playbook de outro projeto',
            kind: 'playbook',
            summary: 'Procedimento de outro projeto.',
            score: 0.91,
            reviewState: 'approved',
            lifecycle: 'trusted_local',
            createdAt: '2026-04-09T14:00:00.000Z',
            updatedAt: '2026-04-09T14:40:00.000Z',
            lastValidatedAt: '2026-04-09T14:40:00.000Z',
            source: {
              workflowRunId: 'wf-1',
              workflow: 'ship',
              workspace: 'C:/outro/repo',
              objective: 'Publicar release.',
              artifactCount: 1,
              completedStages: 2,
              totalStages: 2,
              originTaskId: 'task-1',
              sourceSurface: 'web',
            },
            steps: ['Inspect runtime', 'Publish release'],
            details: [],
          },
        ],
        narrative: {
          headline: 'Learning pronto.',
          operatorSummary: '1 item promovido.',
        },
      })),
    });
    const service = new ZavorthLayeredMemoryService({
      now: () => new Date('2026-04-09T15:00:00.000Z'),
      memoryPlaneService: asPartial({
        buildSnapshot: jest.fn(async () => ({
          timeline: { recent: [] },
          replay: { timeline: [] },
        })),
      }),
      memoryService: asPartial({
        listAll: jest.fn(async () => []),
        listRelevant: jest.fn(async () => []),
        listHistoricalRelevant: jest.fn(async () => []),
      }),
      learningPlaneService: learningPlane,
      workflowRunService: asPartial({
        listRuns: jest.fn(() => []),
      }),
    });

    const procedures = await service.readProcedures();

    expect(procedures.total).toBe(0);
    expect(procedures.data).toEqual([]);
    expect(learningPlane.buildSnapshot).not.toHaveBeenCalled();
  });
});
