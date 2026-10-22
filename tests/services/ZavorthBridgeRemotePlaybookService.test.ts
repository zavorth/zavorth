import { ZavorthBridgeRemotePlaybookService } from '../../src/services/ZavorthBridgeRemotePlaybookService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthBridgeRemotePlaybookService', () => {
  it('builds a recovery playbook for an unstable sidecar under cooldown', () => {
    const service = new ZavorthBridgeRemotePlaybookService();
    const playbook = service.build({
      checkedAt: '2026-03-29T23:40:00.000Z',
      repairRequested: true,
      forceRepair: false,
      initialStatus: asPartial({}),
      finalStatus: asPartial({}),
      initialIncidents: {
        primaryCode: 'sidecar_unready',
        severity: 'warning',
        codes: ['sidecar_unready'],
        autoRepairableActions: ['start-sidecar'],
      },
      finalIncidents: {
        primaryCode: 'sidecar_unready',
        severity: 'warning',
        codes: ['sidecar_unready'],
        autoRepairableActions: ['start-sidecar'],
      },
      repairPolicy: {
        cooldownActive: true,
        cooldownUntil: '2026-03-29T23:50:00.000Z',
        flappingLikely: true,
        matchingRecentFailures: 3,
        reason: 'Cooldown active until 2026-03-29T23:50:00.000Z; automatic repair was suppressed to prevent loops.',
      },
      actions: [],
      readyBefore: false,
      readyAfter: false,
      repaired: false,
      remainingRecommendations: ['Start the ZavorthBridge remote sidecar'],
      summary: 'Cooldown active',
      playbook: asPartial({}),
    });

    expect(playbook.title).toContain('unstable');
    expect(playbook.urgency).toBe('high');
    expect(playbook.retryGuidance).toContain('Cooldown active');
    expect(playbook.automaticActions).toEqual(['automatic repair suppressed by cooldown']);
  });
});
