import { buildZavorthControlZavorthControlViewModel } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/adapters/ZavorthControlAdapter.js'
import { buildZavorthControlRuntimeProjectionFromZavorthAgentGatewaySnapshot } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthAgentGatewayRuntimeProjection.js';
import {
  AgentRunService,
  UniversalIntentTrustEnforcementService,
  ZavorthAgentGateway,
} from '../../../src/runtime/agent/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createIdFactory() {
  let index = 0;
  return (prefix: string) => `${prefix}-cc-uni-trust-${++index}`;
}

describe('ZavorthControl UNI / Trust enforcement Channel mesh4', () => {
  it('projects universalIntentTrustEnforcement metadata into the zavorthControl view model', () => {
    const run = new AgentRunService({
      now: () => new Date('2026-05-04T00:44:00.000Z'),
      idFactory: createIdFactory(),
    }).createRun({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-cc-uni-trust',
      text: 'aplique um patch em src/app.ts',
      workspace: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      requestedTools: ['write_file'],
      metadata: {
        trustMode: 'collaborator',
        workspaceRoot: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
        targetPath: 'C:\\TESTES DEV\\zavorth-core\\Zavorth\\src\\app.ts',
      },
    });
    run.metadata.universalIntentTrustEnforcement = new UniversalIntentTrustEnforcementService().buildSnapshot({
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
      universalIntentTrustEnforcement: asPartial(run.metadata.universalIntentTrustEnforcement),
    });

    expect(viewModel.universalIntentTrustEnforcement).toEqual(expect.objectContaining({
      contractVersion: '2026-05-04.trust-enforcement',
      status: 'requires-permission',
      summary: expect.objectContaining({
        trustLevel: 'collaborator',
        trustDecision: 'requires_permission',
        requiresPermission: true,
      }),
      policy: expect.objectContaining({
        universalIntentIsSourceOfTruth: true,
        trustSliderEnforcedBeforeExecutor: true,
        secretsSerialized: false,
      }),
    }));
    expect(viewModel.universalIntentTrustEnforcement?.gates.length).toBeGreaterThan(0);
  });

  it('maps gateway snapshots with UNI / Trust into runtime projection', async () => {
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-05-04T00:44:00.000Z'),
      idFactory: createIdFactory(),
      executor: () => ({
        status: 'completed',
        summary: 'ok com uni trust',
        replyText: 'ok',
      }),
    });

    const result = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-cc-uni-trust-live',
      text: 'aplique um patch em src/app.ts',
      workspace: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      requestedTools: ['write_file'],
      metadata: {
        trustMode: 'collaborator',
        workspaceRoot: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
        targetPath: 'C:\\TESTES DEV\\zavorth-core\\Zavorth\\src\\app.ts',
      },
    });

    const projection = buildZavorthControlRuntimeProjectionFromZavorthAgentGatewaySnapshot(
      gateway.buildSnapshot({ activeRunId: result.run.id }),
    );

    expect(projection.universalIntentTrustEnforcement).toEqual(expect.objectContaining({
      contractVersion: '2026-05-04.trust-enforcement',
      summary: expect.objectContaining({
        trustLevel: 'collaborator',
        trustDecision: 'requires_permission',
      }),
      policy: expect.objectContaining({
        universalIntentIsSourceOfTruth: true,
        trustSliderEnforcedBeforeExecutor: true,
      }),
    }));
  });
});
