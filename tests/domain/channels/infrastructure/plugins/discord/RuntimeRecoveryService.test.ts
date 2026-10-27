import { RuntimeRecoveryService } from '../../../../../../src/domain/infrastructure/application/RuntimeRecoveryService.js';
import type { ChannelRepairPolicy } from '../../../../../../src/domain/channels/application/plugins/ChannelPluginContract.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('RuntimeRecoveryService', () => {
  it('treats stale health and Discord degradation as warnings on readonly startup', () => {
    const service = new RuntimeRecoveryService({
      // The declared-policy seam: the same contract the registry resolves.
      discordRepairPolicy: {
        inspect: () => ({
          status: 'attention',
          summary: 'Native Discord degraded: Native gateway still initializing.',
          recommendedActions: ['/autorepair', '/reload'],
          nextStep: 'Use /autorepair or /reload to reconcile the native Discord gateway.',
        }),
      } as ChannelRepairPolicy,
    });

    const assessment = service.assess(asPartial({
      summary: 'Zavorth ready for local use.',
      runtime: {
        hostSupervisor: { alive: true },
        telegramWorker: { alive: true },
        dashboard: { active: true },
        discordBridge: {
          mode: 'native',
          enabled: true,
          started: false,
          allowDirectMessages: false,
          allowedGuildIds: [],
          pendingInbox: 0,
          pendingOutbox: 0,
          lastError: 'Native gateway still initializing.',
          updatedAt: null,
        },
        nodeMeshSmoke: { status: 'passed', stale: true },
        systemOverlordSmoke: { status: 'missing', stale: false },
        channelProviderDoctor: { status: 'missing', stale: false },
        remoteTransportDoctor: { status: 'missing', stale: false },
      },
      local: {
        ready: false,
        issues: [],
      },
    }), false);

    expect(assessment.readyForUse).toBe(true);
    expect(assessment.discordRepair.status).toBe('attention');
    expect(assessment.discordRepair.summary).toContain('Native Discord degraded: Native gateway still initializing.');
    expect(assessment.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Native Discord degraded: Native gateway still initializing.'),
        expect.stringContaining('There are 1 health check(s) with lightweight renewal recommended'),
      ]),
    );
  });
});
