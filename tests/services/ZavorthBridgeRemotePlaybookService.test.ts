import { ZavorthBridgeRemotePlaybookService } from '../../src/services/ZavorthBridgeRemotePlaybookService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthBridgeRemotePlaybookService', () => {
  it('builds a recovery playbook for inactive remote mode under cooldown', () => {
    const service = new ZavorthBridgeRemotePlaybookService();
    const playbook = service.build({
      checkedAt: '2026-03-29T23:40:00.000Z',
      repairRequested: true,
      forceRepair: false,
      initialStatus: asPartial({}),
      finalStatus: asPartial({}),
      initialIncidents: {
        primaryCode: 'remote_mode_inactive',
        severity: 'warning',
        codes: ['remote_mode_inactive'],
        autoRepairableActions: ['activate-remote-mode'],
      },
      finalIncidents: {
        primaryCode: 'remote_mode_inactive',
        severity: 'warning',
        codes: ['remote_mode_inactive'],
        autoRepairableActions: ['activate-remote-mode'],
      },
      repairPolicy: {
        cooldownActive: true,
        cooldownUntil: '2026-03-29T23:50:00.000Z',
        flappingLikely: true,
        matchingRecentFailures: 3,
        reason: 'Cooldown ativo ate 2026-03-29T23:50:00.000Z; o reparo automatico foi suprimido para evitar loop.',
      },
      actions: [],
      readyBefore: false,
      readyAfter: false,
      repaired: false,
      remainingRecommendations: ['Ative o modo remoto'],
      summary: 'Cooldown ativo',
      playbook: asPartial({}),
    });

    expect(playbook.title).toContain('Modo remoto');
    expect(playbook.urgency).toBe('warning');
    expect(playbook.retryGuidance).toContain('Cooldown ativo');
    expect(playbook.automaticActions).toEqual(['reparo automatico suprimido por cooldown']);
  });
});
