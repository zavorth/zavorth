import { buildZavorthControlZavorthControlViewModel } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/adapters/ZavorthControlAdapter.js'
import { buildZavorthControlRuntimeProjectionFromZavorthAgentGatewaySnapshot } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthAgentGatewayRuntimeProjection.js';
import {
  AgentRunService,
  CapabilityAutopilotService,
  ZavorthAgentGateway,
} from '../../../src/runtime/agent/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createIdFactory() {
  let index = 0;
  return (prefix: string) => `${prefix}-cc-personal-ops-${++index}`;
}

describe('ZavorthControl Personal Ops Autopilot Personal Ops Autopilot', () => {
  it('projects CapabilityAutopilot metadata into the zavorthControl view model', () => {
    const run = new AgentRunService({
      now: () => new Date('2026-05-04T00:39:00.000Z'),
      idFactory: createIdFactory(),
    }).createRun({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-cc-personal-ops',
      text: 'observe ops',
      workspace: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      requestedTools: ['workspace.read'],
      metadata: {
        runBudget: {
          degraded: true,
          reason: 'budget alto',
        },
      },
    });
    run.metadata.capabilityAutopilot = new CapabilityAutopilotService().buildSnapshot({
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
      capabilityAutopilot: asPartial(run.metadata.capabilityAutopilot),
    });

    expect(viewModel.capabilityAutopilot).toEqual(expect.objectContaining({
      contractVersion: '2026-05-03.capability',
      status: 'waiting-approval',
      summary: expect.objectContaining({
        suggestionCount: expect.any(Number),
        budgetIssueCount: 1,
      }),
      policy: expect.objectContaining({
        noMutableActionExecuted: true,
        noAutorepairStarted: true,
        approvalsRequiredForMutation: true,
      }),
    }));
    expect(viewModel.capabilityAutopilot?.suggestions[0]?.actions.previewCommand).toContain('zavorth capability preview');
  });

  it('maps gateway snapshots with Personal Ops Autopilot into runtime projection', async () => {
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-05-04T00:40:00.000Z'),
      idFactory: createIdFactory(),
      executor: () => ({
        status: 'completed',
        summary: 'ok com personal ops',
        replyText: 'ok',
        metadata: {
          runBudget: {
            degraded: true,
            reason: 'budget acima',
          },
        },
      }),
    });

    const result = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-cc-personal-ops-live',
      text: 'publique personal ops',
      workspace: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      requestedTools: ['workspace.read'],
    });

    // The capability scope gates every run; approve it so the executor result is applied.
    await gateway.approve(result.run.id);

    const projection = buildZavorthControlRuntimeProjectionFromZavorthAgentGatewaySnapshot(
      gateway.buildSnapshot({ activeRunId: result.run.id }),
    );

    expect(projection.capabilityAutopilot).toEqual(expect.objectContaining({
      contractVersion: '2026-05-03.capability',
      summary: expect.objectContaining({
        budgetIssueCount: 1,
        suggestionCount: expect.any(Number),
      }),
      policy: expect.objectContaining({
        previewBeforeAutorepair: true,
      }),
    }));
  });
});
