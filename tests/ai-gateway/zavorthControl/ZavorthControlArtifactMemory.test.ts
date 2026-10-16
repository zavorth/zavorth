import { buildZavorthControlZavorthControlViewModel } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/adapters/ZavorthControlAdapter.js'
import { buildZavorthControlRuntimeProjectionFromZavorthAgentGatewaySnapshot } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthAgentGatewayRuntimeProjection.js';
import {
  AgentRunService,
  ArtifactMemoryService,
  ZavorthAgentGateway,
} from '../../../src/runtime/agent/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createIdFactory() {
  let index = 0;
  return (prefix: string) => `${prefix}-cc-artifact-memory-${++index}`;
}

describe('ZavorthControl Artifact Memory Artifact Memory', () => {
  it('projects artifactMemory metadata into the zavorthControl view model', () => {
    const run = new AgentRunService({
      now: () => new Date('2026-05-04T00:38:00.000Z'),
      idFactory: createIdFactory(),
    }).createRun({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-cc-artifact-memory',
      text: 'indexe artifacts',
      workspace: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      requestedTools: ['workspace.read', 'artifacts.read'],
      metadata: {
        taskId: 'cc-artifact-memory',
      },
    });
    run.summary = 'Artifact Memory disponivel.';
    run.artifacts = [
      {
        id: 'artifact-cc-plan',
        title: 'Plano ZavorthControl',
        kind: 'plan',
        createdAt: run.updatedAt,
        status: 'ready',
      },
    ];
    run.metadata.artifactMemory = new ArtifactMemoryService().buildSnapshot({
      run,
      generatedAt: run.updatedAt,
    });

    const viewModel = buildZavorthControlZavorthControlViewModel({
      runtime: {
        status: 'ready',
      },
      wsStatus: 'connected',
      agentRun: {
        id: run.id,
        status: 'completed',
        metadata: run.metadata,
      },
      artifactMemory: asPartial(run.metadata.artifactMemory),
    });

    expect(viewModel.artifactMemory).toEqual(expect.objectContaining({
      contractVersion: '2026-05-03.artifact-memory',
      status: 'ready',
      summary: expect.objectContaining({
        artifactCount: 1,
        memoryEntryCount: 2,
        reusableCount: 2,
      }),
      policy: expect.objectContaining({
        noArtifactContentInvented: true,
        noFilesystemReadPerformed: true,
        reusedArtifactMustCiteOrigin: true,
      }),
    }));
    expect(viewModel.artifactMemory?.entries[0]?.actions.citeCommand).toContain('zavorth artifact-memory cite');
  });

  it('maps gateway snapshots with Artifact Memory into runtime projection', async () => {
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-05-04T00:39:00.000Z'),
      idFactory: createIdFactory(),
      executor: () => ({
        status: 'completed',
        summary: 'ok com artifact memory',
        replyText: 'ok',
        artifacts: [
          {
            id: 'artifact-projection-report',
            title: 'Relatorio projetado',
            kind: 'report',
            createdAt: '2026-05-04T00:39:00.000Z',
            status: 'ready',
          },
        ],
      }),
    });

    const result = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-cc-artifact-memory-live',
      text: 'publique artifact memory',
      workspace: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      requestedTools: ['workspace.read'],
    });

    // The capability scope gates every run; approve it so the artifact is persisted and indexed.
    await gateway.approve(result.run.id);

    const projection = buildZavorthControlRuntimeProjectionFromZavorthAgentGatewaySnapshot(
      gateway.buildSnapshot({ activeRunId: result.run.id }),
    );

    expect(projection.artifactMemory).toEqual(expect.objectContaining({
      contractVersion: '2026-05-03.artifact-memory',
      summary: expect.objectContaining({
        artifactCount: 1,
        memoryEntryCount: 2,
      }),
      policy: expect.objectContaining({
        promotionRequiresExplicitAction: true,
      }),
    }));
  });
});
