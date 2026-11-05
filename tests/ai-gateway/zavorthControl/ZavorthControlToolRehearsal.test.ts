import { buildZavorthControlZavorthControlViewModel } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/adapters/ZavorthControlAdapter.js'
import { buildZavorthControlRuntimeProjectionFromZavorthAgentGatewaySnapshot } from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/projections/zavorthAgentGatewayRuntimeProjection.js';
import {
  AgentRunService,
  ToolRehearsalService,
  ZavorthAgentGateway,
} from '../../../src/runtime/agent/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createIdFactory() {
  let index = 0;
  return (prefix: string) => `${prefix}-cc-tool-rehearsal-${++index}`;
}

describe('ZavorthControl Tool Rehearsal Tool Rehearsal', () => {
  it('projects toolRehearsal metadata into the zavorthControl view model', () => {
    const run = new AgentRunService({
      now: () => new Date('2026-05-04T00:36:00.000Z'),
      idFactory: createIdFactory(),
    }).createRun({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-cc-tool-rehearsal',
      text: 'corrija e rode testes',
      workspace: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      requestedTools: ['workspace.read', 'write_file', 'shell.exec'],
      metadata: {
        toolRehearsalRequired: true,
        targetPaths: ['src/runtime/agent'],
      },
    });
    const negotiation = asPartial(run.metadata.capabilityNegotiation);
    run.metadata.capabilityNegotiation = {
      ...negotiation,
      status: 'approved',
      scope: {
        ...negotiation.scope,
        approved: true,
      },
    };
    run.metadata.toolRehearsal = new ToolRehearsalService().buildSnapshot({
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
        status: 'waiting_approval',
        metadata: run.metadata,
      },
    });

    expect(viewModel.toolRehearsal).toEqual(expect.objectContaining({
      contractVersion: '2026-05-03.tool-rehearsal',
      // The rehearsal budget guard allows the realistic chain (S5 wiring makes
      // the system tools agent-visible), so the proposal is actionable instead
      // of dead-ending at 'blocked'.
      status: 'proposal',
      summary: expect.objectContaining({
        callCount: expect.any(Number),
        scopeApproved: true,
        approvalRequired: true,
        budgetAllowed: true,
      }),
      policy: expect.objectContaining({
        noToolExecuted: true,
        noShellSpawned: true,
        realExecutionLimitedToRehearsedScope: true,
      }),
    }));
    expect(viewModel.toolRehearsal?.calls).toEqual(expect.arrayContaining([
      expect.objectContaining({
        toolId: 'write_file',
      }),
    ]));
  });

  it('maps gateway snapshots with Tool Rehearsal into runtime projection', async () => {
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-05-04T00:37:00.000Z'),
      idFactory: createIdFactory(),
      executor: () => ({
        status: 'completed',
        summary: 'ok',
        replyText: 'ok',
      }),
    });

    const first = await gateway.handle({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-cc-tool-rehearsal-live',
      text: 'corrija a runtime cycle e rode testes',
      workspace: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      requestedTools: ['workspace.read', 'write_file', 'shell.exec'],
      metadata: {
        toolRehearsalRequired: true,
        targetPaths: ['src/runtime/agent', 'tests/runtime/agent'],
      },
    });
    const afterScope = await gateway.approve(first.run.id);
    const projection = buildZavorthControlRuntimeProjectionFromZavorthAgentGatewaySnapshot(
      gateway.buildSnapshot({ activeRunId: afterScope?.run.id }),
    );

    expect(projection.toolRehearsal).toEqual(expect.objectContaining({
      contractVersion: '2026-05-03.tool-rehearsal',
      // After the scope approval the rehearsal asks the operator for the
      // rehearsal approval — not the dead-end 'blocked' state.
      status: 'waiting-approval',
      summary: expect.objectContaining({
        callCount: expect.any(Number),
        scopeApproved: true,
        budgetAllowed: true,
      }),
    }));
    expect(projection.toolRehearsal?.summary.callCount).toBeGreaterThanOrEqual(3);
    expect(projection.toolRehearsal?.approval.title).toBe('Approve tool rehearsal');
  });
});
